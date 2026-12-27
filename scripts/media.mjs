import fs from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const release = "9.1",
  hash = "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd";
const name = "ffmpeg-" + release + "-essentials_build";
const zip = resolve("vendor", name + ".zip");
fs.mkdirSync("vendor", { recursive: true });
const digest = (path) =>
  createHash("sha256").update(fs.readFileSync(path)).digest("hex");
if (!fs.existsSync(zip) || digest(zip) !== hash) {
  execFileSync(
    "curl.exe",
    [
      "--fail",
      "--location",
      "--retry",
      "3",
      "--silent",
      "--show-error",
      "https://github.com/GyanD/codexffmpeg/releases/download/" +
        release +
        "/" +
        name +
        ".zip",
      "-o",
      zip,
    ],
    { stdio: "inherit" },
  );
  if (digest(zip) !== hash) throw Error("Empreinte de FFmpeg incorrecte");
}
execFileSync("tar.exe", ["-xf", zip, "-C", "vendor"]);
for (const prog of ["ffmpeg", "ffprobe"])
  fs.copyFileSync(
    "vendor/" + name + "/bin/" + prog + ".exe",
    "vendor/" + prog + ".exe",
  );
fs.copyFileSync("vendor/" + name + "/LICENSE", "vendor/FFmpeg-LICENSE.txt");
fs.writeFileSync(
  "vendor/FFmpeg.txt",
  "FFmpeg et FFprobe " +
    release +
    " (GPL v3) — exécutables séparés de Gyan Doshi. https://www.gyan.dev/ffmpeg/builds/\nSources et instructions : https://github.com/GyanD/codexffmpeg et https://ffmpeg.org/releases/ffmpeg-" +
    release +
    ".tar.xz\n" +
    execFileSync("vendor/ffmpeg.exe", ["-version"], { encoding: "utf8" }),
);
