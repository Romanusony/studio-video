import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import {
  mkdir,
  stat,
  statfs,
  rename,
  mkdtemp,
  rm,
  copyFile,
  unlink,
} from "node:fs/promises";
import { constants } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { join, basename, dirname } from "node:path";
import { Analyzer, area, sampleRate, width, height } from "./analysis.ts";
import type { Video, Clip } from "./shared.ts";
export const tools = (name: string) =>
  join(
    typeof __dirname !== "undefined" && __dirname.includes("app.asar")
      ? (process as any).resourcesPath + "/media"
      : join(process.cwd(), "vendor"),
    name + ".exe",
  );
const formats =
  "mov,matroska,webm,avi,mpegts,mpeg,asf,flv,ogg,mxf,mp4,m4a,3gp,3g2,mj2";
const input = (path: string) => [
  "-protocol_whitelist",
  "file,pipe",
  "-format_whitelist",
  formats,
  "-threads",
  "2",
  "-i",
  path,
];
type Progress = (v: number) => void;
export function run(
  args: string[],
  signal?: AbortSignal,
  chunk?: (b: Buffer) => void,
  probe = false,
) {
  return new Promise<Buffer>((resolve, reject) => {
    const p = spawn(
      tools(probe ? "ffprobe" : "ffmpeg"),
      [
        "-hide_banner",
        "-v",
        "error",
        ...(probe ? [] : ["-nostdin", "-n", "-filter_threads", "2"]),
        ...args,
      ],
      { windowsHide: true, signal, stdio: ["ignore", "pipe", "pipe"] },
    );
    let error = "",
      size = 0;
    const buffers: Buffer[] = [];
    p.stderr.on("data", (d) => (error = (error + d).slice(-1000)));
    p.stdout.on("data", (b: Buffer) => {
      if (chunk) chunk(b);
      else if ((size += b.length) < 16e6) buffers.push(b);
      else p.kill();
    });
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0
        ? resolve(Buffer.concat(buffers))
        : reject(
            Error(
              /No space/i.test(error)
                ? "Espace disque insuffisant"
                : error.trim() || "Traitement vidéo interrompu",
            ),
          ),
    );
  });
}
export async function space(dir: string, need: number) {
  const s = await statfs(dir);
  if (s.bavail * s.bsize < need + 10e6)
    throw Error("Espace libre insuffisant dans " + dir);
}
export async function hashFile(
  path: string,
  signal?: AbortSignal,
  progress?: Progress,
) {
  const h = createHash("sha256");
  const file = createReadStream(path, { signal, highWaterMark: 1024 * 1024 });
  for await (const b of file) {
    h.update(b);
    progress?.(file.bytesRead);
  }
  return h.digest("hex");
}
export async function inspect(
  path: string,
  signal?: AbortSignal,
  progress?: Progress,
): Promise<Video> {
  const info = await stat(path);
  const data = JSON.parse(
    (
      await run(
        ["-show_format", "-show_streams", "-of", "json", ...input(path)],
        signal,
        undefined,
        true,
      )
    ).toString(),
  );
  const stream = data.streams.find(
    (s: any) => s.codec_type === "video" && !s.disposition?.attached_pic,
  );
  const duration = Number(data.format.duration || stream?.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0)
    throw Error("Durée ou flux vidéo illisible");
  const tags = { ...data.format.tags, ...stream.tags };
  const model =
    tags["com.apple.quicktime.model"] || tags.model || tags.camera_model || "";
  const maker = tags["com.apple.quicktime.make"] || tags.make || "";
  const name = basename(path),
    dji =
      /dji/i.test(maker + model + JSON.stringify(tags)) ||
      /^DJI[_-]/i.test(name);
  const camera =
    [maker, model].filter(Boolean).join(" ").trim() ||
    (dji
      ? "DJI (probable)"
      : /^G[XH]\d+/i.test(name)
        ? "GoPro (probable)"
        : "Inconnu");
  const date = new Date(
    tags.creation_time ||
      tags["com.apple.quicktime.creationdate"] ||
      info.mtime,
  );
  const [a, b] = String(
    stream.avg_frame_rate === "0/0"
      ? stream.r_frame_rate
      : stream.avg_frame_rate,
  )
    .split("/")
    .map(Number);
  const hash = await hashFile(path, signal, (n) =>
    progress?.((0.7 * n) / info.size),
  );
  return {
    id: randomUUID(),
    path,
    name,
    date: (Number.isFinite(+date) ? date : info.mtime).toISOString(),
    imported: new Date().toISOString(),
    size: info.size,
    mtime: info.mtimeMs,
    duration,
    width: stream.width,
    height: stream.height,
    fps: b ? Math.round((a / b) * 100) / 100 : 0,
    codec: stream.codec_name || "?",
    audio: data.streams.some((s: any) => s.codec_type === "audio"),
    camera,
    gps: String(
      tags["com.apple.quicktime.location.ISO6709"] ||
        tags.location ||
        tags["location-eng"] ||
        "",
    ),
    hash,
    signature: "",
    category: /bmx/i.test(path)
      ? "BMX"
      : /voyage|vacances/i.test(path)
        ? "Voyage"
        : dji
          ? "Drone"
          : "Autre",
    tags: "",
    rating: 0,
    favorite: false,
    color: "",
    notes: "",
    collections: [],
    segments: [],
    offline: false,
    warning: "",
  };
}
export const cachePath = (cache: string, v: Video, kind: string) =>
  join(
    cache,
    v.hash +
      (
        { thumb: ".jpg", preview: ".preview.mp4", proxy: ".webm" } as Record<
          string,
          string
        >
      )[kind],
  );
export async function assets(v: Video, cache: string, signal?: AbortSignal) {
  await mkdir(cache, { recursive: true });
  await space(cache, 3e6);
  const ss = ["-ss", String(Math.min(v.duration * 0.15, 8)), ...input(v.path)];
  for (const kind of ["thumb", "preview"]) {
    const output = cachePath(cache, v, kind);
    if ((await stat(output).catch(() => null))?.size) continue;
    const tmp = join(
      cache,
      randomUUID() + "." + (kind === "thumb" ? "jpg" : "mp4"),
    );
    try {
      await run(
        [
          ...ss,
          "-an",
          "-sn",
          "-threads",
          "2",
          ...(kind === "thumb"
            ? ["-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "3"]
            : [
                "-t",
                "5",
                "-vf",
                "scale=384:-2,fps=12",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "26",
                "-pix_fmt",
                "yuv420p",
              ]),
          tmp,
        ],
        signal,
      );
      await rename(tmp, output);
    } finally {
      await unlink(tmp).catch(() => {});
    }
  }
  const raw = await run(
    [
      "-i",
      cachePath(cache, v, "thumb"),
      "-vf",
      "scale=9:8,format=gray",
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
      "-",
    ],
    signal,
  );
  let bits = "";
  for (let i = 0; i < 72; i++)
    if (i % 9 !== 8) bits += raw[i] > raw[i + 1] ? "1" : "0";
  return bits;
}
export async function analyze(
  v: Video,
  signal?: AbortSignal,
  progress?: Progress,
  gpu = false,
) {
  // Certaines pistes de sous-titres DJI finissent après la dernière image.
  // Conserver la durée du conteneur dans le catalogue et les projets existants.
  const { streams } = JSON.parse(
    (
      await run(
        [
          "-select_streams",
          "V:0",
          "-show_entries",
          "stream=start_time,duration",
          "-of",
          "json",
          ...input(v.path),
        ],
        signal,
        undefined,
        true,
      )
    ).toString(),
  );
  const length = Number(streams[0]?.duration);
  const end =
    length > 0 && Number(streams[0]?.start_time) === 0
      ? Math.min(length, v.duration)
      : v.duration;
  async function pass(hw: boolean) {
    const detector = new Analyzer();
    let rest = Buffer.alloc(0);
    await run(
      [
        ...(hw ? ["-hwaccel", "auto"] : []),
        // Analyser les pixels encodés sans étirer les prises en rotation à 90°.
        "-noautorotate",
        ...input(v.path),
        "-an",
        "-sn",
        "-vf",
        `fps=${sampleRate}:round=up,scale=${width}:${height}:flags=area,format=gray`,
        "-f",
        "rawvideo",
        "-",
      ],
      signal,
      (b) => {
        const buf = Buffer.concat([rest, b]);
        let i = 0;
        for (; i + area <= buf.length; i += area)
          detector.feed(buf.subarray(i, i + area));
        rest = buf.subarray(i);
        progress?.(Math.min(0.99, detector.count / (sampleRate * end)));
      },
    );
    return detector.finish(end);
  }
  try {
    return await pass(gpu);
  } catch (e) {
    if (!gpu || signal?.aborted) throw e;
    return pass(false);
  }
}
export async function proxy(
  v: Video,
  cache: string,
  signal: AbortSignal,
  progress: Progress,
) {
  await mkdir(cache, { recursive: true });
  await space(cache, v.duration * 200000);
  const tmp = join(cache, randomUUID() + ".webm");
  try {
    await run(
      [
        ...input(v.path),
        "-vf",
        "scale=960:-2,fps=30",
        "-c:v",
        "libvpx",
        "-deadline",
        "realtime",
        "-threads",
        "2",
        "-b:v",
        "1500k",
        "-c:a",
        "libopus",
        "-progress",
        "pipe:1",
        tmp,
      ],
      signal,
      (b) => {
        const t = /out_time_us=(\d+)/.exec(b.toString());
        if (t) progress(Number(t[1]) / 1e6 / v.duration);
      },
    );
    await rename(tmp, cachePath(cache, v, "proxy"));
  } finally {
    await unlink(tmp).catch(() => {});
  }
}
export type Cut = Clip & { source: Video };
export async function exportMovie(
  cuts: Cut[],
  dest: string,
  mode: string,
  signal?: AbortSignal,
  progress?: Progress,
) {
  if (!cuts.length) throw Error("Projet vide");
  for (const c of cuts)
    if (c.start < 0 || c.end > c.source.duration + 0.001 || !(c.end > c.start))
      throw Error("Points de coupe invalides");
  const dir = dirname(dest);
  await space(
    dir,
    cuts.reduce(
      (total, c) =>
        total + (c.source.size * (c.end - c.start)) / c.source.duration,
      0,
    ) * 2,
  );
  const tmp = await mkdtemp(join(dir, ".versant-"));
  const final = join(tmp, "film.mp4");
  try {
    if (mode === "copy") {
      const c = cuts[0];
      if (cuts.length !== 1)
        throw Error("La copie sans réencodage exige un seul extrait.");
      await run(
        [
          "-ss",
          String(c.start),
          ...input(c.source.path),
          "-t",
          String(c.end - c.start),
          "-map",
          "0:v:0",
          "-map",
          "0:a:0?",
          "-c",
          "copy",
          "-avoid_negative_ts",
          "make_zero",
          final,
        ],
        signal,
      );
    } else {
      const h = mode === "4K" ? 2160 : mode === "720p" ? 720 : 1080,
        w = (h * 16) / 9;
      const parts: string[] = [];
      for (const [i, c] of cuts.entries()) {
        const path = join(tmp, i + ".mp4");
        const filter =
          "scale=" +
          w +
          ":" +
          h +
          ":force_original_aspect_ratio=decrease:force_divisible_by=2,pad=" +
          w +
          ":" +
          h +
          ":(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p";
        await run(
          [
            "-ss",
            String(c.start),
            ...input(c.source.path),
            ...(c.source.audio
              ? []
              : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
            "-map",
            "0:v:0",
            "-map",
            c.source.audio ? "0:a:0" : "1:a:0",
            "-t",
            String(c.end - c.start),
            "-vf",
            filter,
            "-c:v",
            "libx264",
            "-crf",
            "18",
            "-preset",
            "veryfast",
            "-threads",
            "4",
            "-af",
            "aresample=48000:async=1:first_pts=0,apad",
            "-ac",
            "2",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            path,
          ],
          signal,
        );
        parts.push(path);
        progress?.((i + 1) / (cuts.length + 1));
      }
      if (parts.length === 1) await rename(parts[0], final);
      else {
        const { writeFile } = await import("node:fs/promises");
        const list = join(tmp, "plans.txt");
        await writeFile(
          list,
          parts.map((_, i) => "file " + i + ".mp4").join("\n"),
        );
        await run(
          [
            "-f",
            "concat",
            "-safe",
            "1",
            "-i",
            list,
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            final,
          ],
          signal,
        );
      }
    }
    await copyFile(final, dest, constants.COPYFILE_EXCL);
    progress?.(1);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
