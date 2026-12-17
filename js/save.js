// Fortschritt im Browser (localStorage): Forschung, XP, bestes Kapitel, Einstellungen. Kein Netz.
import { S } from "./state.js";

const SCHLUESSEL = "infernoharvest-td-v3";

export function speichern() {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify({ xp: S.xp, shop: S.shopLevels, bestChapter: S.bestChapter, bestWave: S.bestWave,
      musicEnabled: S.musicEnabled, sfxEnabled: S.sfxEnabled, musicVol: S.musicVol, sfxVol: S.sfxVol, autoWave: S.autoWave }));
  } catch { /* privater Modus: ohne Speicher weiter */ }
}

export function laden() {
  try {
    const d = JSON.parse(localStorage.getItem(SCHLUESSEL) || "null");
    // Testzugang (30.11.2026): ?alle=1 schaltet alle 11 Level im Menü frei
    if (new URLSearchParams(location.search).get("alle") === "1") S.bestChapter = 11;
    if (!d) return;
    S.xp = d.xp | 0;
    Object.assign(S.shopLevels, d.shop || {});
    S.bestChapter = Math.max(S.bestChapter || 1, d.bestChapter | 0);
    S.bestWave = d.bestWave | 0;
    for (const k of ["musicEnabled", "sfxEnabled", "autoWave"]) if (typeof d[k] === "boolean") S[k] = d[k];
    for (const k of ["musicVol", "sfxVol"]) if (typeof d[k] === "number") S[k] = Math.max(0, Math.min(1, d[k]));
  } catch { /* beschädigter Eintrag: Standardwerte */ }
}
