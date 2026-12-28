import type { Segment } from "./shared.ts";
export const width = 160,
  height = 90,
  area = width * height,
  sampleRate = 12;
const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));

// Une correction d'exposition déplace l'histogramme sans changer les contours.
// On compare donc les variations autour des deux luminances moyennes.
function difference(a: Buffer, b: Buffer) {
  let x = 0,
    y = 0,
    xx = 0,
    yy = 0,
    xy = 0;
  for (let i = 0; i < area; i++) {
    const u = a[i],
      v = b[i];
    x += u;
    y += v;
    xx += u * u;
    yy += v * v;
    xy += u * v;
  }
  x /= area;
  y /= area;
  const vx = Math.max(0, xx / area - x * x),
    vy = Math.max(0, yy / area - y * y),
    cov = xy / area - x * y,
    residual = Math.sqrt(Math.max(0, vx + vy - 2 * cov)),
    shift = Math.abs(x - y);
  // Les aplats n'ont pas de texture à corréler (noir vers blanc, par exemple).
  if (vx < 16 && vy < 16) return { strength: shift, distinct: shift > 85 };
  const correlation = cov / Math.sqrt(Math.max(1, vx * vy));
  // Ne pas ramener à zéro les écarts voisins en plein panoramique.
  return {
    strength: residual + Math.min(shift, 60) * 0.4,
    distinct: correlation < 0.5,
  };
}

type Frame = {
  data: Buffer;
  index: number;
  strength: number;
  distinct: boolean;
};
// Deux échantillons de recul pour écarter les flashes et les mouvements continus.
export class Analyzer {
  private window: Frame[] = [];
  private last?: Frame;
  previous?: Buffer;
  count = 0;
  segments: Segment[] = [];
  dx = 0;
  dy = 0;
  stats = {
    start: 0,
    n: 0,
    sharp: 0,
    shake: 0,
    exp: 0,
    dark: 0,
    bright: 0,
    fixed: 0,
  };
  feed(f: Buffer) {
    const recent = this.window.at(-1);
    this.window.push({
      data: f,
      index: this.count++,
      ...(recent
        ? difference(recent.data, f)
        : { strength: 0, distinct: false }),
    });
    if (this.window.length >= 3) this.consume();
  }
  private consume() {
    const [frame, next, later] = this.window;
    const before = this.last;
    // Un saut doit être isolé et persister au-delà de l'image candidate.
    const cut =
      before &&
      next &&
      later &&
      frame.index / sampleRate - this.stats.start >= 0.5 &&
      frame.distinct &&
      frame.strength >= 34 &&
      frame.strength > 1.6 * Math.max(before.strength, next.strength) &&
      this.older &&
      this.oldest &&
      [
        difference(before.data, next.data),
        difference(before.data, later.data),
        difference(this.older, frame.data),
        difference(this.oldest, frame.data),
      ].every((d) => d.strength >= 0.55 * frame.strength && d.distinct);
    if (cut) {
      this.flush(frame.index / sampleRate);
      this.previous = undefined;
      this.dx = this.dy = 0;
    }
    // Mesures de qualité à 4 images/s, à partir de la première image du plan.
    if ((frame.index - Math.round(this.stats.start * sampleRate)) % 3 === 0)
      this.measure(frame.data);
    this.oldest = this.older;
    this.older = before?.data;
    this.last = frame;
    this.window.shift();
  }
  private older?: Buffer;
  private oldest?: Buffer;
  private measure(f: Buffer) {
    const prev = this.previous;
    let delta = 0,
      light = 0,
      edges = 0,
      black = 0,
      white = 0;
    for (let i = 0; i < area; i++) {
      const a = f[i];
      light += a;
      if (a < 18) black++;
      if (a > 238) white++;
      if (prev) delta += Math.abs(a - prev[i]);
      if (
        i > width &&
        i < area - width &&
        i % width > 0 &&
        i % width < width - 1
      )
        edges +=
          (4 * a - f[i + 1] - f[i - 1] - f[i + width] - f[i - width]) ** 2;
    }
    delta /= area;
    light /= area;
    const s = this.stats;
    if (prev && s.n) {
      if (delta < 1.6) s.fixed++;
      let best = Infinity,
        dx = 0,
        dy = 0;
      // Translation dominante par correspondance de blocs échantillonnés.
      if (delta > 2)
        for (let y = -4; y <= 4; y++)
          for (let x = -4; x <= 4; x++) {
            let error = (Math.abs(x) + Math.abs(y)) * 40;
            for (let r = 9; r < height - 9; r += 7)
              for (let c = 9; c < width - 9; c += 8) {
                const i = r * width + c;
                error += Math.abs(f[i] - prev[i + x + y * width]);
              }
            if (error < best) {
              best = error;
              dx = x;
              dy = y;
            }
          }
      const change = Math.hypot(dx - this.dx, dy - this.dy);
      if (s.n > 1) s.shake += Math.max(0, change - 1) * 15;
      this.dx = dx;
      this.dy = dy;
    }
    s.n++;
    // Compression progressive au lieu d'écrêter toutes les textures dès 20.
    s.sharp += 100 * (1 - Math.exp(-Math.sqrt(edges / area) / 22));
    s.exp += clamp(
      100 -
        Math.max(0, Math.abs(light - 128) - 40) * 1.2 -
        Math.max(0, (black + white) / area - 0.03) * 90,
    );
    if (light < 47 || black / area > 0.55) s.dark++;
    if (light > 213 || white / area > 0.55) s.bright++;
    this.previous = f;
  }
  flush(end: number) {
    const s = this.stats;
    if (s.n && s.start < end)
      this.segments.push({
        start: s.start,
        end,
        sharp: clamp(s.sharp / s.n),
        steady: clamp(100 - s.shake / Math.max(1, s.n - 2)),
        exposure: clamp(s.exp / s.n),
        dark: s.dark >= s.n * 0.3,
        bright: s.bright >= s.n * 0.3,
        still: s.n >= 4 && s.fixed >= (s.n - 1) * 0.84,
      });
    this.stats = {
      start: end,
      n: 0,
      sharp: 0,
      shake: 0,
      exp: 0,
      dark: 0,
      bright: 0,
      fixed: 0,
    };
  }
  finish(duration: number) {
    while (this.window.length) this.consume();
    this.flush(duration);
    if (!this.count) throw Error("Aucune image décodable");
    return this.segments
      .filter((s) => s.start < duration)
      .map((s) => ({ ...s, end: Math.min(duration, s.end) }));
  }
}
