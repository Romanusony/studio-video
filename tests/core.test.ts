import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  mkdtemp,
  copyFile,
  mkdir,
  writeFile,
  rename,
  readFile,
  stat,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Library } from "../src/library.ts";
import {
  inspect,
  run,
  analyze,
  exportMovie,
  hashFile,
  cachePath,
  assets,
  proxy,
} from "../src/media.ts";
import {
  rank,
  reasons,
  selectVideos,
  twins,
  defaults,
  analysisVersion,
} from "../src/shared.ts";
import { newer } from "../src/updates.ts";
import { Analyzer, area } from "../src/analysis.ts";
const base = await mkdtemp(join(tmpdir(), "versant-é-"));
const dir = join(base, "Carte SD");
await mkdir(dir);
const source = join(dir, "DJI_0001.mp4");
const mk = (input: string) => ["-f", "lavfi", "-i", input];
await run([
  ...mk("testsrc2=s=320x180:r=30:d=3"),
  ...mk("sine=frequency=200:duration=3"),
  "-metadata",
  "location=+45.000+006.000/",
  "-c:v",
  "libx264",
  "-c:a",
  "aac",
  source,
]);
const orig = await hashFile(source);
const sample = await inspect(source);
test("Mise à jour des anciennes mesures avec sauvegarde et conservation des notes", async () => {
  const place = await mkdtemp(join(tmpdir(), "versant-migration-"));
  const old = new DatabaseSync(join(place, "versant.sqlite"));
  old.exec(
    "CREATE TABLE objects(kind TEXT,id TEXT,data TEXT NOT NULL,PRIMARY KEY(kind,id))",
  );
  const save = old.prepare("INSERT INTO objects VALUES(?,?,?)");
  const previous = {
    ...defaults,
    threshold: 81,
    selectionPercent: undefined,
    cache: place,
  };
  save.run("settings", "main", JSON.stringify(previous));
  const segment = {
    start: 0,
    end: 3,
    sharp: 90,
    steady: 90,
    exposure: 90,
    dark: false,
    bright: false,
    still: false,
  };
  const manual = randomUUID();
  save.run(
    "video",
    sample.id,
    JSON.stringify({ ...sample, segments: [segment] }),
  );
  save.run(
    "video",
    manual,
    JSON.stringify({
      ...sample,
      id: manual,
      segments: [{ ...segment, manual: 93 }],
    }),
  );
  old.close();
  const db = new Library(place);
  try {
    assert.equal(db.settings.threshold, 81);
    assert.equal(db.settings.selectionPercent, 30);
    for (const id of [manual, sample.id]) db.queue("analysis", id);
    assert.equal(db.jobs.size, 1);
    db.pump();
    await db.idle();
    assert.equal(db.jobs.size, 0);
    assert.equal(db.get(sample.id).analysisVersion, analysisVersion);
    assert.equal(db.get(manual).segments[0].manual, 93);
    db.queue("analysis", sample.id);
    assert.equal(db.jobs.size, 0);
  } finally {
    await db.close();
  }
  await new Library(place).close();
  const snapshots = (await readdir(place)).filter((name) =>
    name.startsWith("avant-analyse-"),
  );
  assert.equal(snapshots.length, 1);
  const snapshot = new DatabaseSync(join(place, snapshots[0]), {
    readOnly: true,
  });
  assert.equal(
    snapshot.prepare("SELECT COUNT(*) AS n FROM objects").get()?.n,
    3,
  );
  snapshot.close();
  assert.equal(await hashFile(source), orig);
});
test("L'analyse s'arrête à la fin de la piste vidéo même si le conteneur est plus long", async () => {
  const path = join(base, "audio-long.mp4");
  await run([
    ...mk("testsrc2=s=320x180:r=30:d=1.5"),
    ...mk("sine=frequency=200:duration=2"),
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    path,
  ]);
  const file = await inspect(path);
  assert.ok(file.duration >= 2);
  assert.equal((await analyze(file)).at(-1)?.end, 1.5);
});
test("FFprobe, miniatures, aperçu et proxy", async () => {
  assert.equal(sample.fps, 30);
  assert.equal(sample.width, 320);
  assert.ok(sample.audio);
  assert.equal(sample.category, "Drone");
  assert.match(sample.gps, /45/);
  const sig = await assets(sample, base);
  assert.equal(sig.length, 64);
  for (const kind of ["thumb", "preview"])
    assert.ok((await stat(cachePath(base, sample, kind))).size > 200);
  await proxy(sample, base, new AbortController().signal, () => {});
  assert.equal((await inspect(cachePath(base, sample, "proxy"))).codec, "vp8");
});
test("formats MOV MKV AVI MTS WebM", async () => {
  for (const ext of ["mov", "mkv", "avi", "mts", "webm"]) {
    const f = join(base, "short." + ext);
    await run([
      ...mk("testsrc2=s=160x90:r=25:d=1"),
      "-c:v",
      ext === "webm" ? "libvpx" : ext === "avi" ? "mpeg4" : "libx264",
      f,
    ]);
    assert.equal((await inspect(f)).width, 160);
  }
});
test("détection de coupes, plans fixes, ombres et hautes lumières", async () => {
  const video = join(base, "coupe.mp4");
  await run([
    ...mk("color=black:s=320x180:d=2"),
    ...mk("color=white:s=320x180:d=2"),
    "-filter_complex",
    "[0:v][1:v]concat=n=2:v=1:a=0[v]",
    "-map",
    "[v]",
    video,
  ]);
  const ss = await analyze(await inspect(video));
  assert.equal(ss.length, 2);
  assert.ok(ss[0].dark && ss[1].bright && ss[0].still);
  assert.equal(ss[0].end, 2);
  assert.match(reasons(ss[0]), /sombre/);
  assert.ok(rank(ss[0], defaults) < rank({ ...ss[0], manual: 95 }, defaults));
  const a = new Analyzer();
  for (let n = 0; n < 12; n++) {
    const f = Buffer.alloc(area);
    for (let i = 0; i < area; i++)
      f[i] = Math.round(
        115 +
          45 * Math.sin((i + (n % 2) * 4) * 0.43) +
          12 * Math.cos((i + (n % 2) * 4) * 0.22),
      );
    a.feed(f);
  }
  assert.ok(a.finish(3)[0].steady < 80);
});
test("reprise, erreurs, regroupement, exports CSV, sauvegarde et restauration", async () => {
  const other = join(dir, "copie.mp4"),
    broken = join(dir, "cassé.mp4");
  await copyFile(source, other);
  await writeFile(broken, "invalide");
  let db = new Library(base);
  db.queue("import", source);
  db.pump();
  db.control("pause");
  await db.idle();
  assert.equal([...db.jobs.values()][0].state, "paused");
  await db.close();
  db = new Library(base);
  assert.equal([...db.jobs.values()][0].state, "paused");
  db.control("resume");
  await db.idle();
  assert.equal(db.videos.size, 1);
  await db.scan([dir]);
  await db.idle();
  assert.equal([...db.jobs.values()][0]?.state, "error");
  db.control("clear");
  const [v, second] = [...db.videos.values()];
  assert.equal(v.hash, second.hash);
  assert.ok(v.segments.length);
  assert.ok(twins(v, { ...second, hash: "different" }));
  db.queue("analysis", v.id);
  assert.equal(db.jobs.size, 0);
  db.queue("analysis", v.id, true);
  db.pump();
  db.control("cancel");
  await db.idle();
  assert.equal([...db.jobs.values()][0].state, "cancelled");
  db.control("resume");
  await db.idle();
  db.edit(v.id, {
    tags: "Été",
    favorite: true,
    notes: "=1+1",
    collections: ["Test"],
  });
  const current = db.get(v.id);
  assert.equal(
    selectVideos(
      [current, second],
      "ete",
      { collection: "Test", fps: "30", favorite: "yes" },
      "duration",
      true,
    ).length,
    1,
  );
  const p = db.updateProject({
    name: "Test",
    id: randomUUID(),
    kind: "Drone",
    updated: "",
    clips: [{ video: v.id, start: 0.2, end: 1.9, note: "posé" }],
  });
  assert.throws(() =>
    db.updateProject({ ...p, clips: [{ ...p.clips[0], end: 100 }] }),
  );
  assert.match(db.csv([v.id], p.clips), /'=1\+1/);
  const backup = join(base, "save.json");
  await db.backup(backup);
  db.removeProject(p.id);
  db.edit(v.id, { tags: "vide" });
  await db.restore(backup);
  assert.equal(db.projects.size, 1);
  assert.equal(db.get(v.id).tags, "Été");
  await rename(other, other + ".absent");
  await db.refresh();
  assert.ok(db.get(second.id).offline);
  const moved = join(base, "nouvelle-lettre.mp4");
  await copyFile(source, moved);
  await assert.rejects(db.relink(second.id, broken));
  await db.relink(second.id, moved);
  assert.equal(db.get(second.id).path, moved);
  assert.equal(db.get(second.id).offline, false);
  assert.equal(await hashFile(source), orig);
  await db.close();
});
test("prévisualisation, refus de traversée, vérification des copies et conflit", async () => {
  const db = new Library(base);
  const v = [...db.videos.values()][0];
  assert.throws(() => db.plan([v.id], base, "../{nom}", ""));
  const plan = db.plan(
    [v.id, v.id],
    base,
    "{année}/{date}/{catégorie}/{projet}/{nom}",
    "BMX",
  );
  assert.notEqual(plan[0].to, plan[1].to);
  await db.copy(base, plan);
  assert.equal(await hashFile(plan[0].to), orig);
  assert.equal(db.history.length, 2);
  await assert.rejects(db.copy(base, plan));
  assert.equal(await hashFile(source), orig);
  await db.close();
});
test("assemblage avec et sans audio, extrait sans réencodage, protection de la destination", async () => {
  const out = join(base, "assemblage.mp4"),
    cut = join(base, "extrait.mp4");
  const a = {
    source: sample,
    video: sample.id,
    start: 0.3,
    end: 1.4,
    note: "",
  };
  const s = join(base, "muet.mp4");
  await run([...mk("color=purple:s=180x320:r=24:d=2"), s]);
  await exportMovie([a, { ...a, source: await inspect(s) }], out, "720p");
  const v = await inspect(out);
  assert.ok(v.audio && Math.abs(v.duration - 2.2) < 0.15);
  assert.equal(v.height, 720);
  await exportMovie([a], cut, "copy");
  assert.equal((await inspect(cut)).codec, sample.codec);
  await assert.rejects(exportMovie([a], source, "copy"));
  assert.equal(await hashFile(source), orig);
  assert.ok((await readFile(out)).length > 500);
});
test("mises à jour limitées aux versions stables plus récentes", () => {
  assert.ok(newer("1.10.0", "1.9.9"));
  assert.ok(!newer("0.9.0", "1.0.0"));
  assert.ok(!newer("2.0.0-beta", "1.0.0"));
});
