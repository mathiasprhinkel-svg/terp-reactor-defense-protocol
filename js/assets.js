// Lädt die Kai-Image-Sprites (assets/sprites/*.png, Liste in assets/sprites/liste.json) als Bilder und Texturen der Engine.
import { bildTextur } from "./scene3d.js";

export async function spritesLaden(melde = () => {}) {
  let liste = [];
  try { liste = await (await fetch("assets/sprites/liste.json", { cache: "no-cache" })).json(); } catch { liste = []; }
  // Owner-Blätter (Effekte, Turmsymbole), geschnitten mit werkzeug/owner_blaetter.py
  try { liste = liste.concat(await (await fetch("assets/sprites/owner.json", { cache: "no-cache" })).json()); } catch { /* ohne Owner-Blätter */ }
  try { liste = liste.concat(await (await fetch("assets/sprites/boden.json", { cache: "no-cache" })).json()); } catch { /* ohne Bodenbeläge */ }
  // 11 Endgegner in Draufsicht (Haut der 3D-Modelle), ersetzen gleichnamige ältere Bilder
  // 21 neue Gegner (Natur, Flieger, Cyberbugs), 30.11.2026
  try { liste = [...new Set(liste.concat(await (await fetch("assets/sprites/gegner2.json", { cache: "no-cache" })).json()))]; } catch { /* ohne neue Gegner */ }
  try { liste = [...new Set(liste.concat(await (await fetch("assets/sprites/bosse.json", { cache: "no-cache" })).json()))]; } catch { /* ohne neue Endgegner */ }
  let fertig = 0;
  await Promise.all(liste.map((name) => new Promise((ok) => {
    const im = new Image();
    im.onload = () => { bildTextur(name, im); fertig++; melde(fertig / liste.length); ok(); };
    im.onerror = () => { fertig++; melde(fertig / liste.length); ok(); };
    im.src = `assets/sprites/${name}.png`;
  })));
  return liste.length;
}
