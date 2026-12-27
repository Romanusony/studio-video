import type { Segment } from "./shared.ts";
export const width = 160,
  height = 90,
  area = width * height;
const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
// Mesures sur luminance à 4 images/s. La mémoire reste bornée à deux images.
export class Analyzer {
  previous?: Buffer;
  histogram?: number[];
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
    const prev = this.previous;
    let delta = 0,
      light = 0,
      edges = 0,
      black = 0,
      white = 0;
    const hist = Array<number>(16).fill(0);
    for (let i = 0; i < area; i++) {
      const a = f[i];
      hist[a >> 4]++;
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
    const histDiff = this.histogram
      ? hist.reduce((n, a, i) => n + Math.abs(a - this.histogram![i]), 0) /
        (2 * area)
      : 0;
    const time = this.count / 4,
      cut = !!prev && (delta > 46 || (histDiff > 0.54 && delta > 15));
    if (this.stats.n >= 2 && cut) this.flush(time);
    const s = this.stats;
    if (prev && !cut && s.n) {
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
    s.sharp += clamp(Math.sqrt(edges / area) * 5);
    s.exp += clamp(
      100 -
        Math.max(0, Math.abs(light - 128) - 54) * 1.3 -
        Math.max(0, (black + white) / area - 0.1) * 70,
    );
    if (light < 47 || black / area > 0.55) s.dark++;
    if (light > 213 || white / area > 0.55) s.bright++;
    this.count++;
    this.previous = f;
    this.histogram = hist;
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
    this.flush(duration);
    if (!this.count) throw Error("Aucune image décodable");
    return this.segments
      .filter((s) => s.start < duration)
      .map((s) => ({ ...s, end: Math.min(duration, s.end) }));
  }
}
