import { createWriteStream } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { hashFile } from "./media.ts";
const repo = "Romanusony/studio-video";
export function newer(v: string, installed: string) {
  if (!/^\d+\.\d+\.\d+$/.test(v)) return false;
  const a = v.split(".").map(Number),
    b = installed.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
export async function latest(installed: string) {
  const res = await fetch(
    "https://api.github.com/repos/" + repo + "/releases/latest",
    {
      headers: { "User-Agent": "Versant-Windows" },
      signal: AbortSignal.timeout(12000),
    },
  );
  if (res.status === 404) return;
  if (!res.ok) throw Error("GitHub indisponible (" + res.status + ")");
  const data: any = await res.json(),
    version = String(data.tag_name).replace(/^v/, "");
  if (!newer(version, installed) || data.prerelease || data.draft) return;
  const name = "Versant-" + version + "-x64.exe";
  const asset = data.assets.find((a: any) => a.name === name);
  const url =
    "https://github.com/" +
    repo +
    "/releases/download/" +
    data.tag_name +
    "/" +
    name;
  if (
    !asset ||
    asset.browser_download_url !== url ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
  )
    throw Error("Installateur ou empreinte GitHub manquant");
  return { name, url, version, hash: asset.digest.slice(7) };
}
export async function download(
  dir: string,
  release: NonNullable<Awaited<ReturnType<typeof latest>>>,
) {
  const path = join(await mkdtemp(join(dir, "Versant-")), release.name);
  const response = await fetch(release.url, {
    signal: AbortSignal.timeout(600000),
  });
  if (!response.ok || !response.body) throw Error("Échec du téléchargement");
  await pipeline(
    Readable.fromWeb(response.body as any),
    createWriteStream(path, { flags: "wx" }),
  );
  if ((await hashFile(path)) !== release.hash)
    throw Error("Mise à jour refusée : empreinte incorrecte");
  return path;
}
