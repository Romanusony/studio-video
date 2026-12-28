import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  session,
  shell,
} from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { createReadStream, existsSync, mkdirSync, statfsSync } from "node:fs";
import { writeFile, stat, mkdir, copyFile, readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { z } from "zod";
import { config, extensions, clip } from "./shared.ts";
import type { Entry } from "./shared.ts";
import { Library, message } from "./library.ts";
import { cachePath, exportMovie, hashFile } from "./media.ts";
import { latest, download } from "./updates.ts";

app.setName("Versant");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "versant",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
    },
  },
]);
const doc = join(__dirname, "index.html");
let win: BrowserWindow,
  lib: Library,
  closing = false,
  closed = false;
let release: Awaited<ReturnType<typeof latest>>;
let plan: { root: string; items: Entry[] } | undefined;
let exporter: AbortController | undefined;
let progress: number | null = null,
  writing = false;
let timer: NodeJS.Timeout | undefined;
function notify() {
  if (timer || closing) return;
  timer = setTimeout(() => {
    timer = undefined;
    if (!win.isDestroyed()) win.webContents.send("changed");
  }, 240);
}
function authorize(e: IpcMainInvokeEvent) {
  if (
    closing ||
    e.sender !== win.webContents ||
    e.senderFrame !== win.webContents.mainFrame ||
    e.senderFrame?.url !== pathToFileURL(doc).href
  )
    throw Error("Fenêtre non autorisée");
}
async function confirm(title: string, detail: string) {
  const x = await dialog.showMessageBox(win, {
    type: "warning",
    message: title,
    detail,
    buttons: ["Annuler", "Confirmer"],
    defaultId: 0,
    cancelId: 0,
  });
  return x.response === 1;
}
async function folder(title: string) {
  return (
    await dialog.showOpenDialog(win, {
      title,
      properties: ["openDirectory", "createDirectory"],
    })
  ).filePaths[0];
}
async function output(name: string, ext: string) {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: name + "." + ext,
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return;
  if (extname(r.filePath).toLowerCase() !== "." + ext)
    throw Error("Extension attendue : ." + ext);
  if (existsSync(r.filePath))
    throw Error("Ce fichier existe déjà. Choisissez un autre nom.");
  return r.filePath;
}
async function media(req: Request) {
  try {
    const url = new URL(req.url),
      kind = url.hostname,
      id = url.pathname.slice(1);
    if (!["source", "preview", "thumb", "proxy"].includes(kind))
      return new Response(null, { status: 403 });
    const v = lib.get(id);
    if (kind === "source") await lib.check(v);
    const path =
      kind === "source" ? v.path : cachePath(lib.settings.cache, v, kind);
    const { size } = await stat(path);
    const type =
      (
        {
          ".jpg": "image/jpeg",
          ".webm": "video/webm",
          ".mkv": "video/x-matroska",
          ".mov": "video/quicktime",
          ".ogv": "video/ogg",
        } as Record<string, string>
      )[extname(path).toLowerCase()] || "video/mp4";
    const range = /^bytes=(\d+)-(\d*)/.exec(req.headers.get("range") || "");
    const start = Number(range?.[1] || 0),
      end = Math.min(size - 1, Number(range?.[2] || size - 1));
    if (start > end) return new Response(null, { status: 416 });
    const headers = new Headers({
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
      "Cache-Control": "no-store",
    });
    if (range)
      headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
    return new Response(
      req.method === "HEAD"
        ? null
        : (Readable.toWeb(createReadStream(path, { start, end })) as any),
      { status: range ? 206 : 200, headers },
    );
  } catch {
    return new Response(null, { status: 404 });
  }
}
const ids = z.array(z.uuid()).max(100000);
async function action(key: string, p: any) {
  switch (key) {
    case "state": {
      let space = 0;
      try {
        const info = statfsSync(lib.settings.cache);
        space = info.bavail * info.bsize;
      } catch {
        /* Cache externe déconnecté */
      }
      return {
        settings: lib.settings,
        projects: [...lib.projects.values()].sort((a, b) =>
          b.updated.localeCompare(a.updated),
        ),
        videos: [...lib.videos.values()],
        jobs: [...lib.jobs.values()],
        collections: lib.collections,
        history: lib.history,
        space,
        done: lib.done,
        scanning: lib.scanning,
        version: app.getVersion(),
        update: release?.version || "",
        progress,
      };
    }
    case "pick": {
      const dirs = p === "folder";
      const res = await dialog.showOpenDialog(win, {
        title: dirs ? "Dossier, disque ou carte SD" : "Ajouter des vidéos",
        properties: dirs
          ? ["openDirectory", "multiSelections"]
          : ["openFile", "multiSelections"],
        filters: dirs ? [] : [{ name: "Vidéos", extensions }],
      });
      if (!res.canceled) return lib.scan(res.filePaths);
      break;
    }
    case "refresh":
      return lib.refresh();
    case "relink": {
      const path = (
        await dialog.showOpenDialog(win, {
          title: "Retrouver l’original sur un autre disque",
          properties: ["openFile"],
          filters: [{ name: "Vidéos", extensions }],
        })
      ).filePaths[0];
      if (!path) return false;
      await lib.relink(z.uuid().parse(p), path);
      return true;
    }
    case "edit":
      return lib.edit(p.id, p.values);
    case "segment": {
      if (
        [...lib.jobs.values()].some(
          (j) =>
            j.kind === "analysis" &&
            j.value === p.id &&
            ["pending", "active", "paused"].includes(j.state),
        )
      )
        throw Error("Termine ou annule l’analyse avant de modifier la note.");
      const v = lib.get(p.id),
        s = v.segments[p.index];
      if (!s || !Number.isInteger(p.index)) throw Error("Séquence invalide");
      s.manual =
        p.score === null
          ? undefined
          : z.number().min(0).max(100).parse(p.score);
      lib.save(v);
      break;
    }
    case "collection": {
      const name = z.string().trim().min(1).max(70).parse(p);
      lib.collections = [...new Set([...lib.collections, name])];
      lib.put("collections", lib.collections);
      break;
    }
    case "queue":
      for (const id of ids.parse(p.ids))
        lib.queue(p.proxy ? "proxy" : "analysis", id, p.force === true);
      lib.pump();
      break;
    case "control":
      lib.control(p.action, p.id);
      break;
    case "proxyExists":
      return existsSync(cachePath(lib.settings.cache, lib.get(p), "proxy"));
    case "project":
      return lib.updateProject(p);
    case "removeProject":
      if (
        await confirm(
          "Retirer le projet ?",
          "Les vidéos originales restent à leur emplacement.",
        )
      ) {
        lib.removeProject(z.uuid().parse(p));
        return true;
      }
      break;
    case "settings": {
      const next = config.parse({
        ...lib.settings,
        ...p,
        cache: lib.settings.cache,
      });
      if (!next.sharp && !next.steady && !next.exposure)
        throw Error("Au moins un critère doit être actif.");
      lib.settings = next;
      lib.put("settings", next);
      lib.pump();
      break;
    }
    case "cache": {
      const dir = await folder("Choisir un dossier pour le cache de Versant");
      if (!dir) return;
      if (lib.active.size)
        throw Error("Suspendez les tâches avant de changer de cache.");
      const dest = join(dir, "Versant-apercus");
      await mkdir(dest, { recursive: true });
      for (const v of lib.videos.values())
        for (const k of ["thumb", "preview", "proxy"]) {
          const src = cachePath(lib.settings.cache, v, k),
            to = cachePath(dest, v, k);
          if (existsSync(src) && !existsSync(to)) await copyFile(src, to, 1);
        }
      lib.settings.cache = dest;
      lib.put("settings", lib.settings);
      break;
    }
    case "reveal": {
      const v = lib.get(p);
      await lib.check(v);
      shell.showItemInFolder(v.path);
      break;
    }
    case "backup": {
      const path = await output("Versant-" + Date.now(), "json");
      if (path) {
        await lib.backup(path);
        return path;
      }
      break;
    }
    case "restore": {
      const path = (
        await dialog.showOpenDialog(win, {
          properties: ["openFile"],
          filters: [{ name: "Sauvegarde Versant", extensions: ["json"] }],
        })
      ).filePaths[0];
      if (
        !path ||
        !(await confirm(
          "Remplacer la bibliothèque et les projets ?",
          "Utilisez uniquement une sauvegarde de confiance. Une copie de sécurité sera conservée dans les données locales.",
        ))
      )
        return;
      await lib.backup(
        join(
          app.getPath("userData"),
          "avant-restauration-" + Date.now() + ".json",
        ),
      );
      await lib.restore(path);
      plan = undefined;
      for (const v of lib.videos.values())
        if (
          !v.offline &&
          !existsSync(cachePath(lib.settings.cache, v, "thumb"))
        )
          lib.queue("import", v.path);
      lib.pump();
      return true;
    }
    case "plan": {
      const root = await folder("Dossier de destination des copies");
      if (!root) return;
      plan = {
        root,
        items: lib.plan(
          ids.parse(p.ids),
          root,
          z.string().max(512).parse(p.rule),
          String(p.project || ""),
        ),
      };
      return plan.items;
    }
    case "copy": {
      if (!plan || plan.items[0]?.id !== p) throw Error("Aperçu expiré");
      const current = plan;
      plan = undefined;
      await lib.copy(current.root, current.items);
      return current.items.length;
    }
    case "undo": {
      const entry = lib.history.find((e) => e.id === p && !e.undone);
      if (
        !entry ||
        !(await confirm(
          "Placer uniquement cette copie dans la Corbeille ?",
          entry.to + "\nL’original et son empreinte seront contrôlés.",
        ))
      )
        return;
      if (
        entry.hash !== (await hashFile(entry.from)) ||
        entry.hash !== (await hashFile(entry.to)) ||
        [...lib.videos.values()].some(
          (v) => v.path.toLowerCase() === entry.to.toLowerCase(),
        )
      )
        throw Error(
          "Original absent, fichier modifié ou copie indexée. Annulation refusée.",
        );
      await shell.trashItem(entry.to);
      entry.undone = true;
      lib.put("copy", entry);
      return true;
    }
    case "csv": {
      const dest = await output("Versant-plans", "csv");
      if (dest) {
        await writeFile(
          dest,
          lib.csv(
            ids.parse(p.ids),
            p.clips ? z.array(clip).parse(p.clips) : undefined,
          ),
          { flag: "wx" },
        );
        return dest;
      }
      break;
    }
    case "export": {
      const cuts = z
        .array(clip)
        .min(1)
        .parse(p.clips)
        .map((c) => ({ ...c, source: lib.get(c.video) }));
      const dest = await output("Versant-montage", "mp4");
      if (!dest) return;
      for (const c of cuts) await lib.check(c.source);
      exporter = new AbortController();
      progress = 0;
      notify();
      try {
        await exportMovie(cuts, dest, p.mode, exporter.signal, (n) => {
          progress = n;
          notify();
        });
        return dest;
      } finally {
        progress = null;
        exporter = undefined;
        notify();
      }
    }
    case "abortExport":
      exporter?.abort();
      break;
    case "updates":
      release = await latest(app.getVersion());
      return release?.version;
    case "install":
      if (
        release &&
        (await confirm(
          "Installer Versant " + release.version + " ?",
          "Le téléchargement GitHub sera contrôlé avant lancement.",
        ))
      ) {
        const exe = await download(app.getPath("temp"), release);
        const error = await shell.openPath(exe);
        if (error) throw Error(error);
        setImmediate(() => app.quit());
      }
      break;
    case "licenses":
      return (
        (await readFile(join(__dirname, "NOTICE.txt"), "utf8")) +
        "\n\n" +
        (await readFile(
          join(
            app.isPackaged ? join(process.resourcesPath, "media") : "vendor",
            "FFmpeg.txt",
          ),
          "utf8",
        ))
      );
    default:
      throw Error("Commande inconnue");
  }
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(async () => {
      const dir = app.getPath("userData");
      mkdirSync(dir, { recursive: true });
      lib = new Library(dir);
      try {
        mkdirSync(lib.settings.cache, { recursive: true });
      } catch {
        /* Reste consultable hors ligne */
      }
      lib.notify = notify;
      protocol.handle("versant", media);
      session.defaultSession.setPermissionRequestHandler((_w, _p, cb) =>
        cb(false),
      );
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ["http://*/*", "https://*/*"] },
        (_d, cb) => cb({ cancel: true }),
      );
      win = new BrowserWindow({
        width: 1390,
        height: 910,
        minWidth: 930,
        minHeight: 650,
        show: false,
        backgroundColor: "#101c24",
        autoHideMenuBar: true,
        icon: join(__dirname, "icone.png"),
        webPreferences: {
          preload: join(__dirname, "preload.cjs"),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
        },
      });
      win.setMenu(null);
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (e) => e.preventDefault());
      app.on("second-instance", () => {
        win.restore();
        win.focus();
      });
      ipcMain.handle("versant-drop", (e, paths) => {
        authorize(e);
        return lib.scan(z.array(z.string()).parse(paths));
      });
      ipcMain.handle("versant", async (e, k, p) => {
        authorize(e);
        const exclusive = [
          "relink",
          "export",
          "copy",
          "undo",
          "restore",
          "cache",
          "install",
          "backup",
          "csv",
        ].includes(k);
        if (exclusive && writing)
          throw Error("Une opération sur les fichiers est en cours.");
        if (exclusive) writing = true;
        try {
          return await action(k, p);
        } catch (err) {
          throw Error(message(err));
        } finally {
          if (exclusive) writing = false;
          if (
            [
              "project",
              "edit",
              "segment",
              "removeProject",
              "collection",
            ].includes(k) &&
            !win.isDestroyed()
          ) {
            win.webContents.send("changed");
          } else if (k !== "state" && k !== "proxyExists") notify();
        }
      });
      win.once("ready-to-show", () => win.show());
      win.on("close", (e) => {
        if (closed) return;
        e.preventDefault();
        if (closing) return;
        if (writing) {
          dialog.showErrorBox(
            "Opération en cours",
            "Terminez la copie ou annulez l’export avant de quitter.",
          );
          return;
        }
        closing = true;
        lib.close().finally(() => {
          closed = true;
          win.destroy();
          app.quit();
        });
      });
      win.on("focus", () => {
        if (!closing) void lib.refresh();
      });
      await win.loadFile(doc);
      await lib.refresh();
      lib.pump();
      if (lib.settings.updates)
        latest(app.getVersion())
          .then((x) => {
            release = x;
            notify();
          })
          .catch(() => {});
    })
    .catch((e) => {
      dialog.showErrorBox("Démarrage impossible", message(e));
      app.exit(1);
    });
