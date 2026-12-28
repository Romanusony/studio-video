import { DatabaseSync } from "node:sqlite";
import {
  stat,
  readdir,
  mkdir,
  copyFile,
  writeFile,
  readFile,
  realpath,
} from "node:fs/promises";
import { existsSync, constants } from "node:fs";
import {
  extname,
  join,
  basename,
  dirname,
  parse,
  resolve,
  relative,
  isAbsolute,
} from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  video,
  config,
  defaults,
  project,
  extensions,
  edits,
  rank,
  canRefresh,
  analysisVersion,
} from "./shared.ts";
import type { Video, Project, Job, Entry, Settings, Clip } from "./shared.ts";
import { inspect, hashFile, analyze, assets, proxy, space } from "./media.ts";
const now = () => new Date().toISOString();
const backup = z.object({
  schema: z.literal(1),
  videos: z.array(video),
  projects: z.array(project),
  collections: z.array(z.string()),
  settings: config,
});
const isVideo = (p: string) =>
  extensions.includes(extname(p).slice(1).toLowerCase());
export function local(p: string) {
  return (
    /^[a-z]:[\\/]/i.test(p) && !p.slice(2).includes(":") && !p.includes("\0")
  );
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
export class Library {
  db: DatabaseSync;
  videos = new Map<string, Video>();
  jobs = new Map<string, Job>();
  projects = new Map<string, Project>();
  settings: Settings;
  collections: string[] = [];
  history: Entry[] = [];
  active = new Map<string, AbortController>();
  done = 0;
  scanning = false;
  stopping = false;
  scanStop = false;
  notify: () => void = () => {};
  constructor(dir: string) {
    this.db = new DatabaseSync(join(dir, "versant.sqlite"));
    this.db.exec(
      "PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS objects(kind TEXT,id TEXT,data TEXT NOT NULL,PRIMARY KEY(kind,id))",
    );
    // Les champs ajoutés sont facultatifs dans les sauvegardes 1.0.0.
    // Le cliché SQLite inclut la file et l'historique, même en mode WAL.
    if (this.db.prepare("PRAGMA user_version").get()?.user_version === 0) {
      if (this.db.prepare("SELECT 1 FROM objects LIMIT 1").get()) {
        this.db
          .prepare("VACUUM INTO ?")
          .run(join(dir, "avant-analyse-v2-" + Date.now() + ".sqlite"));
      }
      this.db.exec("PRAGMA user_version=1");
    }
    for (const r of this.db.prepare("SELECT * FROM objects").all()) {
      const v = JSON.parse(String(r.data));
      if (r.kind === "video") this.videos.set(v.id, v);
      if (r.kind === "project") this.projects.set(v.id, v);
      if (r.kind === "job") {
        if (v.state === "active") v.state = "pending";
        this.jobs.set(v.id, v);
      }
      if (r.kind === "copy") this.history.unshift(v);
      if (r.kind === "collections") this.collections = v;
    }
    this.settings = config.parse({
      ...defaults,
      cache: join(dir, "apercus"),
      ...JSON.parse(
        String(
          this.db
            .prepare("SELECT data FROM objects WHERE kind='settings'")
            .get()?.data || "{}",
        ),
      ),
    });
  }
  put(kind: string, data: any, id = data.id || "main") {
    this.db
      .prepare("INSERT OR REPLACE INTO objects VALUES(?,?,?)")
      .run(kind, id, JSON.stringify(data));
  }
  get(id: string) {
    const v = this.videos.get(id);
    if (!v) throw Error("Vidéo introuvable");
    return v;
  }
  save(v: Video) {
    this.put("video", v);
    this.videos.set(v.id, v);
  }
  edit(id: string, data: unknown) {
    this.save({ ...this.get(id), ...edits.partial().parse(data) });
  }
  async refresh() {
    const all = [...this.videos.values()];
    for (let i = 0; i < all.length; i += 20)
      await Promise.all(
        all.slice(i, i + 20).map(async (v) => {
          const s = await stat(v.path).catch(() => null);
          v.offline =
            !s || s.size !== v.size || Math.abs(s.mtimeMs - v.mtime) > 1;
        }),
      );
    this.notify();
  }
  async check(v: Video) {
    const s = await stat(v.path).catch(() => null);
    if (!s || s.size !== v.size || Math.abs(s.mtimeMs - v.mtime) > 1) {
      v.offline = true;
      throw Error(
        "Original déconnecté ou modifié. Reconnectez le disque ou réimportez le fichier.",
      );
    }
    v.offline = false;
  }
  async relink(id: string, path: string) {
    const old = this.get(id);
    if (!local(path) || !isVideo(path))
      throw Error("Fichier vidéo local requis");
    if (
      [...this.videos.values()].some(
        (v) => v.id !== id && v.path.toLowerCase() === path.toLowerCase(),
      )
    )
      throw Error("Ce chemin est déjà associé à une autre vidéo.");
    const info = await stat(path);
    if (info.size !== old.size || (await hashFile(path)) !== old.hash)
      throw Error(
        "Ce fichier diffère de l’original. Aucune référence modifiée.",
      );
    this.save({
      ...this.get(id),
      path,
      name: basename(path),
      mtime: info.mtimeMs,
      offline: false,
    });
    if (!existsSync(join(this.settings.cache, old.hash + ".jpg")))
      this.queue("import", path);
    this.pump();
  }
  updateProject(input: unknown) {
    const p = project.parse(input);
    for (const c of p.clips)
      if (!(c.end > c.start && c.end <= this.get(c.video).duration + 0.001))
        throw Error("Points de coupe invalides");
    p.updated = now();
    this.put("project", p);
    this.projects.set(p.id, p);
    return p;
  }
  removeProject(id: string) {
    this.db
      .prepare("DELETE FROM objects WHERE kind='project' AND id=?")
      .run(id);
    this.projects.delete(id);
  }
  queue(kind: Job["kind"], value: string, force = false) {
    if (
      [...this.jobs.values()].some((j) => j.kind === kind && j.value === value)
    )
      return;
    const v = kind === "import" ? null : this.get(value);
    if (kind === "analysis" && v?.segments.length && !force && !canRefresh(v))
      return;
    const j: Job = {
      id: randomUUID(),
      kind,
      value,
      name: v?.name || basename(value),
      state: "pending",
      error: "",
      progress: 0,
    };
    this.put("job", j);
    this.jobs.set(j.id, j);
  }
  async scan(paths: string[]) {
    if (this.scanning)
      throw Error("Une recherche de fichiers est déjà en cours");
    this.scanning = true;
    this.scanStop = false;
    this.notify();
    const stack = [...paths];
    const seen = new Set<string>();
    let skipped = 0,
      found = 0;
    try {
      while (stack.length && !this.scanStop && !this.stopping) {
        const path = stack.pop()!;
        const key = resolve(path).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        if (
          !local(path) ||
          key === resolve(this.settings.cache).toLowerCase()
        ) {
          skipped++;
          continue;
        }
        try {
          const s = await stat(path);
          if (s.isDirectory()) {
            for (const f of await readdir(path, { withFileTypes: true }))
              if (!f.isSymbolicLink() && (f.isDirectory() || isVideo(f.name)))
                stack.push(join(path, f.name));
          } else if (s.isFile() && isVideo(path)) {
            this.queue("import", path);
            found++;
            if (found % 25 === 0) this.pump();
          }
        } catch {
          skipped++;
        }
      }
    } finally {
      this.scanning = false;
      this.pump();
    }
    return { found, skipped };
  }
  control(action: string, id?: string) {
    if (!id && action === "cancel") this.scanStop = true;
    for (const j of this.jobs.values()) {
      if (id && id !== j.id) continue;
      if (
        action === "clear" &&
        (j.state === "cancelled" || j.state === "error")
      ) {
        this.removeJob(j);
        continue;
      }
      if (action === "resume" && !["active", "pending"].includes(j.state)) {
        j.state = "pending";
        j.error = "";
      }
      if (
        (action === "pause" || action === "cancel") &&
        (action === "cancel" || ["pending", "active"].includes(j.state))
      ) {
        j.state = action === "pause" ? "paused" : "cancelled";
        this.active.get(j.id)?.abort();
      }
      this.put("job", j);
    }
    this.pump();
  }
  removeJob(j: Job) {
    this.db.prepare("DELETE FROM objects WHERE kind='job' AND id=?").run(j.id);
    this.jobs.delete(j.id);
  }
  pump() {
    if (this.stopping) return;
    for (const j of this.jobs.values()) {
      if (this.active.size >= this.settings.limit) break;
      if (j.state !== "pending" || this.active.has(j.id)) continue;
      const a = new AbortController();
      this.active.set(j.id, a);
      j.state = "active";
      j.progress = 0;
      this.put("job", j);
      this.process(j, a.signal)
        .then(() => {
          if (!a.signal.aborted) {
            this.removeJob(j);
            this.done++;
          }
        })
        .catch((e) => {
          if (!a.signal.aborted) {
            j.state = "error";
            j.error = message(e);
            this.put("job", j);
          }
        })
        .finally(() => {
          this.active.delete(j.id);
          this.pump();
        });
    }
    this.notify();
  }
  async process(j: Job, signal: AbortSignal) {
    const progress = (x: number) => {
      j.progress = Math.min(0.99, x);
      this.notify();
    };
    const cache = this.settings.cache;
    if (j.kind === "import") {
      const old = [...this.videos.values()]
        .reverse()
        .find((v) => v.path.toLowerCase() === j.value.toLowerCase());
      const info = await stat(j.value);
      const reuse = old && old.size === info.size && old.mtime === info.mtimeMs;
      const v = reuse ? { ...old } : await inspect(j.value, signal, progress);
      const same = [...this.videos.values()].find((t) => v.hash === t.hash);
      if (same && !reuse) {
        v.segments = same.segments.map(({ manual: _m, note: _n, ...s }) => s);
        v.analysisVersion = same.analysisVersion;
      }
      if (old && !reuse && old.hash === v.hash)
        Object.assign(v, edits.parse(old), {
          id: old.id,
          segments: old.segments,
          analysisVersion: old.analysisVersion,
        });
      if (old && old.hash !== v.hash) {
        old.offline = true;
        this.save(old);
      }
      v.offline = false;
      v.warning = "";
      try {
        v.signature = await assets(v, cache, signal);
      } catch (e) {
        v.warning = message(e);
      }
      signal.throwIfAborted();
      await this.check(v);
      if (old && old.id === v.id)
        Object.assign(v, edits.parse(this.get(v.id)), {
          segments: this.get(v.id).segments,
          analysisVersion: this.get(v.id).analysisVersion,
        });
      this.save(v);
      if (this.settings.auto && !this.stopping && !signal.aborted)
        this.queue("analysis", v.id);
    } else {
      const v = this.get(j.value);
      await this.check(v);
      if (j.kind === "proxy") await proxy(v, cache, signal, progress);
      else {
        const before = JSON.stringify(v.segments);
        const segments = await analyze(v, signal, progress, this.settings.gpu);
        signal.throwIfAborted();
        if (JSON.stringify(this.get(v.id).segments) !== before)
          throw Error(
            "Les notes ont changé pendant l’analyse. Corrections conservées.",
          );
        this.save({ ...this.get(v.id), segments, analysisVersion });
      }
    }
  }
  async idle() {
    while (this.active.size || this.scanning)
      await new Promise((r) => setTimeout(r, 40));
  }
  async close() {
    this.stopping = true;
    for (const a of this.active.values()) a.abort();
    await this.idle();
    this.db.close();
  }
  async backup(path: string) {
    await writeFile(
      path,
      JSON.stringify({
        schema: 1,
        videos: [...this.videos.values()],
        settings: this.settings,
        collections: this.collections,
        projects: [...this.projects.values()],
      }),
      { flag: "wx" },
    );
  }
  async restore(path: string) {
    const data = backup.parse(JSON.parse(await readFile(path, "utf8")));
    if (data.videos.some((v) => !local(v.path) || !isVideo(v.path)))
      throw Error("Chemin vidéo non autorisé");
    if (this.active.size || this.scanning)
      throw Error("Suspendez les tâches avant la restauration.");
    const known = new Set(data.videos.map((v) => v.id));
    if (data.projects.some((p) => p.clips.some((c) => !known.has(c.video))))
      throw Error("Référence de vidéo invalide");
    const settings = {
      ...data.settings,
      updates: this.settings.updates,
      cache: this.settings.cache,
    };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec(
        "DELETE FROM objects WHERE kind IN ('video','job','project')",
      );
      for (const v of data.videos) this.put("video", v);
      for (const p of data.projects) this.put("project", p);
      this.put("collections", data.collections);
      this.put("settings", settings);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    this.jobs.clear();
    this.videos = new Map(data.videos.map((v) => [v.id, v]));
    this.projects = new Map(data.projects.map((p) => [p.id, p]));
    this.settings = settings;
    this.collections = data.collections;
    await this.refresh();
  }
  csv(ids: string[], clips?: Clip[]) {
    const cols = [
      "Nom",
      "Chemin",
      "Date",
      "Durée (s)",
      "Largeur",
      "Hauteur",
      "i/s",
      "Octets",
      "Codec",
      "Appareil",
      "GPS",
      "Catégorie",
      "Tags",
      "Collections",
      "Favori",
      "Étoiles",
      "Note technique",
      "Commentaires",
      "Entrée",
      "Sortie",
      "Note du plan",
    ];
    const rows = ids.map((id, i) => {
      const v = this.get(id),
        c = clips?.[i];
      return [
        v.name,
        v.path,
        v.date,
        v.duration,
        v.width,
        v.height,
        v.fps,
        v.size,
        v.codec,
        v.camera,
        v.gps,
        v.category,
        v.tags,
        v.collections.join(", "),
        v.favorite ? "Oui" : "Non",
        v.rating,
        v.segments.length
          ? Math.max(...v.segments.map((s) => rank(s, this.settings)))
          : "",
        v.notes,
        c?.start,
        c?.end,
        c?.note,
      ];
    });
    return (
      "\uFEFF" +
      [cols, ...rows]
        .map((row) =>
          row
            .map((cell) => {
              const s = String(cell ?? "");
              return (
                '"' +
                (/^[\s]*[=+@-]/.test(s) ? "'" : "") +
                s.replaceAll('"', '""') +
                '"'
              );
            })
            .join(";"),
        )
        .join("\r\n")
    );
  }
  plan(ids: string[], root: string, rule: string, projectName: string) {
    const seen = new Set<string>();
    return ids.map((id) => {
      const v = this.get(id);
      const vars: Record<string, string> = {
        année: v.date.slice(0, 4),
        date: v.date.slice(0, 10),
        catégorie: v.category,
        appareil: v.camera,
        projet: projectName || "Sans projet",
        nom: parse(v.name).name,
      };
      const fields = rule.split(/[\\/]/).map((s) =>
        s
          .replace(/\{([^}]+)\}/g, (_, n) => {
            if (!Object.hasOwn(vars, n)) throw Error("Champ inconnu : " + n);
            return vars[n];
          })
          .replace(/[<>:"/\\|?*\p{Cc}]/gu, "_")
          .trim()
          .slice(0, 90)
          .replace(/[. ]+$/g, ""),
      );
      if (
        fields.length > 10 ||
        fields.some(
          (s) => !s || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s),
        )
      )
        throw Error("Règle ou nom de fichier invalide");
      const stem = join(root, ...fields),
        ext = extname(v.path);
      let to = stem + ext,
        i = 1;
      while (existsSync(to) || seen.has(to.toLowerCase()))
        to = stem + " (" + ++i + ")" + ext;
      seen.add(to.toLowerCase());
      return {
        id: randomUUID(),
        from: v.path,
        to,
        hash: v.hash,
        time: now(),
        undone: false,
      };
    });
  }
  async copy(root: string, entries: Entry[]) {
    const safe = await realpath(root);
    for (const item of entries) {
      await mkdir(dirname(item.to), { recursive: true });
      const rel = relative(safe, await realpath(dirname(item.to)));
      if (rel.startsWith("..") || isAbsolute(rel))
        throw Error("Destination en dehors du dossier choisi");
      await space(root, (await stat(item.from)).size);
      if ((await hashFile(item.from)) !== item.hash)
        throw Error("Original modifié : " + item.from);
      await copyFile(item.from, item.to, constants.COPYFILE_EXCL);
      if ((await hashFile(item.to)) !== item.hash)
        throw Error("Copie non conforme à vérifier : " + item.to);
      item.time = now();
      this.put("copy", item);
      this.history.unshift(item);
    }
  }
}
