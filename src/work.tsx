import { useState, useRef } from "react";
import {
  Play,
  Plus,
  ChevronLeft,
  ChevronRight,
  Pause,
  Trash2,
  RotateCcw,
  GripVertical,
  FileDown,
  FolderInput,
} from "lucide-react";
import { duration } from "./shared";
import type { Clip, Entry, Job } from "./shared";
import {
  useStudio,
  call,
  Thumb,
  Empty,
  Modal,
  PickProject,
  Player,
  fmt,
  whole,
} from "./client";
import { Criteria } from "./gallery";
export function Export({ clips }: { clips: Clip[] }) {
  const { toast, open } = useStudio();
  const [mode, pick] = useState("1080p");
  return (
    <Modal title="Exporter en MP4">
      <p>
        {clips.length} plan(s) ·{" "}
        {duration(clips.reduce((a, c) => a + c.end - c.start, 0))}
      </p>
      <label>
        Qualité
        <select value={mode} onChange={(e) => pick(e.target.value)}>
          {clips.length === 1 && (
            <option value="copy">Original · sans réencodage</option>
          )}
          {["720p", "1080p", "4K"].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <p>
        {mode === "copy"
          ? "Coupe sur image clé, potentiellement avant le point demandé. Les codecs doivent être compatibles MP4."
          : "H.264 · 30 i/s · AAC stéréo. Les proportions sont conservées avec des bandes si nécessaire."}
      </p>
      <button
        className="primary"
        onClick={async () => {
          open(null);
          const dest = await call("export", { mode, clips });
          if (dest) toast("Export terminé · " + dest);
        }}
      >
        <FileDown />
        Enregistrer la vidéo
      </button>
    </Modal>
  );
}
export function Projects() {
  const { videos, projects, target, go, open, toast } = useStudio();
  const p = projects.find((p) => p.id === target) || projects[0];
  const [idx, choose] = useState(0),
    [auto, preview] = useState(false),
    [selected, select] = useState("");
  const time = useRef(0),
    drag = useRef(-1);
  if (!p)
    return (
      <Empty title="Crée ton premier projet">
        <p>Les plans sont des références aux fichiers originaux.</p>
        <button
          className="primary"
          onClick={() => open(<PickProject clips={[]} />)}
        >
          Nouveau projet
        </button>
      </Empty>
    );
  const i = Math.min(idx, Math.max(0, p.clips.length - 1)),
    c = p.clips[i],
    v = videos.find((v) => v.id === c?.video);
  async function save(clips: Clip[], index: number) {
    preview(false);
    await call("project", { ...p, clips });
    choose(index);
  }
  function change(data: Partial<Clip>) {
    const copy = [...p.clips];
    copy[i] = { ...c, ...data };
    return save(copy, i);
  }
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from >= p.clips.length || to >= p.clips.length)
      return;
    const copy = [...p.clips];
    copy.splice(to, 0, copy.splice(from, 1)[0]);
    void save(copy, to);
  }
  return (
    <>
      <div className="row wrap tools">
        <select
          aria-label="Projet"
          value={p.id}
          onChange={(e) => go("Projets", e.target.value)}
        >
          {projects.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          title="Nouveau projet"
          onClick={() => open(<PickProject clips={[]} />)}
        >
          <Plus />
          Nouveau
        </button>
        <button
          onClick={() => {
            open(
              <Modal title="Renommer le projet">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const name = String(
                      new FormData(e.currentTarget).get("name"),
                    ).trim();
                    await call("project", { ...p, name });
                    open(null);
                  }}
                >
                  <input name="name" defaultValue={p.name} autoFocus required />
                  <button className="primary">Enregistrer</button>
                </form>
              </Modal>,
            );
          }}
        >
          Renommer
        </button>
        <button
          title="Retirer ce projet"
          onClick={async () => {
            if (await call("removeProject", p.id)) go("Projets");
          }}
        >
          <Trash2 />
        </button>
        <span className="spacer" />
        <span>
          {p.kind} · {p.clips.length} {p.clips.length === 1 ? "plan" : "plans"}{" "}
          · {duration(p.clips.reduce((s, c) => s + c.end - c.start, 0))}
        </span>
      </div>
      {v && c ? (
        <>
          <div className="split">
            <Player
              key={p.id + v.id + i + auto}
              v={v}
              start={auto ? c.start : 0}
              end={auto ? c.end : v.duration}
              auto={auto}
              next={
                auto
                  ? () =>
                      i + 1 < p.clips.length ? choose(i + 1) : preview(false)
                  : undefined
              }
              seek={(s) => (time.current = s)}
            />
            <section className="card">
              <h3>{v.name}</h3>
              <form
                key={JSON.stringify(c) + i}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  await change({
                    start: Number(f.get("start")),
                    end: Number(f.get("end")),
                    note: String(f.get("note")),
                  });
                  toast("Plan enregistré");
                }}
              >
                <div className="row">
                  {(["start", "end"] as const).map((k, j) => (
                    <label key={k}>
                      {j ? "Sortie" : "Entrée"} (s)
                      <input
                        name={k}
                        min="0"
                        max={v.duration}
                        step="any"
                        type="number"
                        defaultValue={c[k]}
                        required
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          const el = e.currentTarget.form!.elements.namedItem(
                            k,
                          ) as HTMLInputElement;
                          el.value = String(
                            Math.min(
                              v.duration,
                              Math.round(time.current * 1000) / 1000,
                            ),
                          );
                        }}
                      >
                        Ici
                      </button>
                    </label>
                  ))}
                </div>
                <label>
                  Note du plan
                  <input name="note" defaultValue={c.note} />
                </label>
                <button className="primary">Enregistrer le plan</button>
              </form>
              <div className="row wrap">
                <button onClick={() => open(<Export clips={[c]} />)}>
                  Extraire
                </button>
                <button
                  onClick={() =>
                    save(
                      p.clips.filter((_, j) => j !== i),
                      Math.max(0, i - 1),
                    )
                  }
                >
                  Retirer le plan
                </button>
              </div>
            </section>
          </div>
          <div className="row wrap tools">
            <button
              onClick={() => {
                if (!auto) choose(0);
                preview(!auto);
              }}
            >
              <Play />
              {auto ? "Arrêter" : "Prévisualiser"}
            </button>
            <button
              title="Reculer le plan"
              disabled={!i}
              onClick={() => move(i, i - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              title="Avancer le plan"
              disabled={i === p.clips.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ChevronRight />
            </button>
            <span className="spacer" />
            <button
              onClick={async () => {
                const f = await call("csv", {
                  ids: p.clips.map((c) => c.video),
                  clips: p.clips,
                });
                if (f) toast("CSV enregistré · " + f);
              }}
            >
              Exporter en CSV
            </button>
            <button
              className="primary"
              onClick={() => open(<Export clips={p.clips} />)}
            >
              Exporter le montage
            </button>
          </div>
          <div className="timeline">
            {p.clips.map((clip, j) => (
              <button
                key={j}
                className={j === i ? "on" : ""}
                draggable
                onDragStart={(e) => {
                  drag.current = j;
                  e.dataTransfer.setData("text/plain", String(j));
                }}
                onDragEnd={() => (drag.current = -1)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(drag.current, j);
                }}
                onClick={() => {
                  preview(false);
                  choose(j);
                }}
              >
                <Thumb v={videos.find((t) => t.id === clip.video)} />
                <span>
                  <GripVertical />
                  {j + 1} · {duration(clip.start)} – {duration(clip.end)}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <Empty title="Ajoute une vidéo ou une séquence depuis l’analyse" />
      )}
      <div className="row wrap tools">
        <select
          aria-label="Ajouter une vidéo"
          value={selected}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Choisir une vidéo</option>
          {videos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <button
          disabled={!selected}
          onClick={() =>
            save(
              [...p.clips, whole(videos.find((v) => v.id === selected)!)],
              p.clips.length,
            )
          }
        >
          <Plus />
          Ajouter la vidéo
        </button>
        <button onClick={() => go("Bibliothèque")}>
          Ouvrir la bibliothèque
        </button>
      </div>
    </>
  );
}
export function Queue() {
  const { jobs, scanning, done, go, videos } = useStudio();
  const ctl = (action: string, id?: string) => call("control", { action, id });
  const states: Record<Job["state"], string> = {
    active: "En cours",
    pending: "En attente",
    paused: "En pause",
    cancelled: "Annulé",
    error: "Échec",
  };
  return (
    <>
      <div className="row wrap tools">
        <button onClick={() => ctl("pause")}>
          <Pause />
          Suspendre
        </button>
        <button onClick={() => ctl("resume")}>
          <Play />
          Tout reprendre
        </button>
        <button onClick={() => ctl("cancel")}>Annuler tout</button>
        <button onClick={() => ctl("clear")}>
          Retirer les échecs et annulations
        </button>
      </div>
      <p>
        {scanning ? "Recherche des fichiers… · " : ""}
        {done} tâches terminées cette session · {jobs.length} restantes
      </p>
      {!jobs.length && (
        <Empty title="File vide">
          <button onClick={() => go("Bibliothèque")}>
            Voir la bibliothèque
          </button>
        </Empty>
      )}
      {jobs.slice(0, 100).map((j) => (
        <section className="card" key={j.id}>
          <div className="row wrap">
            <b>
              {
                { import: "Import", analysis: "Analyse", proxy: "Conversion" }[
                  j.kind
                ]
              }
            </b>
            <strong>{j.name}</strong>
            <span>
              {states[j.state]} · {Math.round(j.progress * 100)} %
            </span>
            <span className="spacer" />
            {["active", "pending"].includes(j.state) ? (
              <button onClick={() => ctl("pause", j.id)}>Suspendre</button>
            ) : (
              <button onClick={() => ctl("resume", j.id)}>Reprendre</button>
            )}
            <button
              onClick={() =>
                ctl(
                  ["error", "cancelled"].includes(j.state) ? "clear" : "cancel",
                  j.id,
                )
              }
            >
              {["error", "cancelled"].includes(j.state) ? "Retirer" : "Annuler"}
            </button>
          </div>
          <progress value={j.progress} />
          {j.error && <p className="warn">{j.error}</p>}
        </section>
      ))}
      {jobs.length > 100 && <p>100 premières tâches affichées</p>}
      {videos
        .filter((v) => v.warning)
        .map((v) => (
          <p className="warn" key={v.id}>
            {v.name} · {v.warning}
          </p>
        ))}
    </>
  );
}
export function Organize({ ids }: { ids?: string[] }) {
  const { settings, projects, videos, history, set, toast } = useStudio();
  const [rule, edit] = useState(settings.rule),
    [project, select] = useState(""),
    [plan, preview] = useState<Entry[]>([]),
    [busy, wait] = useState(false);
  const p = projects.find((t) => t.id === project);
  const selected =
    ids ||
    (p ? [...new Set(p.clips.map((c) => c.video))] : videos.map((v) => v.id));
  return (
    <>
      <section className="card">
        <h2>Copier et classer</h2>
        <p>
          {selected.length} vidéo(s). Les originaux restent en place. Les noms
          déjà utilisés reçoivent un numéro.
        </p>
        <label>
          Projet
          <select
            value={project}
            onChange={(e) => {
              select(e.target.value);
              preview([]);
            }}
          >
            <option value="">
              {ids ? "Sélection de la bibliothèque" : "Toutes les vidéos"}
            </option>
            {projects.map((t) => (
              <option value={t.id} key={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Règle de rangement
          <input
            value={rule}
            onChange={(e) => {
              edit(e.target.value);
              preview([]);
            }}
          />
        </label>
        <span>
          {"{année} · {date} · {catégorie} · {appareil} · {projet} · {nom}"}
        </span>
        <div className="row wrap">
          <button
            disabled={!selected.length || busy}
            onClick={async () => {
              const items = await call("plan", {
                ids: selected,
                rule,
                project: p?.name,
              });
              if (items) {
                preview(items);
                set({ rule });
              }
            }}
          >
            <FolderInput />
            Choisir la destination et prévisualiser
          </button>
          {!!plan.length && (
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                wait(true);
                try {
                  const n = await call("copy", plan[0].id);
                  toast(n + " copie(s) vérifiée(s)");
                } finally {
                  preview([]);
                  wait(false);
                }
              }}
            >
              {busy
                ? "Vérification en cours…"
                : "Confirmer les " + plan.length + " copies"}
            </button>
          )}
        </div>
        {plan.map((item) => (
          <p key={item.id}>
            {item.from}
            <br />→ {item.to}
          </p>
        ))}
      </section>
      <h2>Historique</h2>
      {history.map((item) => (
        <div className="line" key={item.id}>
          <span>
            {fmt(item.time)} · {item.to}
          </span>
          {item.undone ? (
            <span>Annulée</span>
          ) : (
            <button onClick={() => call("undo", item.id)}>
              <RotateCcw />
              Annuler la copie
            </button>
          )}
        </div>
      ))}
    </>
  );
}
export function Settings() {
  const { settings: s, set, open, toast, version, go } = useStudio();
  const [density, size] = useState(s.density);
  return (
    <>
      <section className="card">
        <h2>Affichage et analyse</h2>
        {(["dark", "auto", "gpu", "updates"] as const).map((k, i) => (
          <label className="toggle" key={k}>
            <input
              type="checkbox"
              checked={s[k]}
              onChange={(e) => set({ [k]: e.target.checked })}
            />
            {
              [
                "Thème sombre",
                "Analyser après l’import",
                "Essayer le décodage matériel avec repli sur le processeur",
                "Vérifier les versions sur GitHub au démarrage",
              ][i]
            }
          </label>
        ))}
        <label>
          Largeur des vignettes · {density} px
          <input
            type="range"
            min="180"
            max="420"
            value={density}
            onChange={(e) => {
              size(+e.target.value);
              set({ density: +e.target.value });
            }}
          />
        </label>
        <label>
          Traitements simultanés
          <select
            value={s.limit}
            onChange={(e) => set({ limit: +e.target.value })}
          >
            {[1, 2, 3].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button onClick={() => open(<Criteria />)}>Critères de tri</button>
      </section>
      <section className="card">
        <h2>Données locales</h2>
        <p>Cache · {s.cache}</p>
        <div className="row wrap">
          <button onClick={() => call("cache")}>Changer le cache</button>
          <button
            onClick={async () => {
              await call("refresh");
              toast("Disponibilité contrôlée");
            }}
          >
            Vérifier les disques
          </button>
          <button
            onClick={async () => {
              const path = await call("backup");
              if (path) toast("Sauvegarde créée · " + path);
            }}
          >
            Sauvegarder
          </button>
          <button
            onClick={async () => {
              if (await call("restore")) go("Tableau de bord");
            }}
          >
            Restaurer
          </button>
        </div>
        <p>
          La sauvegarde contient les projets, métadonnées et analyses. Conserve
          les vidéos originales séparément.
        </p>
      </section>
      <section className="card">
        <h2>Versant {version}</h2>
        <p>
          Ctrl I · Importer　 Ctrl K · Rechercher　 Ctrl N · Nouveau projet　
          Échap · Fermer
        </p>
        <div className="row wrap">
          <button
            onClick={async () =>
              toast(
                (await call("updates"))
                  ? "Nouvelle version disponible"
                  : "Aucune version plus récente publiée",
              )
            }
          >
            Vérifier les mises à jour
          </button>
          <button
            onClick={async () => {
              const t = await call("licenses");
              open(
                <Modal title="Licences">
                  <pre>{t}</pre>
                </Modal>,
              );
            }}
          >
            Licences et composants
          </button>
        </div>
      </section>
    </>
  );
}
