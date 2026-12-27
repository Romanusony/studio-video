import { Resvg } from "@resvg/resvg-js";
import ico from "png-to-ico";
import { readFileSync as read, writeFileSync as save } from "node:fs";
const logo = read("assets/versant.svg", "utf8");
const icon = logo
  .replace(
    'viewBox="0 0 100 100">',
    'viewBox="0 0 100 100"><rect width="100" height="100" rx="22.5" fill="#102c36"/><g transform="translate(13.5 13.5) scale(.73)">',
  )
  .replace("</svg>", "</g></svg>");
const png = (xml, n) =>
  new Resvg(xml, { fitTo: { mode: "width", value: n } }).render().asPng();
save("assets/versant.png", png(logo, 1024));
save("assets/icone.png", png(icon, 512));
save(
  "assets/Versant.ico",
  await ico([16, 24, 32, 48, 64, 128, 256].map((n) => png(icon, n))),
);
