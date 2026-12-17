/* InfernoHarvest TD -- Gegner als 3D-Insekten (Owner 30.11.2026: „mach ordentlich 2.5d gegner … notfalls 3d auch ok mit skin“).
   Je Gegnertyp ein Bauplan aus Grundkörpern (Hinterleib, Brust, Kopf, Segmente, Gehäuse, Zangen, Schwanz, Hörner, Kristalle, Pilze),
   Beine als eigene Gelenkgruppen (Hüfte schwingt, Fuß hebt im Dreifußgang), Flügel schlagen. Haut: das Kai-Image-Foto des Typs, von oben
   auf den Körper projiziert (UV = Draufsicht wie das Sprite, Kopf vorn = Bild oben), Beine/Zangen in dunklem Chitin aus der Bildfarbe.
   Modell in Sprite-Einheiten (Bildbreite 1, Kopf nach -z); die Szene skaliert wie früher das flache Bild. Geometrien je Typ zwischengespeichert. */
import * as R from "./engine/raum.js";
import * as G from "./engine/graph.js";
import * as Geo from "./engine/geometrie.js";
import { Material, Puffergeometrie } from "./engine/renderer.js";

const T = (g, t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) => Geo.transformieren(g, R.m_trs(t, q, s));
const QX = (w) => R.q_aus_achse([1, 0, 0], w), QY = (w) => R.q_aus_achse([0, 1, 0], w), QZ = (w) => R.q_aus_achse([0, 0, 1], w);
const KUGEL = Geo.kugel(1, 20, 12), KUGEL_K = Geo.kugel(1, 10, 6);
const ell = (x, y, z, rx, ry, rz, q = [0, 0, 0, 1], fein = true) => T(fein ? KUGEL : KUGEL_K, [x, y, z], q, [rx, ry, rz]);
const rohr = (pfad, r, seg = 7) => Geo.rohr(pfad, r, seg);
/** Kegel von a nach b (Grundradius r). */
function kegel(a, b, r, seg = 10) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1e-6, n = d.map((v) => v / l);
  const ax = [n[2], 0, -n[0]], al = Math.hypot(...ax);
  const q = al < 1e-6 ? (n[1] > 0 ? [0, 0, 0, 1] : QX(Math.PI)) : R.q_aus_achse(ax.map((v) => v / al), Math.acos(Math.max(-1, Math.min(1, n[1]))));
  return T(Geo.zylinder(0.0005, r, l, seg), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q);
}

// Typ -> Bauplan
const ART = {
  aphid: "blattlaus", mite: "milbe", spore: "spore", beetle: "kaefer", thorn: "laeufer", husk: "breit", leech: "egel", wisp: "libelle",
  scarab: "skarabaeus", stalker: "mantis", emberLarva: "raupe", glassMoth: "motte", marrowSlug: "schnecke", neonTick: "zecke", voidSeed: "kristall",
  bossOvergrowth: "hirsch", bossBrood: "koenigin", bossStrider: "wasserlaeufer", bossFungus: "pilz", bossHive: "wespe", bossInferno: "skorpion",
  bossCitadel: "nashorn", bossMantis: "mantis", bossColossus: "basalt", bossVoid: "spinne", bossApex: "apex",
  hopper: "grashuepfer", ladybug: "marienkaefer", dragonfly: "libelle", firefly: "gluehwurm", ashCricket: "grashuepfer", mosquito: "muecke",
  centipede: "tausendfuessler", glowCentipede: "tausendfuessler", termite: "ameise", emberWasp: "wespe", cinderMoth: "motte", cicada: "zikade",
  shadowMoth: "motte", fireAnt: "ameise", lavaBeetle: "basalt", cyberMite: "zecke", droneFly: "drohne", mechScarab: "skarabaeus",
  cyberSpider: "spinne", phaseDrone: "drohne", apexHybrid: "apex"
};
/** Cyberbugs: Panzerplatten, Leuchtdioden, Kabel, metallische Gelenke. */
const CYBER = new Set(["cyberMite", "droneFly", "mechScarab", "cyberSpider", "phaseDrone", "apexHybrid"]);
const LEUCHT = { firefly: [1.6, 1.5, .3], emberWasp: [1.5, .5, .05], cinderMoth: [1.4, .6, .15], fireAnt: [1.5, .4, .05], lavaBeetle: [1.7, .55, .05], glowCentipede: [.1, 1.4, 1.2],
  cyberMite: [.2, .8, 1.6], droneFly: [.1, 1.3, 1.6], mechScarab: [1.6, .7, .1], cyberSpider: [1.7, .1, .15], phaseDrone: [.8, .4, 1.7], apexHybrid: [.3, 1.6, .5], shadowMoth: [.5, .25, 1.2],
  emberLarva: [1.4, .45, .08], neonTick: [.15, 1.2, .8], voidSeed: [.45, .3, 1.4], wisp: [.8, .95, 1.2], bossInferno: [1.6, .5, .05], bossHive: [.1, 1.1, 1.3], bossColossus: [1.7, .55, .05], bossVoid: [.6, .3, 1.5], bossApex: [.4, 1.4, .5], bossFungus: [.9, .2, 1.2], leech: [.9, .2, .5] };

/** Sprite lesen: Umriss-Rechteck (UV), mittlere Farbe. */
function spriteMasse(tex) {
  const aus = { bu: .5, bv: .5, bw: .7, bh: .7, farbe: [.3, .3, .3] };
  const bild = tex && tex.bild; if (!bild) return aus;
  const N = 64, cv = document.createElement("canvas"); cv.width = cv.height = N;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(bild, 0, 0, N, N);
  let px; try { px = cx.getImageData(0, 0, N, N).data; } catch (e) { return aus; }
  let x0 = N, x1 = 0, y0 = N, y1 = 0, r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4; if (px[i + 3] < 90) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
  }
  if (!n) return aus;
  const lin = (v) => Math.pow(v / n / 255, 2.2);
  return { bu: (x0 + x1 + 1) / 2 / N, bv: (y0 + y1 + 1) / 2 / N, bw: (x1 - x0 + 1) / N, bh: (y1 - y0 + 1) / N, farbe: [lin(r), lin(g), lin(b)] };
}

/** Bein in Hüft-Lage (Hüfte im Ursprung, Bein nach außen +x bzw. -x), Fuß auf y = -hb. */
function beinGeo(seite, len, hb, d, knie = 1) {
  const s = seite, h = [0, 0, 0], k = [s * len * .38, hb * .55 * knie + len * .12, 0], a = [s * len * .82, -hb * .55, 0], f = [s * len, -hb, 0];
  return Geo.zusammenfuegen([rohr([h, k], d), rohr([k, a], d * .72), rohr([a, f], d * .42, 5), ell(...k, d * 1.15, d * 1.15, d * 1.15, undefined, false), ell(...a, d * .8, d * .8, d * .8, undefined, false)]);
}
/** Flügel: flache Ellipse, Wurzel im Ursprung, nach außen (+x/-x) und leicht nach hinten. */
function fluegelGeo(seite, lang, breit, nachHinten) {
  return T(KUGEL, [seite * lang * .5, 0, nachHinten], QY(seite * -.25), [lang * .5, .006, breit * .5]);
}

/** Baupläne: liefern Haut-, Chitin- und Leuchtteile, Beine, Flügel. W = Körperbreite, L = Körperlänge (Sprite-Einheiten). */
function bauplan(art, W, L) {
  const haut = [], chitin = [], leucht = [], schale = [], beine = [], fluegel = [], rotoren = [];
  let hb = .16 * W;
  const fuehler = (z, y, lang = .5, spreiz = .35, d = .012) => { for (const s of [-1, 1]) chitin.push(rohr([[s * .06 * W, y, z], [s * spreiz * .5 * W, y + .12 * W, z - lang * .4 * L], [s * spreiz * W, y + .2 * W, z - lang * L]], d * W * 2, 5)); };
  const sechs = (zs, len, d, xs = .16, winkel = [.75, 0, -.7]) => { for (let i = 0; i < 3; i++) for (const s of [-1, 1]) beine.push({ x: s * xs * W, z: zs[i] * L, s, w: winkel[i], len: len * (i === 2 ? 1.12 : 1) * W, d: d * W, grp: (i % 2 === 0) === (s > 0) ? 0 : 1 }); };
  const acht = (zs, len, d, xs = .18, knie = 1) => { const w = [.95, .32, -.3, -.9]; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) beine.push({ x: s * xs * W, z: zs[i] * L, s, w: w[i], len: len * W, d: d * W, knie, grp: (i % 2 === 0) === (s > 0) ? 0 : 1 }); };
  const kaeferKoerper = (breit = 1, hoch = 1) => {
    haut.push(ell(0, hb + .11 * W * hoch, .13 * L, .5 * W * breit, .3 * W * hoch, .35 * L));
    haut.push(ell(0, hb + .09 * W * hoch, -.2 * L, .42 * W * breit, .21 * W * hoch, .14 * L));
    haut.push(ell(0, hb + .05 * W, -.35 * L, .27 * W * breit, .15 * W, .09 * L));
    chitin.push(rohr([[0, hb + .26 * W * hoch, -.06 * L], [0, hb + .4 * W * hoch, .15 * L], [0, hb + .3 * W * hoch, .44 * L]], .006 * W, 4));   // Naht der Deckflügel
    for (const s of [-1, 1]) chitin.push(kegel([s * .08 * W, hb + .03 * W, -.41 * L], [s * .02 * W, hb + .02 * W, -.5 * L], .035 * W, 7));   // Mundwerkzeuge
  };
  switch (art) {
    case "blattlaus":
      hb = .14 * W; haut.push(ell(0, hb + .2 * W, .12 * L, .48 * W, .36 * W, .4 * L), ell(0, hb + .14 * W, -.24 * L, .28 * W, .18 * W, .13 * L), ell(0, hb + .1 * W, -.37 * L, .2 * W, .13 * W, .08 * L));
      for (const s of [-1, 1]) chitin.push(kegel([s * .16 * W, hb + .38 * W, .35 * L], [s * .26 * W, hb + .48 * W, .55 * L], .03 * W, 6));
      fuehler(-.42 * L, hb + .15 * W, .55, .4, .008); sechs([-.24, -.1, .06], .62, .028); break;
    case "milbe": case "zecke":
      hb = .12 * W; haut.push(ell(0, hb + .16 * W, .05 * L, .5 * W, art === "zecke" ? .26 * W : .32 * W, .45 * L)); chitin.push(ell(0, hb + .08 * W, -.42 * L, .13 * W, .08 * W, .09 * L));
      acht([-.3, -.12, .06, .22], .6, .03, .2); break;
    case "spore":
      hb = .1 * W; haut.push(ell(0, hb + .4 * W, 0, .48 * W, .42 * W, .46 * L));
      for (let i = 0; i < 14; i++) { const a = i * 2.39996, y = .2 + (i % 5) * .12; leucht.push(ell(Math.cos(a) * .4 * W, hb + (y + .3) * W, Math.sin(a) * .38 * L, .06 * W, .06 * W, .06 * W, undefined, false)); }
      sechs([-.2, 0, .18], .4, .03, .2); break;
    case "kaefer": case "kristall": case "pilz": case "hirsch":
      kaeferKoerper(); fuehler(-.4 * L, hb + .1 * W, .32, .3); sechs([-.22, -.1, .04], .62, .032);
      if (art === "kristall") for (let i = 0; i < 7; i++) { const z = (-.05 + i * .07) * L, s = i % 2 ? 1 : -1; leucht.push(kegel([s * .15 * W, hb + .3 * W, z], [s * .32 * W, hb + .62 * W, z + .04 * L], .06 * W, 5)); }
      if (art === "pilz") for (let i = 0; i < 6; i++) { const a = i * 2.2, x = Math.cos(a) * .22 * W, z = .1 * L + Math.sin(a) * .2 * L, h = (.16 + (i % 3) * .07) * W;
        leucht.push(T(Geo.zylinder(.025 * W, .035 * W, h, 8), [x, hb + .38 * W + h / 2, z]), ell(x, hb + .38 * W + h, z, .11 * W, .06 * W, .11 * W)); }
      if (art === "hirsch") for (const s of [-1, 1]) { const p = [[s * .1 * W, hb + .07 * W, -.42 * L], [s * .28 * W, hb + .18 * W, -.62 * L], [s * .18 * W, hb + .24 * W, -.85 * L], [s * .04 * W, hb + .2 * W, -.92 * L]];
        chitin.push(rohr(p, .035 * W, 8), kegel(p[1], [s * .4 * W, hb + .32 * W, -.7 * L], .03 * W, 6)); }
      break;
    case "laeufer":
      hb = .22 * W; haut.push(ell(0, hb + .08 * W, .16 * L, .38 * W, .22 * W, .32 * L), ell(0, hb + .07 * W, -.16 * L, .29 * W, .17 * W, .13 * L), ell(0, hb + .05 * W, -.33 * L, .2 * W, .13 * W, .09 * L));
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) chitin.push(kegel([s * .12 * W, hb + .22 * W, (.0 + i * .08) * L], [s * .2 * W, hb + .38 * W, (.03 + i * .08) * L], .025 * W, 5));
      fuehler(-.38 * L, hb + .1 * W, .5, .35); sechs([-.2, -.08, .05], .85, .026); break;
    case "breit": case "skarabaeus": case "nashorn": case "basalt":
      kaeferKoerper(1.12, 1.1); sechs([-.22, -.1, .05], .58, .04, .2);
      if (art !== "breit") chitin.push(kegel([0, hb + .14 * W, -.38 * L], [0, hb + (art === "nashorn" ? .62 : .32) * W, -(art === "nashorn" ? .55 : .48) * L], (art === "nashorn" ? .09 : .05) * W, 10));
      if (art === "nashorn") chitin.push(kegel([0, hb + .3 * W, -.22 * L], [0, hb + .45 * W, -.34 * L], .05 * W, 8));
      if (art === "basalt") for (let i = 0; i < 9; i++) { const a = i * 1.7; leucht.push(rohr([[Math.cos(a) * .1 * W, hb + .38 * W, Math.sin(a) * .1 * L + .12 * L], [Math.cos(a) * .42 * W, hb + .18 * W, Math.sin(a) * .3 * L + .12 * L]], .012 * W, 4)); }
      fuehler(-.4 * L, hb + .08 * W, .22, .3, .014); break;
    case "raupe": case "egel": {
      hb = .02 * W; const n = 8;
      for (let i = 0; i < n; i++) { const t = i / (n - 1), z = (-.44 + t * .88) * L, r = (.24 + .12 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * W;
        haut.push(ell(0, hb + r * .8, z, r, r * .8, .1 * L * (art === "egel" ? 1.1 : 1)));
        if (art === "raupe" && i > 0 && i < n - 1) for (const s of [-1, 1]) chitin.push(ell(s * r * .8, hb + .05 * W, z, .05 * W, .05 * W, .04 * L, undefined, false)); }
      if (art === "raupe") for (let i = 1; i < n - 1; i++) leucht.push(rohr([[-.3 * W, hb + .5 * W, (-.44 + i / (n - 1) * .88) * L], [0, hb + .66 * W, (-.44 + i / (n - 1) * .88) * L], [.3 * W, hb + .5 * W, (-.44 + i / (n - 1) * .88) * L]], .014 * W, 4));
      if (art === "egel") leucht.push(ell(0, hb + .3 * W, -.47 * L, .14 * W, .14 * W, .04 * L));
      break; }
    case "schnecke":
      hb = .02 * W; haut.push(ell(0, hb + .1 * W, 0, .3 * W, .12 * W, .5 * L)); haut.push(ell(0, hb + .4 * W, .14 * L, .34 * W, .32 * W, .28 * L));
      // Gehäusespirale auf beiden Flanken (3 Windungen, nach innen kleiner), Kante dunkel
      for (const sx of [-1, 1]) { const pf = []; for (let k = 0; k <= 60; k++) { const t = k / 60 * 3, w = t * Math.PI * 2, rr = .95 * (1 - t / 3.4);
          const y = hb + .4 * W + Math.sin(w) * rr * .32 * W, z = .14 * L + Math.cos(w) * rr * .28 * L, xr = Math.sqrt(Math.max(0, 1 - rr * rr)); pf.push([sx * (xr * .34 + .012) * W, y, z]); }
        schale.push(rohr(pf, .014 * W, 5)); }
      for (const s of [-1, 1]) { chitin.push(rohr([[s * .08 * W, hb + .14 * W, -.42 * L], [s * .14 * W, hb + .36 * W, -.52 * L]], .015 * W, 5)); leucht.push(ell(s * .14 * W, hb + .37 * W, -.52 * L, .03 * W, .03 * W, .03 * W, undefined, false)); }
      break;
    case "motte": case "libelle": {
      hb = .14 * W; const lib = art === "libelle";
      haut.push(ell(0, hb + .12 * W, .2 * L, (lib ? .08 : .14) * W, (lib ? .08 : .13) * W, (lib ? .5 : .32) * L), ell(0, hb + .13 * W, -.18 * L, (lib ? .11 : .17) * W, .14 * W, .13 * L), ell(0, hb + .12 * W, -.34 * L, (lib ? .14 : .12) * W, .11 * W, .08 * L));
      if (!lib) fuehler(-.38 * L, hb + .18 * W, .32, .4, .016);
      sechs([-.24, -.17, -.1], .4, .016, .08);
      for (const [z, lang, breit] of lib ? [[-.16, 1.05, .16], [-.06, .95, .15]] : [[-.17, .95, .5], [-.02, .7, .36]]) for (const s of [-1, 1]) fluegel.push({ x: s * .08 * W, z: z * L, y: hb + .2 * W, s, geo: fluegelGeo(s, lang * W, breit * L, breit * L * .2) });
      break; }
    case "wespe":
      hb = .18 * W; haut.push(ell(0, hb + .12 * W, .22 * L, .28 * W, .22 * W, .26 * L), ell(0, hb + .13 * W, -.13 * L, .26 * W, .2 * W, .14 * L), ell(0, hb + .11 * W, -.32 * L, .22 * W, .16 * W, .09 * L));
      chitin.push(kegel([0, hb + .1 * W, .46 * L], [0, hb + .05 * W, .58 * L], .03 * W, 6)); fuehler(-.38 * L, hb + .16 * W, .32, .3);
      sechs([-.18, -.1, -.02], .65, .026, .12);
      for (const [z, lang, breit] of [[-.15, .95, .3], [-.06, .7, .22]]) for (const s of [-1, 1]) fluegel.push({ x: s * .1 * W, z: z * L, y: hb + .3 * W, s, geo: fluegelGeo(s, lang * W, breit * L, breit * L * .35) });
      break;
    case "koenigin":
      hb = .18 * W; haut.push(ell(0, hb + .26 * W, .24 * L, .5 * W, .38 * W, .3 * L), ell(0, hb + .12 * W, -.12 * L, .2 * W, .15 * W, .14 * L), ell(0, hb + .12 * W, -.34 * L, .26 * W, .18 * W, .11 * L), ell(0, hb + .12 * W, -.03 * L, .08 * W, .07 * W, .04 * L));
      for (const s of [-1, 1]) chitin.push(kegel([s * .1 * W, hb + .09 * W, -.42 * L], [s * .02 * W, hb + .07 * W, -.55 * L], .05 * W, 7));
      fuehler(-.42 * L, hb + .18 * W, .4, .35, .014); sechs([-.16, -.08, 0], .75, .03, .1); break;
    case "wasserlaeufer":
      hb = .3 * W; haut.push(ell(0, hb + .05 * W, .05 * L, .16 * W, .1 * W, .44 * L), ell(0, hb + .05 * W, -.38 * L, .12 * W, .09 * W, .1 * L));
      fuehler(-.46 * L, hb + .06 * W, .3, .3, .012);
      for (const [z, len, w] of [[-.28, .5, .9], [-.05, 1.5, .25], [.05, 1.6, -.6]]) for (const s of [-1, 1]) beine.push({ x: s * .08 * W, z: z * L, s, w, len: len * W, d: .02 * W, knie: 1.8, grp: (z < 0) === (s > 0) ? 0 : 1 });
      break;
    case "skorpion": {
      hb = .1 * W; haut.push(ell(0, hb + .1 * W, -.12 * L, .4 * W, .17 * W, .28 * L));
      let p = [0, hb + .12 * W, .14 * L];
      for (let i = 0; i < 6; i++) { const t = (i + 1) / 6, q = [0, hb + (.12 + Math.sin(t * 2.4) * .6) * W, (.14 + Math.sin(t * 1.6) * .32 - t * t * .1) * L], r = (.11 - i * .012) * W;
        haut.push(ell(...q, r, r, r * 1.1)); p = q; }
      chitin.push(kegel(p, [0, p[1] - .1 * W, p[2] - .16 * L], .05 * W, 8));
      for (const s of [-1, 1]) { const a = [s * .18 * W, hb + .08 * W, -.36 * L], b = [s * .34 * W, hb + .1 * W, -.55 * L];
        chitin.push(rohr([a, b], .04 * W), ell(s * .32 * W, hb + .1 * W, -.66 * L, .1 * W, .06 * W, .14 * L), kegel([s * .3 * W, hb + .1 * W, -.75 * L], [s * .26 * W, hb + .1 * W, -.86 * L], .04 * W, 6), kegel([s * .38 * W, hb + .1 * W, -.75 * L], [s * .33 * W, hb + .1 * W, -.85 * L], .03 * W, 6)); }
      acht([-.24, -.14, -.04, .06], .6, .03, .18);
      for (let i = 0; i < 5; i++) leucht.push(rohr([[-.3 * W, hb + .2 * W, (-.32 + i * .1) * L], [.3 * W, hb + .2 * W, (-.32 + i * .1) * L]], .01 * W, 4));
      break; }
    case "spinne":
      hb = .2 * W; haut.push(ell(0, hb + .12 * W, -.18 * L, .3 * W, .17 * W, .2 * L), ell(0, hb + .26 * W, .2 * L, .44 * W, .36 * W, .32 * L));
      for (let i = 0; i < 8; i++) leucht.push(ell((i % 4 - 1.5) * .06 * W, hb + .22 * W, -.36 * L - Math.floor(i / 4) * .03 * L, .025 * W, .025 * W, .02 * W, undefined, false));
      for (const s of [-1, 1]) chitin.push(kegel([s * .07 * W, hb + .06 * W, -.36 * L], [s * .05 * W, hb - .04 * W, -.44 * L], .035 * W, 6));
      acht([-.28, -.2, -.14, -.08], 1.15, .03, .18, 1.9); break;
    case "mantis": case "apex":
      hb = .2 * W; haut.push(ell(0, hb + .12 * W, .2 * L, .26 * W, .17 * W, .3 * L), ell(0, hb + .14 * W, -.16 * L, .1 * W, .09 * W, .18 * L));
      haut.push(T(Geo.kugel(1, 3, 2), [0, hb + .2 * W, -.38 * L], QX(.2), [.18 * W, .1 * W, .08 * L]));
      for (const s of [-1, 1]) { chitin.push(ell(s * .1 * W, hb + .23 * W, -.39 * L, .06 * W, .06 * W, .05 * L, undefined, false));
        chitin.push(rohr([[s * .06 * W, hb + .14 * W, -.26 * L], [s * .15 * W, hb + .36 * W, -.44 * L], [s * .12 * W, hb + .12 * W, -.5 * L], [s * .08 * W, hb + .26 * W, -.6 * L]], .03 * W, 6)); }
      fuehler(-.42 * L, hb + .26 * W, .3, .3, .01);
      for (const [z, w] of [[-.04, .15], [.04, -.65]]) for (const s of [-1, 1]) beine.push({ x: s * .08 * W, z: z * L, s, w, len: .8 * W, d: .022 * W, knie: 1.3, grp: (z < 0) === (s > 0) ? 0 : 1 });
      for (const [z, lang, breit] of art === "apex" ? [[.0, 1.0, .5], [.08, .8, .4]] : [[.06, .5, .25]]) for (const s of [-1, 1]) fluegel.push({ x: s * .08 * W, z: z * L, y: hb + .28 * W, s, geo: fluegelGeo(s, lang * W, breit * L, breit * L * .5), ruhe: art !== "apex" });
      break;
    case "marienkaefer": case "gluehwurm":
      hb = .14 * W; haut.push(ell(0, hb + .16 * W, .06 * L, .5 * W, .36 * W, .42 * L), ell(0, hb + .1 * W, -.33 * L, .3 * W, .14 * W, .12 * L));
      fuehler(-.4 * L, hb + .1 * W, .25, .25, .01); sechs([-.24, -.1, .04], .5, .028);
      if (art === "gluehwurm") { leucht.push(ell(0, hb + .14 * W, .36 * L, .3 * W, .16 * W, .14 * L)); for (const s of [-1, 1]) fluegel.push({ x: s * .1 * W, z: -.12 * L, y: hb + .3 * W, s, geo: fluegelGeo(s, .75 * W, .3 * L, .1 * L) }); }
      break;
    case "grashuepfer":
      hb = .16 * W; haut.push(ell(0, hb + .12 * W, .18 * L, .28 * W, .22 * W, .34 * L), ell(0, hb + .14 * W, -.14 * L, .26 * W, .2 * W, .14 * L), ell(0, hb + .14 * W, -.33 * L, .2 * W, .18 * W, .11 * L));
      fuehler(-.42 * L, hb + .2 * W, .7, .3, .008);
      for (const s of [-1, 1]) {   // kräftige gefaltete Sprungbeine
        chitin.push(rohr([[s * .14 * W, hb + .1 * W, .02 * L], [s * .38 * W, hb + .42 * W, .2 * L], [s * .3 * W, hb * .2, .48 * L]], .045 * W, 6), ell(s * .38 * W, hb + .42 * W, .2 * L, .05 * W, .05 * W, .05 * W, undefined, false));
      }
      for (const [z, w] of [[-.2, .7], [-.08, .1]]) for (const s of [-1, 1]) beine.push({ x: s * .12 * W, z: z * L, s, w, len: .5 * W, d: .024 * W, grp: (z < -.1) === (s > 0) ? 0 : 1 });
      break;
    case "muecke":
      hb = .45 * W; haut.push(ell(0, hb + .05 * W, .14 * L, .09 * W, .08 * W, .34 * L), ell(0, hb + .08 * W, -.18 * L, .13 * W, .12 * W, .12 * L), ell(0, hb + .07 * W, -.33 * L, .09 * W, .08 * W, .06 * L));
      chitin.push(rohr([[0, hb + .05 * W, -.38 * L], [0, hb - .02 * W, -.6 * L]], .01 * W, 4)); fuehler(-.36 * L, hb + .1 * W, .25, .2, .007);
      sechs([-.22, -.18, -.12], 1.0, .012, .05, [1.1, 0, -1.1]);
      for (const s of [-1, 1]) fluegel.push({ x: s * .06 * W, z: -.16 * L, y: hb + .12 * W, s, geo: fluegelGeo(s, .8 * W, .18 * L, .12 * L) });
      break;
    case "zikade":
      hb = .16 * W; haut.push(ell(0, hb + .16 * W, .12 * L, .36 * W, .26 * W, .34 * L), ell(0, hb + .14 * W, -.24 * L, .4 * W, .2 * W, .14 * L));
      for (const s of [-1, 1]) chitin.push(ell(s * .3 * W, hb + .16 * W, -.32 * L, .08 * W, .08 * W, .07 * L, undefined, false));
      sechs([-.2, -.1, 0], .5, .028);
      for (const s of [-1, 1]) fluegel.push({ x: s * .1 * W, z: -.1 * L, y: hb + .34 * W, s, geo: fluegelGeo(s, .9 * W, .38 * L, .2 * L), ruhe: true });
      break;
    case "ameise":
      hb = .2 * W; haut.push(ell(0, hb + .16 * W, .26 * L, .36 * W, .28 * W, .24 * L), ell(0, hb + .12 * W, -.1 * L, .18 * W, .14 * W, .16 * L), ell(0, hb + .13 * W, -.33 * L, .28 * W, .2 * W, .12 * L), ell(0, hb + .1 * W, .05 * L, .07 * W, .07 * W, .04 * L));
      for (const s of [-1, 1]) chitin.push(kegel([s * .12 * W, hb + .1 * W, -.42 * L], [s * .02 * W, hb + .08 * W, -.56 * L], .055 * W, 7));
      fuehler(-.42 * L, hb + .2 * W, .45, .4, .012); sechs([-.16, -.08, 0], .8, .026, .1); break;
    case "tausendfuessler": {
      hb = .05 * W; const n = 11;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), z = (-.46 + t * .92) * L, r = (i === 0 ? .32 : .36 - t * .12) * W;
        haut.push(ell(0, hb + r * .45, z, r, r * .45, .052 * L));
        if (i > 0) for (const s of [-1, 1]) chitin.push(rohr([[s * r * .8, hb + r * .3, z], [s * (r + .22 * W), hb + r * .35, z + .01 * L], [s * (r + .32 * W), 0, z + .03 * L]], .012 * W, 4));
      }
      for (const s of [-1, 1]) chitin.push(kegel([s * .1 * W, hb + .08 * W, -.48 * L], [s * .04 * W, hb + .05 * W, -.58 * L], .04 * W, 6));
      fuehler(-.48 * L, hb + .1 * W, .3, .4, .01);
      break; }
    case "drohne":
      hb = .3 * W; haut.push(ell(0, hb + .1 * W, .1 * L, .26 * W, .18 * W, .32 * L), ell(0, hb + .1 * W, -.24 * L, .22 * W, .16 * W, .14 * L));
      leucht.push(ell(0, hb + .14 * W, -.36 * L, .12 * W, .08 * W, .05 * L));
      for (const [x, z] of [[-.42, -.22], [.42, -.22], [-.42, .26], [.42, .26]]) {
        chitin.push(rohr([[x * .3 * W, hb + .1 * W, z * .6 * L], [x * W, hb + .16 * W, z * L]], .022 * W, 5), T(Geo.zylinder(.05 * W, .05 * W, .06 * W, 10), [x * W, hb + .16 * W, z * L]));
        rotoren.push({ x: x * W, y: hb + .2 * W, z: z * L, r: .3 * W });
      }
      sechs([-.2, -.08, .06], .35, .016, .12);
      break;
    default:
      kaeferKoerper(); sechs([-.22, -.1, .04], .6, .03);
  }
  return { haut, chitin, leucht, schale, beine, fluegel, rotoren, hb };
}

const CACHE = new Map();
function typBauen(typ, tex, def) {
  if (CACHE.has(typ)) return CACHE.get(typ);
  const m = spriteMasse(tex), asp = (tex && tex.hoehe && tex.breite) ? tex.hoehe / tex.breite : 1;
  const art = ART[typ] || "kaefer";
  const schmal = art === "schnecke" ? .6 : ["raupe", "egel"].includes(art) ? .9 : ["motte", "libelle", "wasserlaeufer", "spinne", "mantis", "apex"].includes(art) ? .32 : ["spore", "milbe", "zecke"].includes(art) ? .62 : .5;
  const W = Math.max(.2, m.bw * schmal), L = Math.max(.3, m.bh * asp * (["raupe", "egel", "schnecke"].includes(art) ? .95 : .78));
  const p = bauplan(art, W, L);
  if (CYBER.has(typ)) {
    // Cyberbugs: Panzerplatten auf dem Rücken, Leuchtdioden-Reihe, Kabelstränge, Sensorauge
    const hb = p.hb;
    for (let i = 0; i < 4; i++) p.chitin.push(T(Geo.kasten(.42 * W, .03 * W, .1 * L), [0, hb + (.36 - i * .02) * W, (-.06 + i * .12) * L], QX(-.12 + i * .08)));
    for (let i = 0; i < 5; i++) p.leucht.push(ell(.18 * W * (i % 2 ? 1 : -1), hb + .3 * W, (-.1 + i * .08) * L, .025 * W, .02 * W, .025 * W, undefined, false));
    for (const s of [-1, 1]) p.chitin.push(rohr([[s * .12 * W, hb + .3 * W, -.2 * L], [s * .26 * W, hb + .22 * W, .05 * L], [s * .2 * W, hb + .26 * W, .3 * L]], .014 * W, 5));
    p.leucht.push(ell(0, hb + .16 * W, -.44 * L, .06 * W, .05 * W, .03 * W, undefined, false));
  }
  const haut = Geo.zusammenfuegen(p.haut);
  // Haut-UV: Draufsicht-Projektion wie das Sprite (Modellmitte = Mitte des Umrissrechtecks, Kopf -z = Bild oben)
  // Flanken und Unterseite tasten weiter innen ab (sonst Streifen aus Bildrand, Beinen und Hintergrund)
  for (let i = 0, j = 0; i < haut.punkte.length; i += 3, j += 2) { const f = .78 + .22 * Math.max(0, haut.normalen[i + 1]); haut.uv[j] = m.bu + haut.punkte[i] * f; haut.uv[j + 1] = m.bv + haut.punkte[i + 2] / asp * f; }
  const chitinFarbe = m.farbe.map((v) => Math.min(.12, v * .45) + .015);
  const leuchtFarbe = LEUCHT[typ] || null;
  const t = {
    art, hb: p.hb, W, L,
    haut: new Puffergeometrie(haut),
    chitin: p.chitin.length ? new Puffergeometrie(Geo.zusammenfuegen(p.chitin)) : null,
    schale: p.schale.length ? new Puffergeometrie(Geo.zusammenfuegen(p.schale)) : null,
    schaleMat: new Material("physikalisch", { farbe: m.farbe.map((v) => Math.min(.8, v * 1.6 + .05)), rauheit: .3, metall: .05, kante: [.2, .18, .15], kante_exp: 3 }),
    leucht: p.leucht.length ? new Puffergeometrie(Geo.zusammenfuegen(p.leucht)) : null,
    beine: p.beine.map((b) => ({ ...b, geo: new Puffergeometrie(beinGeo(b.s, b.len, p.hb, b.d, b.knie || 1)) })),
    fluegel: p.fluegel.map((f) => ({ ...f, geo: new Puffergeometrie(f.geo) })),
    chitinMat: CYBER.has(typ) ? new Material("physikalisch", { farbe: [.35, .37, .4], metall: .95, rauheit: .28 }) : new Material("physikalisch", { farbe: chitinFarbe, metall: .25, rauheit: .32, kante: [.08, .09, .1], kante_exp: 3 }),
    rotoren: p.rotoren, cyber: CYBER.has(typ),
    rotorGeo: p.rotoren.length ? new Puffergeometrie(Geo.zusammenfuegen([Geo.kasten(p.rotoren[0].r * 2, .004, .05 * W), Geo.kasten(.05 * W, .004, p.rotoren[0].r * 2)])) : null,
    rotorMat: new Material("physikalisch", { farbe: [.2, .22, .25, .45], metall: .6, rauheit: .4, transparent: true, doppelseitig: true }),
    leuchtMat: new Material("physikalisch", { farbe: leuchtFarbe ? leuchtFarbe.map((v) => v * .3) : [.2, .2, .2], emission: leuchtFarbe || [0, 0, 0], rauheit: .3 }),
    fluegelMat: new Material("physikalisch", { farbe: [...m.farbe.map((v) => Math.min(.5, v * 1.2 + .06)), art === "motte" ? .6 : .26], rauheit: .2, metall: .1, transparent: true, doppelseitig: true, kante: (leuchtFarbe || [.75, .85, 1]).map((v) => v * .35), kante_exp: 2.5 }),
    tex
  };
  CACHE.set(typ, t);
  return t;
}

/** Ein Gegner als Knotengruppe; Rückgabe mit Zustand für insektAnimieren. */
export function insektBauen(typ, tex, def) {
  const t = typBauen(typ, tex, def);
  const wurzel = new G.Gruppe("gegner-" + typ), koerper = new G.Gruppe("koerper");
  wurzel.anhaengen(koerper);
  // Haut mit Relief aus dem Foto (Bump), Glanz je nach Art (Chitin, Metall), Kantenlicht für die Silhouette
  const hautMat = new Material("physikalisch", { farbe: [1.12, 1.12, 1.12, 1], metall: t.cyber ? .7 : .12, rauheit: t.cyber ? .3 : .36, karten: { grund: t.tex }, relief_karte: true, tri_skala: .012 * t.W / .5, relief: 1.4, kante: [.1, .11, .12], kante_exp: 3.5 });
  const haut = new G.Netz(t.haut, hautMat, "haut"); haut.schattenWerfen = true; haut.schattenEmpfangen = true;
  koerper.anhaengen(haut);
  if (t.chitin) { const c = new G.Netz(t.chitin, t.chitinMat, "chitin"); koerper.anhaengen(c); }   // Schatten nur vom Körper (Füllrate/Zeichenaufrufe)
  if (t.schale) { const c = new G.Netz(t.schale, t.schaleMat, "schale"); koerper.anhaengen(c); }
  if (t.leucht) koerper.anhaengen(new G.Netz(t.leucht, t.leuchtMat, "leucht"));
  const beine = t.beine.map((b) => { const g = new G.Gruppe("bein"); g.verschiebung = [b.x, t.hb, b.z]; const n = new G.Netz(b.geo, t.chitinMat, "beinnetz"); g.anhaengen(n); wurzel.anhaengen(g); return { g, b }; });
  const fluegel = t.fluegel.map((f) => { const g = new G.Gruppe("fluegel"); g.verschiebung = [f.x, f.y, f.z]; g.anhaengen(new G.Netz(f.geo, t.fluegelMat, "fluegelnetz")); koerper.anhaengen(g); return { g, f }; });
  const rotoren = (t.rotoren || []).map((r) => { const g = new G.Gruppe("rotor"); g.verschiebung = [r.x, r.y, r.z]; g.anhaengen(new G.Netz(t.rotorGeo, t.rotorMat, "rotornetz")); koerper.anhaengen(g); return g; });
  return { wurzel, koerper, hautMat, beine, fluegel, rotoren, t, heading: null };
}

/** Pose je Bild: Laufzyklus (Dreifußgang), Körperwippen, Flügelschlag, Rotoren, Kriechwelle, Springen, Eingraben; Treffer-Zucken;
 *  Sterben je Art (e.fxArt aus gegnerfx.js): blut umkippen und Beine anziehen, mech zur Seite kippen und zucken, glut zu Asche schrumpfen,
 *  kristall zerspringen, schleim zerfließen, schatten aufsteigen und verblassen, neon aufblitzen, sporen aufblähen und zerplatzen. */
export function insektAnimieren(ins, e, zeit) {
  const t = ins.t, ph = e.phase * (e.speed / 9) * 1.6;
  const tot = e.alive ? 0 : 1 - Math.max(0, Math.min(1, e.dying / (e.dyingMax || .45)));
  const art = e.alive ? null : (e.fxArt || "blut");
  const kriecht = ["raupe", "egel", "schnecke", "tausendfuessler"].includes(t.art);
  const steif = art && art !== "blut" ? 1 : tot;      // Beine erstarren sofort (außer beim Umkippen)
  for (const { g, b } of ins.beine) {
    const p = ph + (b.grp ? Math.PI : 0), schwung = Math.sin(p) * .38, heben = Math.max(0, Math.cos(p)) * .32;
    const anziehen = art === "blut" ? tot * 1.1 : art === "mech" ? Math.sin(zeit * 40 + b.z * 30) * .15 * (1 - tot) : 0;
    g.drehung = R.q_mal(QY(b.s * b.w + schwung * (1 - steif)), QZ(b.s * (heben * (1 - steif) + anziehen)));
    g.sichtbar = !(art === "schleim" && tot > .3) && !(art === "kristall" && tot > .2);
  }
  const flatter = t.art === "libelle" || t.art === "wespe" || t.art === "muecke" ? 38 : t.art === "apex" ? 14 : 11;
  for (const { g, f } of ins.fluegel) {
    const ruht = f.ruhe && !e.def.fly, a = ruht ? -.08 : (e.alive ? Math.sin(zeit * flatter + (f.z > 0 ? .7 : 0)) * .65 + .15 : .9 * (1 - tot));
    g.drehung = ruht ? R.q_mal(QZ(f.s * a), QY(f.s * -1.1)) : QZ(f.s * a);
  }
  for (const r of ins.rotoren || []) r.drehung = QY(zeit * (e.alive ? 60 : 60 * (1 - tot)) + r.verschiebung[0] * 9);
  // Lauf und Treffer
  const wipp = kriecht ? 0 : Math.abs(Math.sin(ph)) * .012, roll = kriecht ? 0 : Math.sin(ph) * .04;
  const tr = (e.treffer || 0) / .16, zuck = tr * tr;
  let sk = kriecht ? [1 - Math.sin(ph * .8) * .05, 1 + Math.sin(ph * .8) * .04, 1 + Math.sin(ph * .8) * .09] : [1, 1, 1];
  sk = [sk[0] * (1 + zuck * .12), sk[1] * (1 - zuck * .18), sk[2] * (1 + zuck * .08)];
  let pos = [0, wipp + (e.sprung > 0 ? Math.sin((1 - e.sprung / .45) * Math.PI) * .5 * t.W : 0), zuck * .03 * t.L];
  if (e.biss > 0) { pos[2] -= Math.sin(e.biss / .25 * Math.PI) * .22 * t.L; pos[1] -= Math.sin(e.biss / .25 * Math.PI) * .04 * t.W; }   // Biss: Ausfallschritt nach vorn
  let dreh = R.q_mal(QZ(roll), QX(Math.sin(ph * 2) * .02 - zuck * .25 - (e.sprung > 0 ? .25 : 0)));
  if (e.unter > 0) pos[1] -= Math.min(1, (2.2 - e.unter) * 3, e.unter * 3) * (t.hb + .5 * t.W);      // eingraben: versinkt, taucht wieder auf
  // Sterben je Art
  if (art) {
    const q = tot;
    switch (art) {
      case "blut": dreh = QZ(q * Math.PI); pos = [0, q * (t.hb + .25 * t.W), 0]; break;
      case "mech": { const k = Math.min(1, q * 2.2); dreh = R.q_mal(QZ(k * 1.45), QX(Math.sin(zeit * 50) * .04 * (1 - q))); pos = [k * .2 * t.W, -q * .1 * t.W, 0]; sk = [1, 1 - q * .25, 1]; break; }
      case "glut": { const k = 1 - q * .85; sk = [k, k * k, k]; pos = [0, -q * .05, 0]; break; }
      case "kristall": { const k = Math.max(.001, 1 - q * 1.6); sk = [k * (1 + q), k, k * (1 + q)]; break; }
      case "schleim": sk = [1 + q * .7, Math.max(.05, 1 - q * .95), 1 + q * .5]; break;
      case "schatten": sk = [1 + q * .3, 1 + q * .3, 1 + q * .3]; pos = [0, q * .6 * t.W, 0]; break;
      case "neon": { const k = q < .3 ? 1 + q * 1.2 : Math.max(.001, 1.36 * (1 - (q - .3) / .7)); sk = [k, k, k]; break; }
      case "sporen": { const k = q < .7 ? 1 + q * .6 : Math.max(.001, 1.42 * (1 - (q - .7) / .3)); sk = [k, k * 1.1, k]; break; }
    }
  }
  ins.koerper.verschiebung = pos; ins.koerper.skalierung = sk; ins.koerper.drehung = dreh;
  for (const { g } of ins.beine) if (art === "glut" || art === "neon" || art === "sporen") g.skalierung = [sk[0], sk[1], sk[2]]; else g.skalierung = [1, 1, 1];
}

/** Hautfarbe je Bild: Leuchten (Treffer, Brand, Gift, Verlangsamung), Transparenz (Phase, Tarnung, Verblassen), Verkohlen beim Glut-Tod. */
export function insektFarbe(ins, emission, alpha, e) {
  const m = ins.hautMat, art = e && !e.alive ? (e.fxArt || "blut") : null, q = e && !e.alive ? 1 - Math.max(0, Math.min(1, e.dying / (e.dyingMax || .45))) : 0;
  let f = 1.12, em = emission;
  if (art === "glut") { f = 1.12 * (1 - q * .85); em = [em[0] + (1 - q) * 1.2, em[1] + (1 - q) * .35, em[2]]; }
  if (art === "mech") { const fl = Math.random() < .3 * (1 - q) ? .8 : 0; em = [em[0] + fl, em[1] + fl * .8, em[2] + fl * .6]; f = 1.12 * (1 - q * .5); }
  if (art === "kristall" || art === "neon") em = [em[0] + (1 - q) * 1.5, em[1] + (1 - q) * 1.5, em[2] + (1 - q) * 1.6];
  let a = alpha;
  if (art === "schatten" || art === "sporen") a *= Math.max(0, 1 - q * 1.1);
  if (e && e.getarnt > 0) a *= .22;
  m.emission = em; m.farbe = [f, f, f, a];
  const tr = a < .999; if (m.transparent !== tr) m.transparent = tr;
}

/** Typdaten für die Instanz-Schar (schar3d.js): Geometrien, Materialien, Maße. */
export function insektTyp(typ, tex, def) { return typBauen(typ, tex, def); }

/** Pose lebender Gegner als Daten (für Instanzen, ohne Knoten): wie insektAnimieren ohne Sterben. */
export function insektPoseLebend(t, e, zeit) {
  const ph = e.phase * (e.speed / 9) * 1.6;
  const kriecht = ["raupe", "egel", "schnecke", "tausendfuessler"].includes(t.art);
  const beine = t.beine.map((b) => {
    const p = ph + (b.grp ? Math.PI : 0), schwung = Math.sin(p) * .38, heben = Math.max(0, Math.cos(p)) * .32;
    return R.q_mal(QY(b.s * b.w + schwung), QZ(b.s * heben));
  });
  const flatter = t.art === "libelle" || t.art === "wespe" || t.art === "muecke" ? 38 : t.art === "apex" ? 14 : 11;
  const fluegel = t.fluegel.map((f) => { const ruht = f.ruhe && !e.def.fly, a = ruht ? -.08 : Math.sin(zeit * flatter + (f.z > 0 ? .7 : 0) + e.id) * .65 + .15; return ruht ? R.q_mal(QZ(f.s * a), QY(f.s * -1.1)) : QZ(f.s * a); });
  const rotoren = (t.rotoren || []).map((r) => QY(zeit * 60 + r.x * 9));
  const wipp = kriecht ? 0 : Math.abs(Math.sin(ph)) * .012, roll = kriecht ? 0 : Math.sin(ph) * .04;
  const tr = (e.treffer || 0) / .16, zuck = tr * tr;
  let sk = kriecht ? [1 - Math.sin(ph * .8) * .05, 1 + Math.sin(ph * .8) * .04, 1 + Math.sin(ph * .8) * .09] : [1, 1, 1];
  sk = [sk[0] * (1 + zuck * .12), sk[1] * (1 - zuck * .18), sk[2] * (1 + zuck * .08)];
  const pos = [0, wipp + (e.sprung > 0 ? Math.sin((1 - e.sprung / .45) * Math.PI) * .5 * t.W : 0), zuck * .03 * t.L];
  if (e.biss > 0) { pos[2] -= Math.sin(e.biss / .25 * Math.PI) * .22 * t.L; pos[1] -= Math.sin(e.biss / .25 * Math.PI) * .04 * t.W; }
  const dreh = R.q_mal(QZ(roll), QX(Math.sin(ph * 2) * .02 - zuck * .25 - (e.sprung > 0 ? .25 : 0)));
  if (e.unter > 0) pos[1] -= Math.min(1, (2.2 - e.unter) * 3, e.unter * 3) * (t.hb + .5 * t.W);
  return { pos, dreh, sk, beine, fluegel, rotoren };
}
