// InfernoHarvest TD -- Instanz-Schar für lebende 3D-Gegner (30.11.2026, Leistung): je Gegnertyp ein InstanzNetz je Körperteil (Haut, Chitin,
// Leuchtteile, Gehäuse, jedes Bein, jeder Flügel, jeder Rotor) statt eigener Knoten je Gegner -> Zeichenaufrufe je Typ statt je Gegner.
// Zustände als Instanzfarbe (Treffer hell, Brand orange, Gift violett, Kälte blau, Tarnung dunkel). Sterbende Gegner wechseln auf eigene Knoten
// (insekten3d.js), damit Todesanimation und Zerfetzen wie bisher laufen. Abschaltbar mit ?instanz=0.
import * as R from "./engine/raum.js";
import * as G from "./engine/graph.js";
import { Material } from "./engine/renderer.js";
import { insektTyp, insektPoseLebend } from "./insekten3d.js";
import { teilAbwerfen } from "./truemmer3d.js";

export const SCHAR_AN = typeof location === "undefined" || new URLSearchParams(location.search).get("instanz") !== "0";
const GRUPPEN = new Map();
const NULL = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];

function netz(szene, geo, mat, cap, name, farben, schatten) {
  const n = new G.InstanzNetz(geo, mat, cap, name);
  if (farben) n.farben = new Float32Array(cap * 3).fill(1);
  n.schattenWerfen = !!schatten; n.schattenEmpfangen = true; n.reihenfolge = 10;
  szene.anhaengen(n);
  return n;
}

function gruppeBauen(szene, typ, tex, def, cap) {
  const t = insektTyp(typ, tex, def);
  const hautMat = new Material("physikalisch", { farbe: [1.12, 1.12, 1.12, 1], metall: t.cyber ? .7 : .12, rauheit: t.cyber ? .3 : .36, karten: { grund: t.tex }, relief_karte: true, tri_skala: .012 * t.W / .5, relief: 1.4, kante: [.1, .11, .12], kante_exp: 3.5 });
  const g = { t, cap, typ, tex, def, teile: [] };
  g.haut = netz(szene, t.haut, hautMat, cap, "schar-haut-" + typ, true, true);
  g.koerperTeile = [g.haut];
  if (t.chitin) g.koerperTeile.push(netz(szene, t.chitin, t.chitinMat, cap, "schar-chitin-" + typ));
  if (t.leucht) g.koerperTeile.push(netz(szene, t.leucht, t.leuchtMat, cap, "schar-leucht-" + typ));
  if (t.schale) g.koerperTeile.push(netz(szene, t.schale, t.schaleMat, cap, "schar-schale-" + typ));
  g.beine = t.beine.map((b, j) => netz(szene, b.geo, t.chitinMat, cap, `schar-bein${j}-${typ}`));
  g.fluegel = t.fluegel.map((f, j) => netz(szene, f.geo, t.fluegelMat, cap, `schar-fluegel${j}-${typ}`));
  g.rotoren = (t.rotoren || []).map((r, j) => netz(szene, t.rotorGeo, t.rotorMat, cap, `schar-rotor${j}-${typ}`));
  g.alle = [...g.koerperTeile, ...g.beine, ...g.fluegel, ...g.rotoren];
  return g;
}

function gruppe(szene, typ, tex, def, bedarf) {
  let g = GRUPPEN.get(typ);
  if (g && g.cap >= bedarf) return g;
  const cap = Math.max(16, 1 << Math.ceil(Math.log2(bedarf + 1)));
  if (g) for (const n of g.alle) n.loesen();
  g = gruppeBauen(szene, typ, tex, def, cap);
  GRUPPEN.set(typ, g);
  return g;
}

const setze = (n, i, m) => n.matrizen.set(m, i * 16);

/** Je Bild: eintraege = [{ e, tex, M }] mit M = Weltmatrix der Gegnerwurzel (zeilenweise). */
export function scharAbgleich(szene, eintraege, zeit) {
  const proTyp = new Map();
  for (const x of eintraege) { let l = proTyp.get(x.e.type); if (!l) proTyp.set(x.e.type, (l = [])); l.push(x); }
  for (const [typ, g] of GRUPPEN) if (!proTyp.has(typ)) for (const n of g.alle) { n.anzahl = 0; n.sichtbar = false; }
  for (const [typ, liste] of proTyp) {
    const g = gruppe(szene, typ, liste[0].tex, liste[0].e.def, liste.length);
    const t = g.t;
    liste.forEach(({ e, M }, i) => {
      const p = insektPoseLebend(t, e, zeit);
      const Mk = R.m_mal(M, R.m_trs(p.pos, p.dreh, p.sk));
      for (const n of g.koerperTeile) setze(n, i, Mk);
      // Farbe: Treffer, Brand, Gift, Kälte, Phase, Tarnung
      let c = [1, 1, 1];
      if (e.flash > 0) c = [2.2, 2.2, 2.2];
      else if (e.burn > 0) c = [1.6, 1.05, .7]; else if (e.poison > 0) c = [1.15, .85, 1.35]; else if (e.slow > 0) c = [.85, 1.1, 1.15];
      if (e.phased > 0) c = c.map((v) => v * 1.4);
      if (e.getarnt > 0) c = [.25, .22, .3];
      g.haut.farben.set(c, i * 3);
      // Beinverlust unter halber Lebenskraft (einmal): Bein als Trümmer abwerfen, Instanz ausblenden
      if (e.beinWeg === undefined && e.hp < e.maxHp * .5 && t.beine.length >= 6 && !e.boss) {
        e.beinWeg = Math.floor(Math.random() * t.beine.length);
        const b = t.beine[e.beinWeg];
        teilAbwerfen(b.geo, t.chitinMat, R.m_mal(M, R.m_trs([b.x, t.hb, b.z], p.beine[e.beinWeg], [1, 1, 1])));
      }
      t.beine.forEach((b, j) => setze(g.beine[j], i, j === e.beinWeg ? NULL : R.m_mal(M, R.m_trs([b.x, t.hb, b.z], p.beine[j], [1, 1, 1]))));
      t.fluegel.forEach((f, j) => setze(g.fluegel[j], i, R.m_mal(Mk, R.m_trs([f.x, f.y, f.z], p.fluegel[j], [1, 1, 1]))));
      (t.rotoren || []).forEach((r, j) => setze(g.rotoren[j], i, R.m_mal(Mk, R.m_trs([r.x, r.y, r.z], p.rotoren[j], [1, 1, 1]))));
    });
    for (const n of g.alle) { n.anzahl = liste.length; n.sichtbar = true; n.stand += 1; }
  }
}

export function scharLeeren() { for (const [, g] of GRUPPEN) for (const n of g.alle) n.loesen(); GRUPPEN.clear(); }
