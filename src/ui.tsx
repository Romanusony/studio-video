import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  PanelsTopLeft,
  Images,
  ScanLine,
  Clapperboard,
  Star,
  Plus,
  HardDrive,
  Settings as Cog,
  Search,
  Sun,
  Moon,
  FolderOpen,
  FileVideo,
  Clock3,
  Copy,
  Film,
  Mountain,
  Play,
  ArrowUpRight,
  Layers,
  FolderInput,
  ListChecks,
  Download,
  ChevronRight,
} from "lucide-react";
import type { State, Video } from "./shared";
import { duration, bytes, rank } from "./shared";
import {
  Context,
  useStudio,
  call,
  Thumb,
  asset,
  fmt,
  Modal,
  PickProject,
  NewCollection,
} from "./client";
import { Gallery, Details, Analysis } from "./gallery";
import { Projects, Settings, Queue, Organize } from "./work";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/manrope/latin-800.css";
import "./ui.css";
const dashboard = "Tableau de bord",
  gallery = "Bibliothèque",
  analysis = "Analyse et tri";
function Import() {
  const { open, toast, go } = useStudio();
  async function pick(type: string) {
    const result = await call("pick", type);
    if (result) {
      open(null);
      go("Tâches");
      toast(
        result.found +
          " " +
          (result.found === 1 ? "fichier trouvé" : "fichiers trouvés") +
          (result.skipped ? " · " + result.skipped + " ignorés" : ""),
      );
    }
  }
  return (
    <Modal title="Importer des vidéos">
      <p>
        Les originaux restent à leur emplacement. Versant crée ses aperçus
        localement.
      </p>
      <button className="line" onClick={() => pick("files")}>
        <FileVideo /> Choisir des vidéos
      </button>
      <button className="line" onClick={() => pick("folder")}>
        <FolderOpen /> Dossier, carte SD ou disque externe
      </button>
      <p>Tu peux aussi déposer des fichiers ou des dossiers dans la fenêtre.</p>
    </Modal>
  );
}
function Dashboard() {
  const { videos, projects, go, settings, jobs, open, done, view } =
    useStudio();
  const best = videos
    .flatMap((v) =>
      v.segments.map((s, i) => ({ v, s, i, r: rank(s, settings) })),
    )
    .filter((x) => x.r >= settings.threshold)
    .sort((a, b) => b.r - a.r);
  const recent = [...videos]
    .sort((a, b) => b.imported.localeCompare(a.imported))
    .slice(0, 4);
  const p = projects[0],
    v =
      videos.find((x) => x.id === p?.clips[0]?.video) ??
      (!p ? recent[0] : undefined);
  const stats = [
    [
      videos.length === 1 ? "vidéo" : "vidéos",
      videos.length.toLocaleString("fr"),
      Film,
      gallery,
    ],
    [
      "de rushes",
      duration(videos.reduce((s, v) => s + v.duration, 0)),
      Clock3,
      gallery,
    ],
    [
      "sur disque",
      bytes(videos.reduce((s, v) => s + v.size, 0)),
      HardDrive,
      "Rangement",
    ],
    [
      "copies identiques",
      videos.length - new Set(videos.map((v) => v.hash)).size,
      Copy,
      "Doublons",
    ],
  ] as const;
  const task = jobs.find((j) => j.state === "active");
  const ratio =
    (done + jobs.reduce((a, j) => a + j.progress, 0)) /
    Math.max(1, done + jobs.length);
  return (
    <>
      <div className="hero">
        <img
          src={v ? asset(v) : "crete.jpg"}
          onError={(e) => (e.currentTarget.src = "crete.jpg")}
        />
        <div>
          <small>
            <Mountain />
            {p
              ? "Dernier projet"
              : v
                ? "Dernier import"
                : "Bienvenue dans Versant"}
          </small>
          <h1>{p?.name || v?.name || "Ta vidéothèque locale"}</h1>
          <p>
            {p
              ? fmt(p.updated) +
                "   /   " +
                p.clips.length +
                " plans   /   " +
                duration(p.clips.reduce((a, c) => a + c.end - c.start, 0))
              : v
                ? fmt(v.date) +
                  "   /   " +
                  v.camera +
                  "   /   " +
                  duration(v.duration)
                : "Retrouve tes meilleures prises et prépare ton prochain montage."}
          </p>
          <button
            className="primary"
            onClick={() =>
              p ? go("Projets", p.id) : v ? view(v) : open(<Import />)
            }
          >
            {p || v ? <Play /> : <Plus />}
            {p
              ? "Reprendre le projet"
              : v
                ? "Voir la vidéo"
                : "Importer mes vidéos"}
          </button>
        </div>
      </div>
      <div className="stats">
        {stats.map(([label, value, I, page]) => (
          <button key={label} onClick={() => go(page)}>
            <i>
              <I />
            </i>
            <div>
              <b>{value}</b>
              <span>{label}</span>
            </div>
          </button>
        ))}
      </div>
      <div className="dash">
        <div>
          <div className="spread row">
            <h2>Meilleures séquences</h2>
            <button className="link" onClick={() => go(analysis)}>
              Tout voir
            </button>
          </div>
          <div className="three">
            {best.slice(0, 3).map(({ v, s, i, r }) => (
              <button
                className="plan"
                key={v.id + i}
                onClick={() => go(analysis, v.id + ":" + i)}
              >
                <Thumb v={v} />
                <em>
                  <Star size={14} />
                  {r}
                </em>
                <strong>{v.name}</strong>
                <span>
                  {duration(s.start)} – {duration(s.end)}
                </span>
              </button>
            ))}
          </div>
          {!best.length && (
            <button
              className="hint"
              onClick={() => (videos.length ? go(analysis) : open(<Import />))}
            >
              <ScanLine />
              {videos.length
                ? "Consulter les analyses et régler le seuil de sélection"
                : "Les plans recommandés apparaîtront ici après analyse."}
            </button>
          )}
        </div>
        <section className="card">
          <h3>
            <ScanLine />
            {jobs.length ? "File de traitement" : "Analyse locale"}
          </h3>
          <div className="row spread">
            <strong>
              {task?.name || (!jobs.length ? "Vidéos analysées" : "En attente")}
            </strong>
            <b>
              {jobs.length
                ? Math.round(ratio * 100) + " %"
                : videos.filter((v) => v.segments.length).length +
                  " / " +
                  videos.length}
            </b>
          </div>
          <progress
            value={
              jobs.length
                ? ratio
                : videos.filter((v) => v.segments.length).length /
                  Math.max(1, videos.length)
            }
          />
          <button className="link" onClick={() => go("Tâches")}>
            Voir les tâches <ArrowUpRight />
          </button>
        </section>
      </div>
      {!!videos.length && (
        <>
          <h2>Dernières importations</h2>
          <div className="four">
            {recent.map((v) => (
              <button className="plan" key={v.id} onClick={() => view(v)}>
                <Thumb v={v} />
                <strong>{v.name}</strong>
                <span>{fmt(v.imported)}</span>
              </button>
            ))}
          </div>
          <div className="three">
            {(["date", "camera", "category"] as const).map((field, i) => {
              const map = new Map<string, number>();
              videos.forEach((v) => {
                const k = field === "date" ? v.date.slice(0, 10) : v[field];
                map.set(k, (map.get(k) || 0) + 1);
              });
              return (
                <section className="card" key={field}>
                  <h3>
                    {["Dates de prise de vue", "Appareils", "Catégories"][i]}
                  </h3>
                  {[...map]
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 6)
                    .map(([k, n]) => (
                      <div className="row spread" key={k}>
                        <span>{k}</span>
                        <b>{n}</b>
                      </div>
                    ))}
                </section>
              );
            })}
          </div>
        </>
      )}
      {!!projects.length && (
        <>
          <h2>Projets récents</h2>
          {projects.slice(0, 4).map((p) => (
            <button
              className="line"
              key={p.id}
              onClick={() => go("Projets", p.id)}
            >
              {p.name} · {p.clips.length} plans <ChevronRight />
            </button>
          ))}
        </>
      )}
    </>
  );
}
function App() {
  const [state, load] = useState<State & { progress: number | null }>(),
    [page, navigate] = useState(dashboard),
    [target, id] = useState(""),
    [modal, open] = useState<ReactNode>(null),
    [msg, show] = useState(""),
    [search, query] = useState(""),
    [collection, choose] = useState(""),
    [drag, drop] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null),
    main = useRef<HTMLElement>(null),
    timeout = useRef<number>(0);
  function toast(s: string) {
    show(s);
    clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => show(""), 5500);
  }
  function go(p: string, t = "") {
    open(null);
    navigate(p);
    id(t);
    choose("");
    query("");
    main.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    const refresh = async () => load(await call("state"));
    const stop = window.studio.listen(refresh);
    void refresh();
    const errors = (e: PromiseRejectionEvent) => {
      toast(String(e.reason?.message || e.reason).replace(/^.*Error: /, ""));
      e.preventDefault();
    };
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        open(null);
        drop(false);
      }
      if (e.ctrlKey && e.key === "k") {
        e.preventDefault();
        go(gallery);
        searchBox.current?.focus();
      }
      if (e.ctrlKey && e.key === "i") {
        e.preventDefault();
        open(<Import />);
      }
      if (e.ctrlKey && e.key === "n") {
        e.preventDefault();
        open(<PickProject clips={[]} />);
      }
    }
    window.addEventListener("keydown", keys);
    window.addEventListener("unhandledrejection", errors);
    return () => {
      stop();
      window.removeEventListener("keydown", keys);
      window.removeEventListener("unhandledrejection", errors);
    };
  }, []);
  if (!state)
    return <div className="empty">{msg || "Ouverture de Versant…"}</div>;
  const { videos, settings, jobs, collections } = state;
  const set = (p: object) => void call("settings", p);
  const view = (v: Video) => open(<Details id={v.id} />);
  const nav = [
    [dashboard, PanelsTopLeft],
    [gallery, Images],
    [analysis, ScanLine],
    ["Projets", Clapperboard],
    ["Favoris", Star],
    ["Doublons", Copy],
    ["Rangement", FolderInput],
    ["Tâches", ListChecks],
  ] as const;
  return (
    <Context.Provider
      value={{
        ...state,
        page,
        target,
        go,
        open,
        toast,
        set,
        view,
        add: (clips) => open(<PickProject clips={clips} />),
        edit: (v, values) => void call("edit", { id: v.id, values }),
        search,
        collection,
      }}
    >
      <div
        className={"app " + (settings.dark ? "" : "light")}
        onDragOver={(e) => {
          e.preventDefault();
          if (e.dataTransfer.types.includes("Files")) drop(true);
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) drop(false);
        }}
        onDrop={async (e) => {
          e.preventDefault();
          drop(false);
          if (e.dataTransfer.files.length) {
            const value = window.studio.drop(Array.from(e.dataTransfer.files));
            go("Tâches");
            const r = await value;
            toast(
              r.found +
                " vidéo(s) détectée(s), " +
                r.skipped +
                " entrée(s) ignorée(s)",
            );
          }
        }}
      >
        <aside>
          <div className="brand">
            <img src="versant.svg" />
            Versant
          </div>
          <nav>
            {nav.map(([name, Icon]) => (
              <button
                key={name}
                onClick={() => go(name)}
                className={page === name && !collection ? "on" : ""}
              >
                <Icon />
                {name}
                {name === "Tâches" && jobs.length > 0 && <b>{jobs.length}</b>}
              </button>
            ))}
            <hr />
            <small>Collections</small>
            {collections.map((s, j) => (
              <button
                key={s}
                className={collection === s ? "on" : ""}
                onClick={() => {
                  go(gallery);
                  choose(s);
                }}
              >
                <i
                  style={{
                    background: ["#68e5cc", "#efad75", "#959de9"][j % 3],
                  }}
                />
                <strong>{s}</strong>
                <span>
                  {videos.filter((v) => v.collections.includes(s)).length}
                </span>
              </button>
            ))}
            <button onClick={() => open(<NewCollection />)}>
              <Plus />
              Nouvelle collection
            </button>
          </nav>
          <div className="bottom">
            <button className="disk" onClick={() => go("Paramètres")}>
              <HardDrive />
              {bytes(state.space)} libres
            </button>
            <button
              className={page === "Paramètres" ? "on" : ""}
              onClick={() => go("Paramètres")}
            >
              <Cog />
              Paramètres {state.update && <Download />}
            </button>
          </div>
        </aside>
        <main ref={main}>
          <header>
            <h1>{collection || page}</h1>
            <div className="search">
              <Search />
              <input
                placeholder="Rechercher une vidéo"
                ref={searchBox}
                value={search}
                onChange={(e) => {
                  if (![gallery, "Favoris", "Doublons"].includes(page))
                    go(gallery);
                  query(e.target.value);
                }}
              />
              <kbd>Ctrl K</kbd>
            </div>
            <button
              title="Changer de thème"
              onClick={() => set({ dark: !settings.dark })}
            >
              {settings.dark ? <Moon /> : <Sun />}
            </button>
            <button className="primary" onClick={() => open(<Import />)}>
              <Plus />
              Importer
            </button>
          </header>
          {state.update && (
            <button className="line" onClick={() => call("install")}>
              <Download />
              Versant {state.update} disponible · Installer
            </button>
          )}
          {state.progress !== null && (
            <div className="row card">
              Export vidéo <progress value={state.progress} />
              <button onClick={() => call("abortExport")}>Annuler</button>
            </div>
          )}
          {page === dashboard ? (
            <Dashboard />
          ) : page === analysis ? (
            <Analysis key={target} />
          ) : page === "Projets" ? (
            <Projects key={target} />
          ) : page === "Paramètres" ? (
            <Settings />
          ) : page === "Tâches" ? (
            <Queue />
          ) : page === "Rangement" ? (
            <Organize />
          ) : (
            <Gallery key={page + collection} />
          )}
        </main>
        {modal}
        {drag && (
          <div className="veil drag">
            <Layers />
            Déposer pour importer
          </div>
        )}
        {msg && (
          <button className="toast" onClick={() => show("")}>
            {msg}
          </button>
        )}
      </div>
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
