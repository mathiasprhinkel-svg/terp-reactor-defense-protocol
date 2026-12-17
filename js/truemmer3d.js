// InfernoHarvest TD -- Körperteile und Zerfetzen (Owner 30.11.2026: „Die Gegner sollen nicht nur umkippen, auch Teile verlieren, in Stücke zerfetzen“).
// Beine, Flügel, Hörner/Zangen und Panzerbrocken lösen sich als eigene Netze mit Flugbahn, Drehung, Aufprall und Abprallen, bleiben kurz liegen und
// versinken. Zerfetzen bei Explosionen (Mörser, Nova), bei Cyberbugs (Explosion) und Endgegnern; sonst verliert der Gegner einzelne Beine/Flügel.
// Lebende Gegner verlieren unter halber Lebenskraft ein Bein (mit Spritzer).
import * as R from "./engine/raum.js";
import * as G from "./engine/graph.js";
import * as Geo from "./engine/geometrie.js";
import { Puffergeometrie } from "./engine/renderer.js";

const MAX = 260, SCHWERE = 16;
let liste = [], szeneRef = null, bodenRef = null, BROCKEN = null;

/** Brocken-Geometrien: unregelmäßige Splitter mit Draufsicht-UV (zeigen Hautausschnitte). */
function brocken() {
  if (BROCKEN) return BROCKEN;
  BROCKEN = [];
  for (let v = 0; v < 4; v++) {
    const g = Geo.verschweissen(Geo.polyeder("ikosaeder", .5, v % 2), 1e-4);
    let s = v * 97 + 13; const z = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < g.punkte.length; i += 3) { const f = .55 + z() * .7; g.punkte[i] *= f; g.punkte[i + 1] *= f * (.45 + v * .1); g.punkte[i + 2] *= f; }
    const n = g.punkte.length / 3; g.uv = [];
    for (let i = 0; i < n; i++) g.uv.push(.5 + g.punkte[i * 3] * .35 + v * .07, .5 + g.punkte[i * 3 + 2] * .35 - v * .05);
    BROCKEN.push(new Puffergeometrie(Geo.normalen(Geo.ungeteilt(g))));
  }
  return BROCKEN;
}

export function truemmerStart(szene, boden) { szeneRef = szene; bodenRef = boden; }

function ablegen(knoten, vel, dreh, life = 3.2) {
  szeneRef.anhaengen(knoten);
  liste.push({ k: knoten, v: vel, achse: R.v_normiert([Math.random() - .5, Math.random() - .5, Math.random() - .5]), w: dreh, life, max: life, s0: knoten.skalierung.slice() });
  while (liste.length > MAX) { const a = liste.shift(); a.k.loesen(); }
}

/** Teil aus dem Modell lösen: Weltlage übernehmen, Original ausblenden. */
function loesen(teil, geo, mat, vel, dreh) {
  teil.weltAktualisieren();   // auch für ausgeblendete Knoten (Instanz-Schar) aktuell
  const t = R.m_zerlegen(teil.welt);
  const n = new G.Netz(geo, mat, "truemmer");
  n.verschiebung = t.translation; n.drehung = t.rotation; n.skalierung = t.scale;
  teil.sichtbar = false;
  ablegen(n, vel, dreh);
}

const zuf = (a, b) => a + Math.random() * (b - a);

/** Je Bild für jeden 3D-Gegner: Beinverlust lebend, Zerlegen beim Tod (einmal). */
export function truemmerPruefen(ins, e, gr) {
  if (!szeneRef || !ins.wurzel.welt) return;
  ins.wurzel.weltAktualisieren();
  const W = ins.t.W * gr, mitte = R.m_zerlegen(ins.wurzel.welt).translation;
  const raus = (stark) => [zuf(-1, 1) * stark, zuf(.6, 1.4) * stark * 1.3, zuf(-1, 1) * stark];
  if (e.alive) {
    if (!ins.beinWeg && e.hp < e.maxHp * .5 && ins.beine.length >= 6 && !e.boss) {
      ins.beinWeg = true;
      const b = ins.beine[Math.floor(Math.random() * ins.beine.length)];
      loesen(b.g.kinder[0], b.b.geo, ins.t.chitinMat, raus(2.2), zuf(6, 14));
    }
    return;
  }
  if (ins.zerlegt) return;
  ins.zerlegt = true;
  const art = e.fxArt || "blut";
  const fetzen = art === "mech" || e.boss || e.killKind === "MORTAR" || e.killKind === "NOVA" || (art === "blut" && (e.overkill || 0) > .6) || (art === "glut" && e.killKind === "FLAME" && Math.random() < .4);
  if (art === "schleim" || art === "schatten") return;     // zerfließen bzw. verwehen ohne Teile
  const stark = fetzen ? 4.2 : 2.4;
  // Beine: beim Zerfetzen alle, sonst 1-3
  const beine = ins.beine.filter((b) => b.g.kinder[0].sichtbar !== false);
  const anzahl = fetzen ? beine.length : Math.min(beine.length, 1 + Math.floor(Math.random() * 3));
  for (let i = 0; i < anzahl; i++) { const j = Math.floor(Math.random() * beine.length), b = beine.splice(j, 1)[0]; loesen(b.g.kinder[0], b.b.geo, ins.t.chitinMat, raus(stark), zuf(6, 16)); }
  for (const f of ins.fluegel) if (fetzen || Math.random() < .5) loesen(f.g.kinder[0], f.f.geo, ins.t.fluegelMat, raus(stark * .7), zuf(3, 9));
  for (const r of ins.rotoren || []) if (fetzen) loesen(r.kinder[0], ins.t.rotorGeo, ins.t.rotorMat, raus(stark * 1.2), zuf(10, 25));
  if (!fetzen) return;
  // Zerfetzen: Panzer und Anbauten fliegen weg, Körper zerfällt in Brocken mit Hautausschnitten
  for (const kind of ins.koerper.kinder) {
    if (kind.art !== "netz" || kind.name === "haut") continue;
    loesen(kind, kind.geometrie, kind.material, raus(stark * .8), zuf(4, 12));
  }
  ins.koerper.sichtbar = false;
  for (const { g } of ins.beine) g.sichtbar = false;
  const br = brocken(), n = e.boss ? 22 : art === "kristall" ? 14 : 9;
  for (let i = 0; i < n; i++) {
    const k = new G.Netz(br[i % br.length], ins.hautMat, "brocken");
    const s = W * zuf(.18, .34);
    k.verschiebung = [mitte[0] + zuf(-.3, .3) * W, mitte[1] + zuf(.1, .4) * W, mitte[2] + zuf(-.3, .3) * W];
    k.drehung = R.q_aus_achse(R.v_normiert([Math.random(), Math.random(), Math.random()]), zuf(0, 6));
    k.skalierung = [s, s, s];
    ablegen(k, raus(stark * 1.1), zuf(5, 15), zuf(2.6, 3.8));
  }
}

/** Je Bild: Flugbahn, Drehung, Aufprall, Liegen, Versinken. */
export function truemmerAbgleich(dt) {
  if (!liste.length) return;
  const rest = [];
  for (const a of liste) {
    a.life -= dt;
    const p = a.k.verschiebung, boden = bodenRef ? bodenRef(p[0], p[2]) : 0;
    if (a.v) {
      a.v[1] -= SCHWERE * dt;
      p[0] += a.v[0] * dt; p[1] += a.v[1] * dt; p[2] += a.v[2] * dt;
      a.k.drehung = R.q_mal(R.q_aus_achse(a.achse, a.w * dt), a.k.drehung);
      if (p[1] < boden + .03) {
        p[1] = boden + .03;
        if (Math.abs(a.v[1]) > 1.2) { a.v = [a.v[0] * .55, -a.v[1] * .32, a.v[2] * .55]; a.w *= .6; }
        else a.v = null;   // liegt
      }
    }
    if (a.life < 1.2) { const q = Math.max(0, a.life / 1.2); p[1] -= dt * .25; a.k.skalierung = a.s0.map((v) => v * (.4 + .6 * q)); }
    if (a.life <= 0) a.k.loesen(); else rest.push(a);
  }
  liste = rest;
}

export function truemmerLeeren() { for (const a of liste) a.k.loesen(); liste = []; }

/** Zerstörter Turm (30.11.2026): Kopf, Rohre und Teile des Sockels fliegen als Trümmer davon. */
export function turmZerlegen(gruppe) {
  if (!szeneRef || !gruppe) return;
  const teile = [];
  const sammeln = (k, tiefe) => { for (const c of k.kinder) { if (c.art === "netz" && c.geometrie && c.material) teile.push(c); if (tiefe < 4) sammeln(c, tiefe + 1); } };
  sammeln(gruppe, 0);
  let n = 0;
  for (const t of teile) {
    if (n++ > 24) break;
    const stark = 3 + Math.random() * 3;
    loesen(t, t.geometrie, t.material, [zuf(-1, 1) * stark, zuf(1, 2) * stark, zuf(-1, 1) * stark], zuf(3, 10));
  }
}

/** Teil mit gegebener Weltmatrix abwerfen (Instanz-Schar: Beinverlust lebender Gegner). */
export function teilAbwerfen(geo, mat, M) {
  if (!szeneRef) return;
  const t = R.m_zerlegen(M), n = new G.Netz(geo, mat, "truemmer");
  n.verschiebung = t.translation; n.drehung = t.rotation; n.skalierung = t.scale;
  ablegen(n, [zuf(-1, 1) * 2.2, zuf(.8, 1.6) * 2.6, zuf(-1, 1) * 2.2], zuf(6, 14));
}
