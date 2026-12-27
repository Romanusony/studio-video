import { createContext, useContext, useState, useRef, useEffect } from "react";
import type { ReactNode } from "react";
import type { Video, State, Clip, Settings, Project } from "./shared";
import { Film, Pause, Play, X, Volume2, Maximize } from "lucide-react";
import { duration } from "./shared";
declare global {
  interface Window {
    studio: {
      call: (k: string, p?: any) => Promise<any>;
      listen: (cb: () => void) => () => void;
      drop: (files: File[]) => Promise<any>;
    };
  }
}
export const call = window.studio.call;
export type UI = State & {
  progress: number | null;
  page: string;
  go: (page: string, id?: string) => void;
  target: string;
  open: (x: ReactNode) => void;
  toast: (s: string) => void;
  set: (o: Partial<Settings>) => void;
  edit: (v: Video, values: Partial<Video>) => void;
  view: (v: Video) => void;
  add: (clips: Clip[]) => void;
  search: string;
  collection: string;
};
export const Context = createContext<UI>(null!);
export const useStudio = () => useContext(Context);
export const whole = (v: Video) => ({
  video: v.id,
  start: 0,
  end: v.duration,
  note: "",
});
export const asset = (v: Video, type = "thumb") =>
  "versant://" + type + "/" + v.id + "?v=" + v.hash.slice(0, 8);
export const fmt = (s: string) =>
  new Date(s).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const uniq = (a: string[]) => [...new Set(a)].filter(Boolean).sort();
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Film size={34} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Modal({
  title,
  children,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const { open } = useStudio();
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) open(null);
      }}
    >
      <section
        className={"modal " + (wide ? "wide" : "")}
        role="dialog"
        aria-label={title}
      >
        <div className="row spread">
          <h2>{title}</h2>
          <button aria-label="Fermer" onClick={() => open(null)}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Thumb({ v, hover = false }: { v?: Video; hover?: boolean }) {
  const [active, toggle] = useState(false);
  return (
    <div
      className="thumb"
      onMouseEnter={() => toggle(hover)}
      onMouseLeave={() => toggle(false)}
    >
      <Film />
      {v && (
        <>
          <img
            loading="lazy"
            src={asset(v)}
            alt=""
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            onLoad={(e) => (e.currentTarget.style.visibility = "visible")}
          />
          {active && <video muted autoPlay loop src={asset(v, "preview")} />}
        </>
      )}
    </div>
  );
}
export function Player({
  v,
  start = 0,
  end,
  auto = false,
  next,
  seek,
}: {
  v: Video;
  start?: number;
  end?: number;
  auto?: boolean;
  next?: () => void;
  seek?: (n: number) => void;
}) {
  const { jobs, toast } = useStudio(),
    ref = useRef<HTMLVideoElement>(null);
  const [time, tick] = useState(start),
    [playing, play] = useState(false),
    [fallback, proxy] = useState(false),
    [error, fail] = useState(false);
  const task = jobs.find((j) => j.kind === "proxy" && j.value === v.id);
  const finish = end ?? v.duration;
  useEffect(() => {
    if (!task)
      call("proxyExists", v.id).then((ok) => {
        if (ok) {
          proxy(true);
          fail(false);
        }
      });
  }, [task, v.id]);
  useEffect(() => {
    const el = ref.current!;
    el.currentTime = start;
    tick(start);
    if (auto && el.readyState >= 1) void el.play().catch(() => fail(true));
  }, [start, fallback, auto, v.id]);
  const toggle = () => {
    const el = ref.current!;
    if (el.paused) {
      if (el.currentTime >= finish - 0.04) el.currentTime = start;
      el.play().catch(() => fail(true));
    } else el.pause();
  };
  const stop = () => {
    const el = ref.current!;
    el.pause();
    if (next) next();
    else el.currentTime = start;
  };
  return (
    <div className="player">
      <video
        ref={ref}
        autoPlay={auto}
        onLoadedMetadata={(event) => {
          const el = event.currentTarget;
          el.currentTime = start;
          if (auto && el.paused) void el.play().catch(() => fail(true));
        }}
        src={asset(v, fallback ? "proxy" : "source")}
        poster={asset(v)}
        onClick={toggle}
        onError={() => fail(true)}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onEnded={stop}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          tick(el.currentTime);
          seek?.(el.currentTime);
          if (!el.paused && finish < v.duration && el.currentTime >= finish)
            stop();
        }}
      />
      {error && (
        <div className="fallback">
          <p>
            {v.offline
              ? "Original hors ligne"
              : task
                ? "Conversion locale · " +
                  Math.round(task.progress * 100) +
                  " %"
                : "Lecture directe indisponible"}
          </p>
          {!task && !v.offline && (
            <button
              onClick={() => {
                void call("queue", { ids: [v.id], proxy: true });
                toast("Conversion locale en file d’attente");
              }}
            >
              Créer une version de lecture
            </button>
          )}
        </div>
      )}
      <div className="controls row">
        <button aria-label={playing ? "Pause" : "Lecture"} onClick={toggle}>
          {playing ? <Pause /> : <Play />}
        </button>
        <span>
          {duration(time)} / {duration(finish)}
        </span>
        <input
          aria-label="Position"
          type="range"
          min={start}
          max={finish}
          step=".01"
          value={time}
          onChange={(e) => (ref.current!.currentTime = +e.target.value)}
        />
        <Volume2 />
        <input
          aria-label="Volume"
          className="vol"
          type="range"
          min="0"
          max="1"
          step=".05"
          defaultValue="1"
          onChange={(e) => (ref.current!.volume = +e.target.value)}
        />
        <select
          aria-label="Vitesse"
          defaultValue="1"
          onChange={(e) => (ref.current!.playbackRate = +e.target.value)}
        >
          {[0.25, 0.5, 0.75, 1, 1.5, 2].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
        <button
          title="Plein écran"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : ref.current!.parentElement!.requestFullscreen()
          }
        >
          <Maximize />
        </button>
      </div>
    </div>
  );
}
export function PickProject({ clips }: { clips: Clip[] }) {
  const { projects, open, go } = useStudio();
  const [name, setName] = useState(""),
    [kind, type] = useState("Drone");
  async function save(p?: Project) {
    const result = await call(
      "project",
      p
        ? { ...p, clips: [...p.clips, ...clips] }
        : {
            id: crypto.randomUUID(),
            name: name.trim(),
            kind,
            clips,
            updated: "",
          },
    );
    open(null);
    go("Projets", result.id);
  }
  return (
    <Modal title={clips.length ? "Ajouter au projet" : "Nouveau projet"}>
      {!!clips.length &&
        projects.map((p) => (
          <button className="line" key={p.id} onClick={() => save(p)}>
            {p.name} · {p.clips.length} plans
          </button>
        ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          Nom du nouveau projet
          <input
            autoFocus
            placeholder="Au-dessus des Alpes"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => type(e.target.value)}>
            {["Drone", "BMX", "Voyage", "YouTube", "Personnalisé"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={!name.trim()}>
          Créer le projet
        </button>
      </form>
    </Modal>
  );
}
export function NewCollection() {
  const { open } = useStudio();
  return (
    <Modal title="Nouvelle collection">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await call("collection", new FormData(e.currentTarget).get("name"));
          open(null);
        }}
      >
        <input
          required
          name="name"
          autoFocus
          maxLength={70}
          placeholder="Sorties en montagne"
        />
        <button className="primary">Créer</button>
      </form>
    </Modal>
  );
}
