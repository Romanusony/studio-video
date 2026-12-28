import { useMemo, useState } from "react";
import {
  Star,
  LayoutGrid,
  List,
  SlidersHorizontal,
  ArrowDownUp,
  Plus,
  Folder,
  Check,
  ScanLine,
  FolderInput,
} from "lucide-react";
import {
  rank,
  rankedPlans,
  canRefresh,
  reasons,
  selectVideos,
  duration,
  bytes,
  twins,
  defaults,
} from "./shared";

import {
  useStudio,
  call,
  Thumb,
  fmt,
  Empty,
  Modal,
  Player,
  uniq,
  whole,
} from "./client";
import { Organize, Export } from "./work";
const analysis = "Analyse et tri";
function duplicates(all: Video[], similar: boolean) {
  const map = new Map<string, Video[]>();
  for (const v of all) {
    const k = similar
      ? String(Math.floor(Math.log(Math.max(15, v.duration)) * 10))
      : v.hash;
    const rows = map.get(k) || [];
    rows.push(v);
    map.set(k, rows);
  }
  if (!similar) return [...map.values()].filter((g) => g.length > 1).flat();
  const matches = new Set<Video>();
  for (const [k, rows] of map) {
    const next = map.get(String(+k + 1)) || [];
    for (const a of rows)
      for (const b of [...rows, ...next])
        if (twins(a, b)) {
          matches.add(a);
          matches.add(b);
        }
  }
  return [...matches];
}
export function Gallery() {
  const {
    page,
    settings,
    set,
    search,
    collection,
    videos,
    view,
    edit,
    add,
    open,
    go,
    toast,
  } = useStudio();
  const [filters, filter] = useState<Record<string, string>>({}),
    [panel, expand] = useState(false),
    [order, sort] = useState("date"),
    [asc, reverse] = useState(false),
    [checked, select] = useState<string[]>([]),
    [size, more] = useState(60),
    [similar, sim] = useState(false),
    [group, groupBy] = useState(false);
  const dup = page === "Doublons";
  const base = useMemo(
    () => (dup ? duplicates(videos, similar) : videos),
    [videos, dup, similar],
  );
  const visible = selectVideos(
    base,
    search,
    { ...filters, collection, favorite: page === "Favoris" ? "1" : "" },
    order,
    asc,
  );
  const chosen = visible.filter((v) => checked.includes(v.id)),
    target = chosen.length ? chosen : visible;
  const fields: Record<string, string[]> = {
    camera: uniq(videos.map((v) => v.camera)),
    category: uniq(videos.map((v) => v.category)),
    resolution: ["4K+", "Full HD+", "HD ou moins"],
    fps: uniq(videos.map((v) => String(v.fps))),
    codec: uniq(videos.map((v) => v.codec)),
    status: ["done", "pending", "offline"],
    color: uniq(videos.map((v) => v.color)),
  };
  const names: Record<string, string> = {
    camera: "Appareil",
    category: "Catégorie",
    resolution: "Définition",
    fps: "Images/s",
    codec: "Codec",
    status: "État",
    color: "Couleur",
    date: "Date de prise de vue",
    duration: "Durée",
    size: "Taille",
    name: "Nom",
    rating: "Étoiles",
    imported: "Importation",
  };
  const groups: Record<string, Video[]> = {};
  for (const v of visible.slice(0, size)) {
    const k = group
      ? fmt(v.date) + " · " + v.category
      : dup && !similar
        ? v.hash.slice(0, 12)
        : " ";
    (groups[k] ??= []).push(v);
  }
  return (
    <>
      <div className="row wrap tools">
        <b>
          {visible.length} {visible.length === 1 ? "vidéo" : "vidéos"}
        </b>
        <button className={panel ? "on" : ""} onClick={() => expand(!panel)}>
          <SlidersHorizontal />
          Filtres {Object.values(filters).filter(Boolean).length || ""}
        </button>
        {dup ? (
          <select
            value={similar ? "1" : "0"}
            onChange={(e) => sim(e.target.value === "1")}
          >
            <option value="0">Identiques · SHA-256</option>
            <option value="1">Ressemblances possibles</option>
          </select>
        ) : (
          <button className={group ? "on" : ""} onClick={() => groupBy(!group)}>
            Par sortie
          </button>
        )}
        <span className="spacer" />
        <select
          aria-label="Trier par"
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          {[
            "date",
            "imported",
            "name",
            "duration",
            "resolution",
            "fps",
            "size",
            "camera",
            "category",
            "rating",
          ].map((k) => (
            <option key={k} value={k}>
              {names[k]}
            </option>
          ))}
        </select>
        <button title="Inverser le tri" onClick={() => reverse(!asc)}>
          <ArrowDownUp />
        </button>
        <button
          title="Galerie"
          className={settings.list ? "" : "on"}
          onClick={() => set({ list: false })}
        >
          <LayoutGrid />
        </button>
        <button
          title="Liste"
          className={settings.list ? "on" : ""}
          onClick={() => set({ list: true })}
        >
          <List />
        </button>
      </div>
      {panel && (
        <section className="card filters">
          {Object.entries(fields).map(([k, opts]) => (
            <label key={k}>
              {names[k]}
              <select
                value={filters[k] || ""}
                onChange={(e) => filter({ ...filters, [k]: e.target.value })}
              >
                <option value="">Tous</option>
                {opts.map((x) => (
                  <option key={x} value={x}>
                    {(
                      {
                        done: "Analysé",
                        pending: "À analyser",
                        offline: "Hors ligne",
                      } as any
                    )[x] || x}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {Object.entries({
            from: "Du",
            to: "Au",
            min: "Minimum (s)",
            max: "Maximum (s)",
            rating: "Étoiles minimum",
          }).map(([k, n]) => (
            <label key={k}>
              {n}
              <input
                min="0"
                type={["from", "to"].includes(k) ? "date" : "number"}
                value={filters[k] || ""}
                onChange={(e) => filter({ ...filters, [k]: e.target.value })}
              />
            </label>
          ))}
          <button onClick={() => filter({})}>Réinitialiser</button>
        </section>
      )}
      {!!visible.length && (
        <div className="row wrap tools">
          <button
            onClick={() =>
              select(chosen.length ? [] : visible.map((v) => v.id))
            }
          >
            {chosen.length
              ? "Désélectionner (" + chosen.length + ")"
              : "Tout sélectionner"}
          </button>
          {chosen.length > 0 && (
            <>
              <button onClick={() => add(chosen.map(whole))}>
                <Plus />
                Projet
              </button>
              <button
                onClick={() =>
                  open(
                    <Modal title="Rangement" wide>
                      <Organize ids={chosen.map((v) => v.id)} />
                    </Modal>,
                  )
                }
              >
                <FolderInput />
                Copier
              </button>
              <button
                onClick={async () => {
                  await call("queue", { ids: chosen.map((v) => v.id) });
                  go("Tâches");
                }}
              >
                <ScanLine />
                Analyser
              </button>
            </>
          )}
          <span className="spacer" />
          <button
            onClick={async () => {
              const f = await call("csv", { ids: target.map((v) => v.id) });
              if (f) toast("CSV enregistré · " + f);
            }}
          >
            Exporter en CSV
          </button>
        </div>
      )}
      {dup && similar && (
        <p>
          Durée et empreinte visuelle proches. Vérifie les images avant de
          conclure.
        </p>
      )}
      {Object.entries(groups).map(([label, rows]) => (
        <div key={label}>
          {label !== " " && <h3>{label}</h3>}
          <div
            className={settings.list ? "list" : "grid"}
            style={{
              gridTemplateColumns:
                "repeat(auto-fill,minmax(" + settings.density + "px,1fr))",
            }}
          >
            {rows.map((v) => (
              <article
                key={v.id}
                className={checked.includes(v.id) ? "picked" : ""}
              >
                <button className="media" onClick={() => view(v)}>
                  <Thumb v={v} hover />
                  <em>{v.offline ? "Hors ligne" : duration(v.duration)}</em>
                </button>
                <button className="caption" onClick={() => view(v)}>
                  <strong>{v.name}</strong>
                  <span>
                    {v.camera} · {v.height}p · {v.fps} i/s
                  </span>
                  {(dup || settings.list) && (
                    <span title={v.path}>
                      {dup
                        ? v.path
                        : fmt(v.date) +
                          " · " +
                          bytes(v.size) +
                          " · " +
                          v.category}
                    </span>
                  )}
                  {v.color && (
                    <small
                      style={{
                        borderLeft:
                          "8px solid " +
                          ((
                            {
                              Rouge: "#d84343",
                              Orange: "#e67614",
                              Jaune: "#ffce32",
                              Vert: "#2baa89",
                              Bleu: "#4277f8",
                              Violet: "#a96af4",
                            } as Record<string, string>
                          )[v.color] || "gray"),
                        paddingLeft: 6,
                      }}
                    >
                      {v.color}
                    </small>
                  )}
                </button>
                <button
                  aria-label="Favori"
                  className={"fav " + (v.favorite ? "gold" : "")}
                  onClick={() => edit(v, { favorite: !v.favorite })}
                >
                  <Star fill={v.favorite ? "currentColor" : "none"} />
                </button>
                <input
                  type="checkbox"
                  aria-label={"Sélectionner " + v.name}
                  checked={checked.includes(v.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...checked, v.id]
                        : checked.filter((id) => id !== v.id),
                    )
                  }
                />
              </article>
            ))}
          </div>
        </div>
      ))}
      {visible.length > size && (
        <button className="line" onClick={() => more(size + 60)}>
          Afficher la suite
        </button>
      )}
      {!visible.length && (
        <Empty
          title={dup ? "Aucun doublon détecté" : "Aucune vidéo à afficher"}
        >
          <p>
            {videos.length
              ? "Essaie une autre recherche ou modifie les filtres."
              : "Importe un dossier ou dépose tes vidéos dans la fenêtre."}
          </p>
        </Empty>
      )}
    </>
  );
}
export function Details({ id }: { id: string }) {
  const { videos, collections, edit, go, add, open } = useStudio(),
    v = videos.find((t) => t.id === id)!;
  return (
    <Modal title={v.name} wide>
      <div className="split">
        <div>
          <Player key={v.path + v.offline} v={v} />
          {v.offline && (
            <button className="line" onClick={() => call("relink", id)}>
              Retrouver l’original sur un autre disque
            </button>
          )}
          <div className="row wrap">
            <button onClick={() => edit(v, { favorite: !v.favorite })}>
              <Star />
              {v.favorite ? "Retirer des favoris" : "Favori"}
            </button>
            <button onClick={() => go(analysis, id)}>
              <ScanLine />
              Analyse
            </button>
            <button onClick={() => add([whole(v)])}>
              <Plus />
              Projet
            </button>
            <button
              title="Afficher dans l’Explorateur"
              onClick={() => call("reveal", id)}
            >
              <Folder />
            </button>
            <button onClick={() => open(<Export clips={[whole(v)]} />)}>
              Exporter
            </button>
          </div>
          <p>{v.path}</p>
          <p>
            {fmt(v.date)} · {v.camera} · {bytes(v.size)} · {v.width} ×{" "}
            {v.height} · {v.codec} · {v.fps} i/s · {duration(v.duration)}
          </p>
          {v.gps && <p>GPS · {v.gps}</p>}
          {v.warning && <p className="warn">{v.warning}</p>}
          <div className="row wrap">
            {collections.map((s) => (
              <button
                key={s}
                className={v.collections.includes(s) ? "on" : ""}
                onClick={() =>
                  edit(v, {
                    collections: v.collections.includes(s)
                      ? v.collections.filter((a) => a !== s)
                      : [...v.collections, s],
                  })
                }
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            await call("edit", {
              id,
              values: { ...data, rating: Number(data.rating) },
            });
            open(null);
          }}
        >
          <label>
            Catégorie
            <input
              name="category"
              defaultValue={v.category}
              list="categories"
            />
            <datalist id="categories">
              {["Drone", "BMX", "Voyage", "Caméra", "Autre"].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </datalist>
          </label>
          <label>
            Étoiles
            <select name="rating" defaultValue={v.rating}>
              {[0, 1, 2, 3, 4, 5].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Couleur
            <select name="color" defaultValue={v.color}>
              <option value="">Aucune</option>
              {["Rouge", "Orange", "Jaune", "Vert", "Bleu", "Violet"].map(
                (n) => (
                  <option key={n}>{n}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Tags
            <input name="tags" defaultValue={v.tags} />
          </label>
          <label>
            Notes
            <textarea name="notes" defaultValue={v.notes} />
          </label>
          <button className="primary">Enregistrer</button>
        </form>
      </div>
    </Modal>
  );
}
export function Criteria() {
  const { settings, set, open } = useStudio();
  return (
    <Modal title="Critères de tri">
      <p>
        Les trois premiers poids déterminent la note. Le seuil et la part
        retenue ajustent la sélection sans nouvelle analyse.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const obj = Object.fromEntries(
            [...new FormData(e.currentTarget)].map(([k, v]) => [k, Number(v)]),
          );
          await call("settings", obj);
          open(null);
        }}
      >
        {(
          [
            "sharp",
            "steady",
            "exposure",
            "stillPenalty",
            "threshold",
            "selectionPercent",
          ] as const
        ).map((k, j) => (
          <label key={k}>
            {
              [
                "Netteté",
                "Stabilité",
                "Exposition",
                "Pénalité des plans fixes",
                "Note minimale recommandée",
                "Part des meilleurs plans par catégorie (%)",
              ][j]
            }
            <input
              name={k}
              defaultValue={settings[k]}
              type="number"
              min={k === "selectionPercent" ? 1 : 0}
              max="100"
              required
            />
          </label>
        ))}
        <small>
          La part est arrondie au plan supérieur. Choisis 100 % pour utiliser
          seulement le seuil. Les notes manuelles qui atteignent le seuil
          restent prioritaires.
        </small>
        <button className="primary">Appliquer</button>
      </form>
      <button
        onClick={() => {
          set({
            sharp: defaults.sharp,
            steady: defaults.steady,
            exposure: defaults.exposure,
            stillPenalty: defaults.stillPenalty,
            threshold: defaults.threshold,
            selectionPercent: defaults.selectionPercent,
          });
          open(null);
        }}
      >
        Valeurs par défaut
      </button>
    </Modal>
  );
}
export function Analysis() {
  const { videos, target, settings, open, jobs, go, add } = useStudio();
  const [focus, choose] = useState(target.split(":")[0] || videos[0]?.id),
    [requested, pick] = useState(Number(target.split(":")[1]) || 0),
    [onlyBest, filterBest] = useState(false),
    [category, selectCategory] = useState("");
  const v = videos.find((x) => x.id === focus) || videos[0];
  if (!v) return <Empty title="Importe une vidéo pour l’analyser" />;
  const index = v.segments[requested] ? requested : 0,
    s = v.segments[index],
    job = jobs.find((j) => j.value === v.id && j.kind === "analysis");
  const cut = s ? { ...whole(v), start: s.start, end: s.end } : whole(v);
  const all = rankedPlans(videos, settings);
  const list = category ? all.filter((x) => x.v.category === category) : all;
  const best = list.filter((x) => x.recommended);
  const current = all.find((x) => x.v.id === v.id && x.i === index);
  const pending = new Set(
    jobs.filter((j) => j.kind === "analysis").map((j) => j.value),
  );
  const refresh = videos.filter(
    (a) => a.category === v.category && canRefresh(a) && !pending.has(a.id),
  );
  return (
    <>
      <div className="row wrap tools">
        <select
          aria-label="Vidéo à analyser"
          value={v.id}
          onChange={(e) => {
            choose(e.target.value);
            pick(0);
          }}
        >
          {videos.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {job ? (
          <button onClick={() => go("Tâches")}>
            Tâches · {Math.round(job.progress * 100)} %
          </button>
        ) : (
          <button
            onClick={async () => {
              if (
                s &&
                !confirm("Remplacer les mesures et les notes corrigées ?")
              )
                return;
              await call("queue", { ids: [v.id], force: true });
            }}
          >
            {s ? "Réanalyser" : "Analyser"}
          </button>
        )}
        <span className="spacer" />
        <button onClick={() => open(<Criteria />)}>
          <SlidersHorizontal />
          Critères de tri
        </button>
      </div>
      {refresh.length > 0 && (
        <div className="row wrap tools">
          <span>
            Anciennes analyses · {v.category} · {refresh.length}
          </span>
          <button
            onClick={async () => {
              await call("queue", { ids: refresh.map((a) => a.id) });
              go("Tâches");
            }}
          >
            Actualiser les analyses
          </button>
          <small>Les corrections manuelles sont conservées.</small>
        </div>
      )}
      <div className="split">
        <Player key={v.id} v={v} start={cut.start} end={cut.end} />
        <section className="card">
          {s ? (
            <>
              <div className="row spread">
                <small>Plan {index + 1}</small>
                <b>{current?.recommended ? "Recommandé" : "À vérifier"}</b>
              </div>
              <div className="score">
                {rank(s, settings)} <span>/ 100</span>
              </div>
              {[s.sharp, s.steady, s.exposure].map((n, j) => (
                <div key={j}>
                  <div className="spread row">
                    {["Netteté", "Stabilité", "Exposition"][j]}
                    <span>{n} / 100</span>
                  </div>
                  <progress value={n} max={100} />
                </div>
              ))}
              <p>
                {reasons(s)}
                <br />
                <small>{current?.decision}</small>
              </p>
              <div className="row wrap">
                <button
                  className="link"
                  onClick={() => {
                    open(
                      <Modal title="Corriger la note">
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const n = new FormData(e.currentTarget).get(
                              "score",
                            );
                            await call("segment", {
                              id: v.id,
                              index,
                              score: Number(n),
                            });
                            open(null);
                          }}
                        >
                          <label>
                            Note sur 100
                            <input
                              name="score"
                              autoFocus
                              defaultValue={rank(s, settings)}
                              type="number"
                              min="0"
                              max="100"
                              required
                            />
                          </label>
                          <button className="primary">Enregistrer</button>
                          <button
                            type="button"
                            onClick={async () => {
                              await call("segment", {
                                id: v.id,
                                index,
                                score: null,
                              });
                              open(null);
                            }}
                          >
                            Rétablir le calcul
                          </button>
                        </form>
                      </Modal>,
                    );
                  }}
                >
                  Corriger la note
                </button>
                <button onClick={() => open(<Export clips={[cut]} />)}>
                  Extraire
                </button>
              </div>
            </>
          ) : (
            <p>
              {job
                ? "Analyse en attente ou en cours."
                : "Lance une analyse pour afficher les mesures de ce fichier."}
            </p>
          )}
          <button className="primary" onClick={() => add([cut])}>
            <Plus />
            Ajouter au projet
          </button>
        </section>
      </div>
      <h2>
        {v.segments.length}{" "}
        {v.segments.length === 1 ? "séquence détectée" : "séquences détectées"}
      </h2>
      <div className="timeline">
        {v.segments.map((seg, j) => (
          <button
            key={j}
            className={index === j ? "on" : ""}
            onClick={() => pick(j)}
          >
            <Thumb v={v} />
            <span>
              {duration(seg.start)} – {duration(seg.end)}
            </span>
            <b>{rank(seg, settings)} / 100</b>
          </button>
        ))}
      </div>
      <div className="row wrap spread">
        <h2>Classement des plans</h2>
        <span className="spacer" />
        <select
          aria-label="Catégorie du classement"
          value={category}
          onChange={(e) => selectCategory(e.target.value)}
        >
          <option value="">Toutes les catégories</option>
          {uniq(videos.map((item) => item.category)).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button
          className={onlyBest ? "on" : ""}
          aria-pressed={onlyBest}
          onClick={() => filterBest(!onlyBest)}
        >
          Recommandés · {best.length} / {list.length}
        </button>
      </div>
      <p>
        Seuil de {settings.threshold}/100 · Meilleurs{" "}
        {settings.selectionPercent} % par catégorie · À note égale, les plans
        longs passent en premier.
      </p>
      {best.length > 0 && (
        <button
          className="link"
          onClick={() =>
            add(
              best.slice(0, 60).map(({ v, s }) => ({
                ...whole(v),
                start: s.start,
                end: s.end,
              })),
            )
          }
        >
          Ajouter les meilleurs plans à un projet (jusqu’à 60)
        </button>
      )}
      {onlyBest && !best.length && (
        <p>Aucun plan ne remplit les critères actuels.</p>
      )}
      {(onlyBest ? best : list)
        .slice(0, 60)
        .map(({ v: a, s, i, r, recommended }) => (
          <button
            className="line"
            key={a.id + i}
            onClick={() => {
              choose(a.id);
              pick(i);
              document.querySelector("main")?.scrollTo(0, 0);
            }}
          >
            {recommended && <Check aria-label="Recommandé" />}
            {a.name} · {duration(s.start)} – {duration(s.end)}
            <span className="spacer" />
            <b>{r} / 100</b>
          </button>
        ))}
    </>
  );
}

import type { Video } from "./shared";
