import { z } from "zod";
const str = z.string().max(32768),
  num = z.number().nonnegative(),
  score = num.max(100),
  bool = z.boolean();
export const segment = z.object({
  start: num,
  end: num,
  sharp: score,
  steady: score,
  exposure: score,
  still: bool,
  dark: bool,
  bright: bool,
  manual: score.optional(),
  note: str.optional(),
});
export const edits = z.object({
  category: str,
  tags: str,
  rating: num.max(5),
  favorite: bool,
  color: str,
  notes: str,
  collections: z.array(str),
});
export const video = edits.extend({
  id: z.uuid(),
  path: str,
  name: str,
  date: str,
  imported: str,
  size: num,
  mtime: num,
  duration: num.positive(),
  width: num,
  height: num,
  fps: num,
  codec: str,
  audio: bool,
  camera: str,
  gps: str,
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  signature: str,
  segments: z.array(segment),
  offline: bool,
  warning: str,
});
export const clip = z.object({
  video: z.uuid(),
  start: num,
  end: num,
  note: str,
});
export const project = z.object({
  id: z.uuid(),
  name: str.min(1),
  kind: str,
  clips: z.array(clip),
  updated: str,
});
export const config = z.object({
  dark: bool,
  list: bool,
  density: num.min(170).max(500),
  limit: num.int().min(1).max(3),
  auto: bool,
  cache: str,
  sharp: score,
  steady: score,
  exposure: score,
  threshold: score,
  stillPenalty: score,
  rule: str,
  updates: bool,
  gpu: bool,
});
export type Video = z.infer<typeof video>;
export type Segment = z.infer<typeof segment>;
export type Clip = z.infer<typeof clip>;
export type Project = z.infer<typeof project>;
export type Settings = z.infer<typeof config>;
export const defaults: Settings = {
  dark: true,
  list: false,
  density: 275,
  limit: 1,
  auto: true,
  cache: "",
  sharp: 40,
  steady: 35,
  exposure: 25,
  threshold: 75,
  stillPenalty: 15,
  rule: "{année}/{date}/{catégorie}/{appareil}/{nom}",
  updates: false,
  gpu: false,
};
export type Job = {
  id: string;
  kind: "import" | "analysis" | "proxy";
  value: string;
  name: string;
  state: "pending" | "active" | "error" | "paused" | "cancelled";
  error: string;
  progress: number;
};
export type Entry = {
  id: string;
  from: string;
  to: string;
  hash: string;
  time: string;
  undone: boolean;
};
export type State = {
  videos: Video[];
  projects: Project[];
  settings: Settings;
  jobs: Job[];
  collections: string[];
  history: Entry[];
  space: number;
  version: string;
  update: string;
  scanning: boolean;
  done: number;
};
export const extensions =
  "mp4 m4v mov mkv avi mts m2ts ts webm wmv mpg mpeg 3gp mxf vob flv ogv".split(
    " ",
  );
export function rank(s: Segment, w: Settings) {
  const v =
    (s.sharp * w.sharp + s.steady * w.steady + s.exposure * w.exposure) /
    Math.max(1, w.sharp + w.steady + w.exposure);
  return (
    s.manual ?? Math.max(0, Math.round(v) - (s.still ? w.stillPenalty : 0))
  );
}
export function reasons(s: Segment) {
  return (
    [
      s.dark
        ? "Trop sombre"
        : s.bright
          ? "Surexposition possible"
          : s.exposure < 65
            ? "Exposition irrégulière"
            : "",
      s.sharp < 48 ? "Flou possible" : "",
      s.steady < 60 ? "Vibrations possibles" : "",
      s.still ? "Plan fixe" : "",
      s.manual != null ? "Note corrigée" : "",
    ]
      .filter(Boolean)
      .join(" · ") || "Image nette, exposition et mouvement réguliers"
  );
}
export function twins(a: Video, b: Video) {
  if (
    a.id === b.id ||
    a.hash === b.hash ||
    !a.signature ||
    !b.signature ||
    Math.abs(a.duration - b.duration) > Math.max(0.7, a.duration * 0.035)
  )
    return false;
  let diff = 0;
  for (let i = 0; i < a.signature.length; i++)
    if (a.signature[i] !== b.signature[i] && ++diff > 9) return false;
  return true;
}
export const duration = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .slice(s >= 3600 ? 0 : 1)
    .join(":");
export const bytes = (b: number) =>
  b >= 1e12
    ? (b / 1e12).toLocaleString("fr", { maximumFractionDigits: 2 }) + " To"
    : b >= 1e9
      ? (b / 1e9).toLocaleString("fr", { maximumFractionDigits: 2 }) + " Go"
      : b >= 1e6
        ? (b / 1e6).toFixed(1) + " Mo"
        : Math.round(b / 1000) + " ko";
export const definition = (v: Video) =>
  Math.max(v.width, v.height) >= 3840
    ? "4K+"
    : Math.max(v.width, v.height) >= 1920
      ? "Full HD+"
      : "HD ou moins";
export function selectVideos(
  all: Video[],
  q: string,
  filters: Record<string, string>,
  order: string,
  asc: boolean,
) {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const words = norm(q).trim().split(/\s+/);
  return all
    .filter((v) => {
      const text = norm(
        [
          v.name,
          v.camera,
          v.tags,
          v.category,
          v.notes,
          v.codec,
          v.date,
          ...v.collections,
          v.path,
        ].join(" "),
      );
      return (
        words.every((x) => text.includes(x)) &&
        Object.entries(filters).every(([k, s]) => {
          if (!s) return true;
          switch (k) {
            case "collection":
              return v.collections.includes(s);
            case "resolution":
              return definition(v) === s;
            case "favorite":
              return v.favorite;
            case "status":
              return s === "offline"
                ? v.offline
                : s === "done"
                  ? !!v.segments.length
                  : !v.segments.length;
            case "from":
              return v.date.slice(0, 10) >= s;
            case "to":
              return v.date.slice(0, 10) <= s;
            case "min":
              return v.duration >= Number(s);
            case "max":
              return v.duration <= Number(s);
            case "rating":
              return v.rating >= Number(s);
            default:
              return String(v[k as keyof Video]) === s;
          }
        })
      );
    })
    .sort((a, b) => {
      const val = (v: Video) =>
        order === "resolution" ? v.width * v.height : v[order as keyof Video];
      const x = val(a),
        y = val(b);
      return (
        (asc ? 1 : -1) *
        (typeof x === "number"
          ? x - Number(y)
          : String(x).localeCompare(String(y), "fr", { numeric: true }))
      );
    });
}
