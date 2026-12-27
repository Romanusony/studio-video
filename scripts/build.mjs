import { build } from "esbuild-wasm";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
mkdirSync("dist", { recursive: true });
for (const part of ["main", "preload"])
  await build({
    entryPoints: ["src/" + part + ".ts"],
    platform: "node",
    bundle: true,
    target: "node22",
    external: ["electron"],
    outfile: "dist/" + part + ".cjs",
  });
await build({
  entryPoints: ["src/ui.tsx"],
  bundle: true,
  minify: true,
  loader: { ".woff2": "file" },
  outfile: "dist/ui.js",
});
for (const f of ["versant.svg", "icone.png", "crete.jpg"])
  copyFileSync("assets/" + f, "dist/" + f);
copyFileSync("src/index.html", "dist/index.html");
const licenses = [
  "electron",
  "react",
  "react-dom",
  "scheduler",
  "zod",
  "lucide-react",
  "@fontsource/manrope",
].map((p) => {
  const dir = "node_modules/" + p + "/";
  const path = readdirSync(dir).find((x) => /^LICENSE(\..*)?$/i.test(x));
  if (!path) throw Error("Licence introuvable : " + p);
  return p + "\n" + readFileSync(dir + path, "utf8");
});
writeFileSync("dist/NOTICE.txt", licenses.join("\n\n"));
