import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Analyzer, area, width, sampleRate } from "../src/analysis.ts";
import {
  defaults,
  rankedPlans,
  config,
  canRefresh,
  analysisVersion,
} from "../src/shared.ts";
import type { Segment, Video } from "../src/shared.ts";

function measure(frames: Buffer[]) {
  const a = new Analyzer();
  for (const f of frames) a.feed(f);
  return a.finish(frames.length / sampleRate);
}
const scene = (vertical: boolean, amplitude = 45, offset = 0, shift = 0) => {
  const pixels = Buffer.alloc(area);
  for (let i = 0; i < area; i++) {
    const axis = vertical ? i % width : Math.floor(i / width);
    pixels[i] =
      110 + offset + ((axis + shift) % 8 < 4 ? amplitude : -amplitude);
  }
  return pixels;
};
const repeat = (frame: Buffer, n = sampleRate): Buffer[] =>
  Array(n).fill(frame);
const a = scene(true),
  b = scene(false);

test("Coupes franches, y compris entre deux scènes de même histogramme", () => {
  const plans = measure([...repeat(a), ...repeat(b), ...repeat(a)]);
  assert.deepEqual(
    plans.map((s) => [s.start, s.end]),
    [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  );
  assert.ok(plans.every((s) => s.still && s.steady === 100));
  assert.equal(measure([a]).length, 1);
  assert.throws(() => measure([]), /décodable/);
});

test("Changements d'exposition, flashes et mouvement continu", () => {
  for (const frames of [
    [...repeat(a), ...repeat(scene(true, 45, 75))],
    [...repeat(a), ...repeat(Buffer.alloc(area, 255), 1), ...repeat(a)],
    [...repeat(a), ...repeat(Buffer.alloc(area, 255), 2), ...repeat(a)],
    Array.from({ length: 36 }, (_, i) =>
      scene(true, 45, Math.round(54 * Math.cos(i / 3))),
    ),
    Array.from({ length: 36 }, (_, i) => scene(true, 45, 0, i * 2)),
    [...repeat(a), ...repeat(b, 2)],
  ]) {
    const plans = measure(frames);
    assert.equal(plans.length, 1);
    assert.equal(plans[0].end, frames.length / sampleRate);
  }
});

test("La netteté distingue des textures autrefois plafonnées", () => {
  const values = [20, 30, 45].map(
    (n) => measure(repeat(scene(true, n)))[0].sharp,
  );
  assert.ok(values[0] < values[1] && values[1] < values[2]);
});

const make = (
  name: string,
  score: number,
  end = 4,
  category = "Drone",
): Video => {
  const segment: Segment = {
    start: 0,
    end,
    sharp: score,
    steady: score,
    exposure: score,
    still: false,
    dark: false,
    bright: false,
  };
  return {
    id: randomUUID(),
    hash: name,
    name,
    category,
    segments: [segment],
    offline: false,
  } as Video;
};

test("La sélection s'adapte par catégorie, sans repêcher de mauvais plans", () => {
  const group = Array.from({ length: 15 }, (_, i) => make("plan" + i, 99 - i));
  const videos = [
    ...group,
    make("course", 91, 4, "BMX"),
    make("sombre", 51, 9, "Voyage"),
  ];
  const selected = (list: Video[], percent = 30, threshold = 75) =>
    rankedPlans(list, {
      ...defaults,
      selectionPercent: percent,
      threshold,
    }).filter((p) => p.recommended);
  assert.deepEqual(
    selected(videos).map((x) => x.v.name),
    ["plan0", "plan1", "plan2", "plan3", "plan4", "course"],
  );
  assert.equal(selected(group, 100).length, 15);
  assert.equal(selected(group, 30, 98).length, 2);
  assert.equal(selected(group, 30, 100).length, 0);
  assert.equal(selected([make("unique", 77)]).length, 1);
  assert.equal(
    selected([make("court", 90), make("long", 90, 35)])[0].v.name,
    "long",
  );
  assert.equal(
    selected([...group, ...group.map((v) => ({ ...v, id: randomUUID() }))])
      .length,
    5,
  );
  group[14].segments[0].manual = 79;
  group[0].offline = true;
  const best = selected(group);
  assert.equal(best.length, 5);
  assert.ok(best.some((t) => t.v === group[14]));
  assert.ok(!best.some((t) => t.v.offline));
  assert.equal(best.find((t) => t.v === group[14])?.r, 79);
});

test("Compatibilité du profil précédent et protection des notes", () => {
  const v = make("prise", 95);
  assert.equal(
    config.parse({ ...defaults, selectionPercent: undefined }).selectionPercent,
    30,
  );
  for (const selectionPercent of [0, -5, 1.5, 101])
    assert.throws(() => config.parse({ ...defaults, selectionPercent }));
  assert.ok(canRefresh(v));
  assert.ok(!canRefresh({ ...v, analysisVersion }));
  assert.ok(!canRefresh({ ...v, offline: true }));
  v.segments[0].manual = 0;
  assert.ok(!canRefresh(v));
});
