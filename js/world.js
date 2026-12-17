// Welt: aktuelles Level (organisch, level.js), Abfragen für Logik und Darstellung. Positionen in Kartenpunkten.
import { S } from "./state.js";
import { CHAPTERS } from "./config.js";
import { levelBauen, hoeheBei, bauPruefen, punktBei, WEG_BREITE } from "./level.js";

export function currentChapter() {
  return CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, S.chapter - 1))];
}

const cache = new Map();
/** Level des Kapitels bauen (zwischengespeichert, deterministisch). */
export function makeLevel(chapterId = S.chapter) {
  const ch = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, chapterId - 1))];
  S.chapter = ch.id;
  let L = cache.get(ch.id);
  if (!L) { L = levelBauen(ch.id); cache.set(ch.id, L); }
  S.level = L;
  S.portalIndex = 0;
  S.version3d++;
  return L;
}

export const reactorPos = () => S.level.reaktor;
export const hoehe = (x, y) => (S.level ? hoeheBei(S.level, x, y) : 0);
export const pathDist = (x, y) => (S.level ? S.level.raster.naechster(x, y).d : Infinity);
export const onPath = (x, y) => pathDist(x, y) < WEG_BREITE * .5;
export const kannBauen = (x, y) => (S.level ? bauPruefen(S.level, x, y, S.towers) : { ok: false, grund: "kein Level" });
export const routenPunkt = (r, s) => punktBei(S.level.routen[r].pl, S.level.routen[r].L, s);

export function towerAt(x, y) {
  let best = null, bd = 40;
  for (const t of S.towers) { const d = Math.hypot(x - t.x, y - t.y); if (d < bd) { bd = d; best = t; } }
  return best;
}

// Fehler 2.8.0: durchgebrochene Gegner (alive=false, hp>0) blieben für immer in der Liste und wurden weiter gezeichnet
export function cleanupWorld() {
  S.enemies = S.enemies.filter(e => e.alive || e.dying > 0);
  S.shots = S.shots.filter(p => p.alive);
  S.shells = S.shells.filter(p => p.alive);
  S.beams = S.beams.filter(b => b.life > 0);
  S.particles = S.particles.filter(p => p.life > 0);
  S.floaters = S.floaters.filter(f => f.life > 0);
  S.decals = S.decals.filter(d => d.life > 0);
  S.rings = S.rings.filter(d => d.life > 0);
  S.spikes = S.spikes.filter(d => d.life > 0);
  S.fx = S.fx.filter(d => d.life > 0);
}
