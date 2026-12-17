/* InfernoHarvest TD -- Türme als 3D-Modelle aus Grundkörpern der Zenith-Web3D-Engine: fester Sockel, drehbarer Kopf (Gierwinkel zum Ziel),
   Rohre mit Rückstoß, Leerlauf-Animationen (Spulen, Kristalle, Sporen), Baustufen (Fundament, Gerüst, Körper, Kopf, Einschalten).
   Geometrien werden je (Typ, Stufe, Rohre) zusammengefügt und zwischengespeichert; Materialien geteilt. Maße in Welteinheiten. */
import * as R from "./engine/raum.js";
import * as G from "./engine/graph.js";
import * as Geo from "./engine/geometrie.js";
import { Material, Puffergeometrie } from "./engine/renderer.js";
import { SIGNALS, SPECS } from "./config.js";

const lin = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map((v) => Math.pow(v, 2.2)); };
const T = (g, t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) => Geo.transformieren(g, R.m_trs(t, q, s));
const QX = (w) => R.q_aus_achse([1, 0, 0], w), QY = (w) => R.q_aus_achse([0, 1, 0], w), QZ = (w) => R.q_aus_achse([0, 0, 1], w);
const zyl = (ro, ru, h, seg = 20) => Geo.zylinder(ro, ru, h, seg);
/** Rohr entlang +X (Länge l, Radius r), Mitte bei x = l/2. */
const rohrX = (r, l, seg = 14) => T(zyl(r, r, l, seg), [l / 2, 0, 0], QZ(Math.PI / 2));

const M = {};
let TEX = null;
/** Texturquelle der Szene (Kai-Image-Materialien: metall, rostmetall, messing, kupfer, beton, rinde); danach neue Materialien. */
export function turmTexturen(f) { TEX = f; for (const k of Object.keys(M)) delete M[k]; }
function mat(name, farbe, metall, rauheit, skala = .6) {
  const t = TEX ? TEX(name) : null;
  return t ? new Material("physikalisch", { farbe, metall, rauheit, karten: { grund: t }, triplanar: true, tri_skala: skala, relief: 1.6 })
    : new Material("physikalisch", { farbe: farbe.map((v) => v * .25), metall, rauheit });
}
function materialien() {
  if (M.dunkel) return M;
  M.dunkel = mat("metall", [.55, .57, .6], .75, .45, .55);
  M.hell = mat("metall", [1.1, 1.12, 1.15], .85, .3, .4);
  M.messing = mat("messing", [1.1, 1, .85], 1, .3, .5);
  M.kupfer = mat("kupfer", [1.05, .9, .8], .95, .35, .45);
  M.stein = mat("beton", [.7, .7, .68], .05, .85, .8);
  M.holz = mat("rinde", [.8, .7, .6], 0, .85, .5);
  M.rost = mat("rostmetall", [.9, .85, .8], .5, .6, .6);
  M.warn = new Material("physikalisch", { farbe: [.75, .52, .05], metall: .3, rauheit: .5 });
  M.geruest = new Material("linien", { farbe: [.95, .75, .25, .9], transparent: true });
  M.leuchten = {};
  for (const [k, d] of Object.entries(SIGNALS)) M.leuchten[k] = new Material("ohne_licht", { farbe: [0, 0, 0], emission: lin(d.color).map((v) => v * 3) });
  M.spec = {};
  for (const [k, d] of Object.entries(SPECS)) M.spec[k] = new Material("ohne_licht", { farbe: [0, 0, 0], emission: lin(d.color).map((v) => v * 2.4) });
  return M;
}

const cache = new Map();
const pg = (g) => new Puffergeometrie(g);
function geo(schl, bauen) { let g = cache.get(schl); if (!g) { g = pg(bauen()); cache.set(schl, g); } return g; }

// -- Sockel (je Typ leicht verschieden) ----------------------------------------------------------------------------------------------------
function sockelGeo(key, stufe) {
  return geo(`sockel|${key}|${stufe}`, () => {
    const r = .74 + stufe * .04;
    const teile = [
      T(Geo.drehkoerper([[0, .0], [r + .1, 0], [r + .08, .1], [r, .16], [r * .86, .24], [r * .8, .5], [r * .62, .58], [0, .58]], 8)),
    ];
    for (let i = 0; i < 6; i++) teile.push(T(Geo.kasten(.16, .3, .1), [Math.cos(i * Math.PI / 3 + .52) * r * .86, .3, Math.sin(i * Math.PI / 3 + .52) * r * .86], QY(-(i * Math.PI / 3 + .52))));
    // Nieten am oberen Rand, Leitungen am Sockel, Lüftungsschlitze
    for (let i = 0; i < 16; i++) { const w = i / 16 * Math.PI * 2; teile.push(T(zyl(.025, .025, .03, 6), [Math.cos(w) * r * .72, .595, Math.sin(w) * r * .72])); }
    for (const w of [.9, 3.6]) { const pfad = []; for (let k = 0; k <= 8; k++) { const q = k / 8; pfad.push([Math.cos(w + q * .5) * (r * .92 - q * .2), .05 + q * .5 + Math.sin(q * Math.PI) * .08, Math.sin(w + q * .5) * (r * .92 - q * .2)]); } teile.push(Geo.rohr(pfad, .035, 6)); }
    for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) teile.push(T(Geo.kasten(.08, .02, .02), [Math.cos(i * 2.1 + 1.2) * r * .84, .3 + k * .05, Math.sin(i * 2.1 + 1.2) * r * .84], QY(-(i * 2.1 + 1.2))));
    if (stufe >= 2) for (let i = 0; i < 6; i++) teile.push(T(Geo.kasten(.34, .2, .06), [Math.cos(i * Math.PI / 3) * r * .82, .42, Math.sin(i * Math.PI / 3) * r * .82], R.q_mal(QY(-i * Math.PI / 3 + Math.PI / 2), QX(-.25))));
    return Geo.zusammenfuegen(teile);
  });
}
function sockelLichtGeo(stufe) {
  return geo(`sockellicht|${stufe}`, () => {
    const r = .74 + stufe * .04, t = [];
    for (let i = 0; i < 6; i++) t.push(T(Geo.kasten(.12, .05, .04), [Math.cos(i * Math.PI / 3 + .52) * r * .9, .2, Math.sin(i * Math.PI / 3 + .52) * r * .9], QY(-(i * Math.PI / 3 + .52))));
    t.push(T(Geo.torus(r * .7, .025, 32, 6), [0, .585, 0], QX(Math.PI / 2)));
    return Geo.zusammenfuegen(t);
  });
}

// -- Köpfe -------------------------------------------------------------------------------------------------------------------------------------
/** Liefert {koerper: [ [geo, material], …], rohre: [ [geo, material] ], leuchten: geo, drehteile: [ [geo, mat, achse, tempo] ]}; Kopf-Ursprung = Drehpunkt. */
function kopfTeile(key, stufe, rohre) {
  const m = materialien(), e = m.leuchten[key];
  const S = `${key}|${stufe}|${rohre}`;
  if (key === "FLAME") {
    const koerper = geo(`fk|${S}`, () => Geo.zusammenfuegen([
      T(Geo.kasten(.7, .42, .62), [.0, .25, 0]), T(Geo.kasten(.5, .2, .5), [-.05, .52, 0]),
      T(Geo.kapsel(.13, .4), [-.42, .3, .2], QZ(Math.PI / 2)), T(Geo.kapsel(.13, .4), [-.42, .3, -.2], QZ(Math.PI / 2)),
      ...(stufe >= 2 ? [T(Geo.kasten(.12, .5, .7), [.12, .3, 0])] : [])
    ]));
    const rohr = geo(`fr|${S}`, () => Geo.zusammenfuegen(Array.from({ length: rohre }, (_, i) => {
      const z = rohre === 1 ? 0 : (i - (rohre - 1) / 2) * .17;
      return Geo.zusammenfuegen([T(rohrX(.075, .75), [.25, .3, z]), T(rohrX(.1, .14), [.9, .3, z])]);
    })));
    const licht = geo(`fl|${S}`, () => Geo.zusammenfuegen([...Array.from({ length: rohre }, (_, i) => T(rohrX(.06, .04), [1.0, .3, rohre === 1 ? 0 : (i - (rohre - 1) / 2) * .17])), T(Geo.kasten(.3, .06, .52), [.05, .63, 0])]));
    return { koerper: [[koerper, m.dunkel]], rohre: [[rohr, m.hell]], licht: [[licht, e]], drehteile: [] };
  }
  if (key === "PULSE") {
    const koerper = geo(`pk|${S}`, () => Geo.zusammenfuegen([
      T(zyl(.3, .4, .35), [0, .2, 0]), T(Geo.kasten(.25, .5, .5), [-.25, .45, 0]),
      T(Geo.torus(.32, .06, 24, 8), [.25, .6, 0], QZ(Math.PI / 2)), T(rohrX(.08, .4), [-.1, .6, 0]),
      ...(stufe >= 2 ? [T(Geo.torus(.42, .04, 24, 6), [.32, .6, 0], QZ(Math.PI / 2))] : [])
    ]));
    const licht = geo(`pl|${S}`, () => Geo.zusammenfuegen([T(Geo.kugel(.22, 20, 14), [.28, .6, 0], [0, 0, 0, 1], [.55, 1, 1]), ...Array.from({ length: rohre - 1 }, (_, i) => T(rohrX(.04, .5), [0, .6 + (i % 2 ? .22 : -.22), (i % 2 ? 1 : -1) * .1]))]));
    return { koerper: [[koerper, m.dunkel]], rohre: [], licht: [[licht, e]], drehteile: [] };
  }
  if (key === "MORTAR") {
    const koerper = geo(`mk|${S}`, () => Geo.zusammenfuegen([
      T(zyl(.42, .5, .25), [0, .12, 0]), T(Geo.kasten(.24, .5, .12), [0, .45, .3]), T(Geo.kasten(.24, .5, .12), [0, .45, -.3])
    ]));
    const rohr = geo(`mr|${S}`, () => Geo.zusammenfuegen(Array.from({ length: Math.min(3, rohre) }, (_, i) => {
      const z = Math.min(3, rohre) === 1 ? 0 : (i - (Math.min(3, rohre) - 1) / 2) * .3;
      return T(Geo.zusammenfuegen([T(zyl(.17, .21, .9, 18), [0, .45, 0]), T(Geo.torus(.19, .04, 18, 6), [0, .88, 0], QX(Math.PI / 2)), T(zyl(.24, .24, .16, 18), [0, .05, 0])]), [.05, .5, z], QZ(-.85));
    })));
    const licht = geo(`ml|${S}`, () => T(Geo.torus(.36, .03, 24, 6), [0, .26, 0], QX(Math.PI / 2)));
    return { koerper: [[koerper, m.dunkel]], rohre: [[rohr, m.messing]], licht: [[licht, e]], drehteile: [] };
  }
  if (key === "SPORE") {
    const koerper = geo(`sk|${S}`, () => Geo.zusammenfuegen([
      T(Geo.kugel(.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), [0, .2, 0]), T(zyl(.44, .44, .1), [0, .2, 0]),
      T(rohrX(.12, .55), [.0, .45, 0], QZ(.5))
    ]));
    const sporen = geo(`sl|${S}`, () => Geo.zusammenfuegen(Array.from({ length: 5 + stufe * 2 + rohre }, (_, i) => {
      const a = i * 2.4, r = .3 + (i % 3) * .05, y = .28 + (i % 4) * .06;
      return T(Geo.kugel(.075 + (i % 2) * .02, 10, 8), [Math.cos(a) * r, y, Math.sin(a) * r]);
    })));
    return { koerper: [[koerper, m.dunkel]], rohre: [], licht: [[sporen, e]], drehteile: [] };
  }
  if (key === "ROOT") {
    const holz = geo(`rk|${S}`, () => {
      const t = [];
      for (let k = 0; k < 4 + stufe; k++) {
        const pfad = [];
        for (let i = 0; i <= 10; i++) { const q = i / 10, a = k * 1.7 + q * 2.6; pfad.push([Math.cos(a) * (.42 - q * .3), q * 1.1, Math.sin(a) * (.42 - q * .3)]); }
        t.push(Geo.rohr(pfad, .06 - k * .004, 6));
      }
      t.push(T(zyl(.08, .16, 1.1, 8), [0, .55, 0]));
      return Geo.zusammenfuegen(t);
    });
    const kristall = geo(`rl|${S}`, () => T(Geo.polyeder("oktaeder", .26 + stufe * .03), [0, 1.3, 0], [0, 0, 0, 1], [1, 1.6, 1]));
    return { koerper: [[holz, m.holz]], rohre: [], licht: [], drehteile: [[kristall, e, [0, 1, 0], 1.2]] };
  }
  // ARC: Tesla-Spule mit Kupferringen, Kugel oben, drehende Ringe
  const saeule = geo(`ak|${S}`, () => Geo.zusammenfuegen([T(zyl(.12, .2, 1.4, 12), [0, .7, 0]), T(zyl(.3, .36, .18, 18), [0, .09, 0])]));
  const spulen = geo(`as|${S}`, () => Geo.zusammenfuegen(Array.from({ length: 5 + stufe }, (_, i) => T(Geo.torus(.26 - i * .025, .045, 20, 6), [0, .25 + i * .18, 0], QX(Math.PI / 2)))));
  const kugel = geo(`al|${S}`, () => T(Geo.kugel(.2 + stufe * .02, 18, 12), [0, 1.62, 0]));
  const ring = geo(`ar|${S}`, () => T(Geo.torus(.34, .03, 28, 6), [0, 1.62, 0], QX(Math.PI / 2 - .4)));
  return { koerper: [[saeule, m.dunkel], [spulen, m.kupfer]], rohre: [], licht: [[kugel, e]], drehteile: [[ring, e, [0, 1, 0], 3]] };
}

const KOPF_HOEHE = { FLAME: .58, PULSE: .58, MORTAR: .58, SPORE: .58, ROOT: .5, ARC: .5 };

/** Neues Turmmodell; gibt eine Gruppe mit Feldern für die Animation zurück. */
export function turmModell(t) {
  const m = materialien();
  const stufe = t.level >= 4 ? 2 : t.level >= 2 ? 1 : 0;
  const rohre = Math.min(5, t.mountCount);
  const g = new G.Gruppe("turm3d");
  g.stufe = stufe; g.rohreN = rohre; g.schl = `${t.key}|${stufe}|${rohre}|${t.spec || ""}`;
  const sockel = new G.Gruppe("sockel");
  const sk = new G.Netz(sockelGeo(t.key, stufe), stufe >= 1 ? m.dunkel : m.rost);
  sk.schattenWerfen = true; sk.schattenEmpfangen = true;
  sockel.anhaengen(sk, new G.Netz(sockelLichtGeo(stufe), m.leuchten[t.key]));
  if (t.spec) { const sr = new G.Netz(geo("specring", () => T(Geo.torus(.6, .035, 32, 6), [0, .5, 0], QX(Math.PI / 2))), m.spec[t.spec]); sockel.anhaengen(sr); }
  const kopf = new G.Gruppe("kopf");
  kopf.verschiebung = [0, KOPF_HOEHE[t.key], 0];
  const teile = kopfTeile(t.key, stufe, rohre);
  for (const [gg, mm] of teile.koerper) { const n = new G.Netz(gg, mm); n.schattenWerfen = true; kopf.anhaengen(n); }
  const rohrGruppe = new G.Gruppe("rohre");
  for (const [gg, mm] of teile.rohre) { const n = new G.Netz(gg, mm); n.schattenWerfen = true; rohrGruppe.anhaengen(n); }
  kopf.anhaengen(rohrGruppe);
  for (const [gg, mm] of teile.licht) kopf.anhaengen(new G.Netz(gg, mm));
  g.dreher = [];
  for (const [gg, mm, achse, tempo] of teile.drehteile) { const n = new G.Netz(gg, mm); n.achse = achse; n.tempo = tempo; kopf.anhaengen(n); g.dreher.push(n); }
  // Gerüst für Bau und Umbau
  const geruest = new G.Linien(geo(`geruest|${stufe}`, () => {
    const p = [], h = 2.1, r = .95;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, b = a + Math.PI / 2; const ax = Math.cos(a) * r, az = Math.sin(a) * r, bx = Math.cos(b) * r, bz = Math.sin(b) * r;
      p.push(ax, 0, az, ax, h, az); for (let k = 0; k <= 3; k++) { const y = k * h / 3; p.push(ax, y, az, bx, y, bz); } p.push(ax, 0, az, bx, h / 3, bz, ax, h / 3, az, bx, 2 * h / 3, bz); }
    return { punkte: p };
  }), m.geruest, "geruest", "strecken");
  g.anhaengen(sockel, kopf, geruest);
  Object.assign(g, { sockel, kopf, rohrGruppe, geruest, typ: t.key });
  return g;
}

/** Je Bild: Bauanimation, Drehung, Rückstoß, Leerlauf. zeit in s, t = Turm. */
export function turmAnimieren(g, t, zeit, hoeheWelt) {
  const p = t.bauFortschritt, imBau = t.baut > 0;
  const neu = t.bauArt === "bau" && imBau;
  // Baustufen: Fundament (0-.3), Körper (.3-.7), Kopf senkt sich (.7-.95), Einschalten (.95-1)
  const fund = neu ? Math.min(1, p / .3) : 1;
  const koerper = neu ? Math.min(1, Math.max(.05, (p - .25) / .45)) : 1;
  const kopfQ = neu ? Math.min(1, Math.max(0, (p - .65) / .3)) : 1;
  g.sockel.skalierung = [.6 + .4 * fund, Math.max(.05, fund * (.3 + .7 * koerper)), .6 + .4 * fund];
  g.kopf.sichtbar = !neu || p > .62;
  const kh = KOPF_HOEHE[t.key] * (.3 + .7 * koerper);
  g.kopf.verschiebung = [0, kh + (1 - kopfQ) * 1.6, 0];
  const s = .7 + .3 * kopfQ;
  // Umbau: Kopf hebt sich leicht und kreist
  const umbau = t.bauArt === "upgrade" && imBau;
  const yaw = umbau ? zeit * 3 : -t.angle;
  g.kopf.drehung = QY(yaw);
  if (umbau) g.kopf.verschiebung[1] += .25 + Math.sin(zeit * 8) * .04;
  g.kopf.skalierung = [s, s, s];
  g.geruest.sichtbar = imBau;
  if (imBau) { const q = neu ? Math.min(1, p * 3) : 1; g.geruest.skalierung = [1, q, 1]; g.geruest.material.farbe = [.95, .75, .25, .5 + .4 * Math.sin(zeit * 6) ** 2]; }
  // Rückstoß entlang der Rohrachse (lokal -X)
  g.rohrGruppe.verschiebung = [-t.rueck * (t.key === "MORTAR" ? .12 : .16), t.key === "MORTAR" ? -t.rueck * .06 : 0, 0];
  for (const d of g.dreher) d.drehung = R.q_aus_achse(d.achse, zeit * d.tempo * (1 + t.pulse * 6));
  g.verschiebung = [g.verschiebung[0], hoeheWelt, g.verschiebung[2]];
  // Schadensbild: Kopf hängt schief, Turm wackelt bei Treffern; Reparatur: Gerüst grün, Kopf richtet sich auf (30.11.2026)
  const st = t.maxHp ? t.hp / t.maxHp : 1, schief = Math.max(0, .6 - st) * .45, wack = (t.getroffen || 0) * .6;
  g.drehung = R.q_mal(R.q_aus_achse([0, 0, 1], schief * .35 + Math.sin(zeit * 40) * wack * .1), R.q_aus_achse([1, 0, 0], schief * .2));
  if (schief > 0) g.kopf.drehung = R.q_mal(g.kopf.drehung, R.q_aus_achse([1, 0, 0], schief));
  if (t.bauArt === "reparatur" && imBau) g.geruest.material.farbe = [.45, .95, .45, .5 + .4 * Math.sin(zeit * 6) ** 2];
  // Einschalten: Leuchten flackert in der letzten Baustufe
  const an = !imBau || !neu || p > .95;
  for (const k of g.kopf.kinder) if (k.material && k.material.art === "ohne_licht") k.sichtbar = an || Math.random() < .3;
}

export { materialien as turmMaterialien };
