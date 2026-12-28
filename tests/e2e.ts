import { _electron as electron } from "playwright-core";
import { mkdtemp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { run } from "../src/media.ts";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(tmpdir(), "versant-e2e-"));
await mkdir(".tmp", { recursive: true });
const file = join(dir, "DJI_0042.mp4");
await run([
  "-f",
  "lavfi",
  "-i",
  "testsrc2=s=640x360:r=25:d=4",
  "-c:v",
  "libx264",
  file,
]);
const app = await electron.launch({
  executablePath:
    process.env.VERSANT_EXE ||
    resolve("node_modules/electron/dist/electron.exe"),
  args: [
    ...(process.env.VERSANT_EXE ? [] : ["."]),
    "--user-data-dir=" + dir,
    "--disable-background-networking",
  ],
  timeout: 30000,
});
const page = await app.firstWindow();
const errors: string[] = [];
page.on("pageerror", (err) => {
  errors.push(err.message);
  console.log(err.message);
});
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 200));
});
page.setDefaultTimeout(12000);
const click = (s: string) =>
  page.getByRole("button", { name: s, exact: true }).first().click();
const snap = (s: string) => page.screenshot({ path: ".tmp/" + s + ".png" });
try {
  await page.context().setOffline(true);
  await page.getByText("Ta vidéothèque locale").waitFor();
  await snap("accueil");
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, file);
  await click("Importer");
  await click("Choisir des vidéos");
  await page.waitForFunction(
    async () => {
      const s = await window.studio.call("state");
      return s.videos.length === 1 && s.videos[0].segments.length > 0;
    },
    undefined,
    { timeout: 35000 },
  );
  await click("Bibliothèque");
  await page.getByText("DJI_0042.mp4").first().waitFor();
  await page.getByPlaceholder("Rechercher une vidéo").fill("absent");
  await page.getByText("Aucune vidéo à afficher").waitFor();
  await page.getByPlaceholder("Rechercher une vidéo").fill("DJI");
  await click("Favori");
  await page.getByText("DJI_0042.mp4", { exact: true }).first().click();
  await click("Lecture");
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v && v.currentTime > 0.2;
  });
  await click("Pause");
  await snap("lecteur");
  await click("Analyse");
  await page.locator(".score").waitFor();
  await snap("analyse");
  await click("Corriger la note");
  await page.locator("input[name=score]").fill("83");
  await click("Enregistrer");
  await page.waitForFunction(() =>
    document.querySelector(".score")?.textContent?.includes("83"),
  );
  await click("Critères de tri");
  assert.equal(
    await page.locator("input[name=selectionPercent]").inputValue(),
    "30",
  );
  await page.locator("input[name=threshold]").fill("99");
  await page.locator("input[name=selectionPercent]").fill("100");
  await click("Appliquer");
  await page.getByText("À vérifier", { exact: true }).waitFor();
  await click("Critères de tri");
  await click("Valeurs par défaut");
  await page.getByText("Recommandé", { exact: true }).waitFor();
  await page.getByRole("button", { name: /^Recommandés ·/ }).click();
  assert.ok(await page.locator("main button.line").count());
  await click("Ajouter au projet");
  await page.getByPlaceholder("Au-dessus des Alpes").fill("Essai drone");
  await click("Créer le projet");
  await page.locator("input[name=start]").fill("0.4");
  await click("Enregistrer le plan");
  await page.waitForFunction(
    async () =>
      (await window.studio.call("state")).projects[0]?.clips[0]?.start === 0.4,
  );
  await snap("montage");
  await click("Renommer");
  await page.locator("input[name=name]").fill("Projet renommé");
  await click("Enregistrer");
  await page.waitForFunction(
    async () =>
      (await window.studio.call("state")).projects[0]?.name ===
      "Projet renommé",
  );
  await app.evaluate(
    ({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
    },
    join(dir, "film.mp4"),
  );
  await click("Exporter le montage");
  await page
    .getByRole("dialog")
    .locator("select")
    .selectOption({ label: "720p" });
  await click("Enregistrer la vidéo");
  await page.getByText(/Export terminé/).waitFor({ timeout: 40000 });
  const other = join(dir, "film.mp4");
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, other);
  await click("Importer");
  await click("Choisir des vidéos");
  await page.waitForFunction(
    async () => (await window.studio.call("state")).videos.length === 2,
  );
  await click("Projets");
  await page
    .getByLabel("Ajouter une vidéo")
    .selectOption({ label: "film.mp4" });
  await click("Ajouter la vidéo");
  const shots = page.locator(".timeline button");
  await shots.nth(1).waitFor();
  await shots.nth(0).dragTo(shots.nth(1));
  await page.waitForFunction(
    async () =>
      (await window.studio.call("state")).projects[0]?.clips[1]?.start === 0.4,
  );
  await click("Prévisualiser");
  await page.getByRole("button", { name: "Arrêter", exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Prévisualiser", exact: true })
    .waitFor({ timeout: 25000 });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(960, 720),
  );
  await click("Bibliothèque");
  await click("Liste");
  await click("Filtres");
  assert.equal(
    await page
      .locator(".filters")
      .evaluate((el) => getComputedStyle(el).display),
    "grid",
  );
  await snap("compact");
  assert.ok(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1320, 880),
  );
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, dir);
  await click("Rangement");
  await click("Choisir la destination et prévisualiser");
  await page.getByRole("button", { name: /Confirmer les 2 cop/ }).click();
  await page.getByText("Annuler la copie").first().waitFor();
  const copy = await page.evaluate(
    async () => (await window.studio.call("state")).history[0],
  );
  assert.ok(copy.to.startsWith(dir));
  assert.notEqual(copy.to, file);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
  });
  await click("Annuler la copie");
  await page.getByText("Annulée", { exact: true }).waitFor();

  const { hashFile } = await import("../src/media.ts");
  assert.equal(await hashFile(copy.from), copy.hash);
  await click("Tableau de bord");
  await click("Changer de thème");
  await page.locator(".app.light").waitFor();
  await snap("clair");
  await click("Paramètres");
  await click("Licences et composants");
  await page
    .getByText(/FFmpeg et FFprobe/)
    .first()
    .waitFor();
  await click("Fermer");
  assert.deepEqual(errors, []);
  console.log(
    "OK · démarrage, hors ligne, import, classement, lecture, projet, thèmes",
  );
} finally {
  await snap("dernier").catch(() => {});
  await app.close();
}
