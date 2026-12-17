// InfernoHarvest TD -- Wetter je Level (Owner 30.11.2026: „auch Wetter etc dazu“). Wechselt mit jeder Welle aus den Wetterarten des Themas.
// Darstellung: Regen als Schlieren (Linien), Asche, Glut, Staub, Sporen, Blätter, Pollen, Kristallglitzer als Punkte in einem Kasten um den Kamerafokus;
// Nebel verdichtet den Dunst, Gewitter blitzt und grollt. Spielwirkung (WETTER.mod): Regen schwächt Feuer, stärkt Blitz; Nebel/Staub/Rauch kürzen die Reichweite.
import * as G from "./engine/graph.js";
import { Material, Puffergeometrie } from "./engine/renderer.js";
import { S } from "./state.js";

export const WETTERARTEN = {
  klar: { name: "CLEAR", text: "", n: 0 },
  regen: { name: "RAIN", text: "Fire -30% · Arc +20%", n: 1300, linie: true, farbe: [.55, .62, .72, .55], fall: 26, wind: 3, groesse: 0 },
  gewitter: { name: "THUNDERSTORM", text: "Fire -40% · Arc +30% · range -7%", n: 1800, linie: true, farbe: [.6, .66, .78, .6], fall: 32, wind: 7, blitz: true },
  nebel: { name: "FOG", text: "range -12%", n: 120, farbe: [.8, .85, .9, .045], fall: .05, wind: .4, groesse: 110, dunst: 1.6 },
  asche: { name: "ASHFALL", text: "range -5%", n: 900, farbe: [.45, .43, .42, .7], fall: 1.4, wind: 1.2, groesse: 5 },
  glut: { name: "EMBER STORM", text: "Fire +20%", n: 700, farbe: [2.2, .9, .25, 1], fall: -2.2, wind: 1.5, groesse: 5, additiv: true },
  staub: { name: "DUST STORM", text: "range -10% · flyers slower", n: 1500, farbe: [.62, .52, .38, .45], fall: .3, wind: 11, groesse: 6, dunst: 1.4 },
  sporen: { name: "SPORE DRIFT", text: "Spore +20%", n: 600, farbe: [.2, 1.6, 1.3, 1], fall: -.3, wind: .6, groesse: 6, additiv: true },
  blaetter: { name: "FALLING LEAVES", text: "", n: 380, farbe: [.65, .25, .1, .95], fall: 1.1, wind: 1.8, groesse: 9 },
  pollen: { name: "POLLEN", text: "Root +15%", n: 700, farbe: [1.4, 1.25, .4, .9], fall: -.15, wind: .8, groesse: 4, additiv: true },
  kristall: { name: "CRYSTAL SHIMMER", text: "Pulse +20%", n: 600, farbe: [1.2, 1.4, 2, 1], fall: .25, wind: .3, groesse: 4, additiv: true, funkeln: true },
  rauch: { name: "SMOKE", text: "range -7%", n: 140, farbe: [.12, .11, .1, .07], fall: -.4, wind: 1, groesse: 100, dunst: 1.35 }
};
/** Wetterfolge je Thema (Index = Welle im Kapitel, zyklisch). */
export const WETTER_THEMA = {
  chlorophyll: ["klar", "klar", "regen", "klar", "nebel", "regen", "gewitter"], ember: ["asche", "klar", "glut", "asche", "klar", "glut"],
  glass: ["nebel", "regen", "nebel", "klar", "regen", "gewitter"], bone: ["klar", "staub", "klar", "klar", "staub"], neon: ["sporen", "klar", "regen", "sporen", "nebel"],
  char: ["rauch", "asche", "klar", "rauch", "glut"], iron: ["regen", "klar", "gewitter", "regen", "nebel"], umbra: ["blaetter", "nebel", "blaetter", "regen", "klar"],
  molten: ["glut", "asche", "klar", "glut", "rauch"], singularity: ["kristall", "klar", "kristall", "nebel"], apex: ["pollen", "klar", "regen", "pollen", "gewitter"]
};

/** Spielwirkung: Faktor für Schaden ("dmg") oder Reichweite ("range") eines Turmtyps. */
export function wetterMod(key, was) {
  const w = S.wetter || "klar";
  if (was === "range") return { gewitter: .93, nebel: .88, asche: .95, staub: .9, rauch: .93 }[w] || 1;
  const t = { regen: { FLAME: .7, ARC: 1.2 }, gewitter: { FLAME: .6, ARC: 1.3 }, glut: { FLAME: 1.2 }, sporen: { SPORE: 1.2 }, pollen: { ROOT: 1.15 }, kristall: { PULSE: 1.2 } }[w];
  return (t && t[key]) || 1;
}

export function wetterWaehlen(ch, welleImKapitel) {
  const folge = WETTER_THEMA[ch.theme] || ["klar"];
  S.wetter = welleImKapitel <= 0 ? "klar" : folge[(welleImKapitel - 1) % folge.length];   // erste Welle eines Kapitels immer klar
  return S.wetter;
}

let punkte = null, linien = null, pGeo = null, lGeo = null, feld = null, aktiv = null, blitzT = 0;

export function wetterStart(szene) {
  pGeo = new Puffergeometrie({ punkte: [0, -99, 0] });
  punkte = new G.Punkte(pGeo, new Material("punkte", { farbe: [1, 1, 1, 1], weich: true, transparent: true, tiefe_schreiben: false, groesse: 5 }), "wetter-punkte");
  punkte.aussortieren = false; punkte.reihenfolge = 28;
  lGeo = new Puffergeometrie({ punkte: [0, -99, 0, 0, -99, 0] });
  linien = new G.Linien(lGeo, new Material("linien", { farbe: [1, 1, 1, .5], transparent: true, tiefe_schreiben: false }), "wetter-regen", "strecken");
  linien.aussortieren = false; linien.reihenfolge = 28;
  szene.anhaengen(punkte, linien);
}

/** Je Bild: Teilchen im Kasten um den Fokus bewegen; Blitze. Rückgabe: Dunstfaktor und Blitzhelligkeit für die Szene. */
export function wetterAbgleich(dt, fokus, radius, bodenH) {
  if (!punkte) return { dunst: 1, blitz: 0 };
  const art = WETTERARTEN[S.wetter || "klar"] || WETTERARTEN.klar;
  if (aktiv !== art) {
    aktiv = art; feld = null;
    punkte.sichtbar = art.n > 0 && !art.linie; linien.sichtbar = art.n > 0 && !!art.linie;
    if (art.n) {
      const m = art.linie ? linien.material : punkte.material;
      m.farbe = art.farbe; m.additiv = !!art.additiv;
      if (!art.linie) m.groesse = art.groesse;
    }
  }
  if (!art.n) return { dunst: 1, blitz: 0 };
  const R = radius, H = 22, n = art.n;
  if (!feld || feld.length !== n * 3) {
    feld = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { feld[i * 3] = fokus[0] + (Math.random() * 2 - 1) * R; feld[i * 3 + 1] = bodenH + Math.random() * H; feld[i * 3 + 2] = fokus[2] + (Math.random() * 2 - 1) * R; }
  }
  const t = performance.now() / 1000;
  for (let i = 0; i < n; i++) {
    let x = feld[i * 3], y = feld[i * 3 + 1], z = feld[i * 3 + 2];
    const flatter = art.fall < 3 ? Math.sin(t * 1.3 + i) * .6 : 0;
    x += (art.wind + flatter) * dt; z += (art.wind * .35 + Math.cos(t * 1.1 + i * 1.7) * (art.fall < 3 ? .5 : 0)) * dt; y -= art.fall * dt;
    if (y < bodenH - .5 || y > bodenH + H + 2 || Math.abs(x - fokus[0]) > R || Math.abs(z - fokus[2]) > R) {
      x = fokus[0] + (Math.random() * 2 - 1) * R; z = fokus[2] + (Math.random() * 2 - 1) * R;
      y = art.fall > 0 ? bodenH + H * (.6 + Math.random() * .4) : bodenH + Math.random() * 2;
    }
    feld[i * 3] = x; feld[i * 3 + 1] = y; feld[i * 3 + 2] = z;
  }
  if (art.linie) {
    const p = new Float32Array(n * 6), len = .045;
    for (let i = 0; i < n; i++) { const x = feld[i * 3], y = feld[i * 3 + 1], z = feld[i * 3 + 2]; p.set([x, y, z, x - art.wind * len, y + art.fall * len, z - art.wind * .35 * len], i * 6); }
    lGeo.daten = { punkte: p }; lGeo.geaendert();
  } else {
    pGeo.daten = { punkte: art.funkeln ? feld.map((v, i) => (i % 3 === 1 && Math.sin(t * 9 + i) > .7 ? -999 : v)) : feld.slice() }; pGeo.geaendert();
  }
  let blitz = 0;
  if (art.blitz) { blitzT -= dt; if (blitzT <= 0) { blitzT = 4 + Math.random() * 7; blitz = 1; } }
  return { dunst: art.dunst || 1, blitz };
}
