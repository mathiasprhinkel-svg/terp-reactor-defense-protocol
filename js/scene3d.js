/* InfernoHarvest TD -- 2,5D/3D-Darstellung mit der Zenith-Web3D-Engine (WebGL2).
   Gelände: Höhenfeld des Levels als Netz (Kai-Image-Bodentextur gekachelt, Eckfarben für Wegränder, Hänge, Höhe), Wege als Bänder mit weichen
   Rändern, Wasser oder Lava, Bäume als gekreuzte Flächen (Instanzen, Alphamaske, Schatten), Felsen als verformte Polyeder.
   Türme: 3D-Modelle mit drehbarem Kopf und Baustufen (towers3d.js). Gegner: Draufsicht-Sprites (Kai-Image) auf dem Gelände.
   Kamera: Fokuspunkt, Gierwinkel, Neigung, Abstand (links ziehen: Fokus verschieben, Mitteltaste ziehen: drehen, Rad: Zoom zum Zeiger).
   Logik in Kartenpunkten; Welt x = px / 40, z = py / 40, y = Geländehöhe + h / 40. */
import * as R from "./engine/raum.js";
import * as G from "./engine/graph.js";
import * as Geo from "./engine/geometrie.js";
import { Material, Puffergeometrie, Renderer, Textur, unterstuetzung } from "./engine/renderer.js";
import { S } from "./state.js";
import { BASE_W, BASE_H, EINHEIT, SIGNALS, ENEMY } from "./config.js";
import { currentChapter, kannBauen } from "./world.js";
import { hoeheBei, WEG_BREITE, wasserfallSperre } from "./level.js";
import { turmModell, turmAnimieren, turmTexturen } from "./towers3d.js";
import { insektBauen, insektAnimieren, insektFarbe } from "./insekten3d.js";
import { wetterStart, wetterAbgleich } from "./wetter.js";
import { AudioBus } from "./audio/bus.js";
import { scharAbgleich, SCHAR_AN } from "./schar3d.js";
import { truemmerStart, truemmerPruefen, truemmerAbgleich, truemmerLeeren, turmZerlegen } from "./truemmer3d.js";
import { clamp } from "./utils.js";

const E = EINHEIT;
const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const lin = (c) => hex(c).map((v) => R.srgb_zu_linear(v));
const QX = R.q_aus_achse([1, 0, 0], -Math.PI / 2);
const gh = (x, y) => (S.level ? hoeheBei(S.level, x, y) : 0);
const W = (x, y, h = 0) => [x / E, gh(x, y) + h / E, y / E];

let renderer, szene, kamera, leinwand;
const T = {};
let EBENE = null;
/** Gegnerkörper aus dem Sprite (Owner 30.11.2026: 'Gegner sehen flach aus'): Umriss aus dem Alphakanal, Höhe aus der Abstandskarte zum Rand
 *  (gewölbter Panzer, dünne Beine bleiben flach), feines Relief aus der Bildhelligkeit, flachere Unterseite. Ebene-Lage wie Geo.ebene (z = Höhe),
 *  UV = Draufsicht-Projektion des Sprites. Ein Körper je Gegnertyp (Cache). */
const KOERPER = new Map();
function koerperGeo(typ, tex) {
  if (KOERPER.has(typ)) return KOERPER.get(typ);
  const N = 52, bild = tex && tex.bild;   // 52er Raster: Umriss genau genug, Dreiecke je Gegner begrenzt (viele Gegner gleichzeitig)
  if (!bild) return null;
  const cv = document.createElement("canvas"); cv.width = cv.height = N;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(bild, 0, 0, N, N);
  let px; try { px = cx.getImageData(0, 0, N, N).data; } catch (e) { KOERPER.set(typ, null); return null; }
  const alpha = new Float32Array(N * N), hell = new Float32Array(N * N), dist = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { alpha[i] = px[i * 4 + 3] / 255; hell[i] = (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) / 255; dist[i] = alpha[i] > .35 ? 1e9 : 0; }
  // Abstand zum Rand (Chamfer 3-4, zwei Durchgänge)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (!dist[i]) continue; let d = dist[i];
    if (x > 0) d = Math.min(d, dist[i - 1] + 3); if (y > 0) d = Math.min(d, dist[i - N] + 3); if (x > 0 && y > 0) d = Math.min(d, dist[i - N - 1] + 4); if (x < N - 1 && y > 0) d = Math.min(d, dist[i - N + 1] + 4);
    if (x === 0 || y === 0) d = Math.min(d, 3); dist[i] = d; }
  for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) { const i = y * N + x; if (!dist[i]) continue; let d = dist[i];
    if (x < N - 1) d = Math.min(d, dist[i + 1] + 3); if (y < N - 1) d = Math.min(d, dist[i + N] + 3); if (x < N - 1 && y < N - 1) d = Math.min(d, dist[i + N + 1] + 4); if (x > 0 && y < N - 1) d = Math.min(d, dist[i + N - 1] + 4);
    if (x === N - 1 || y === N - 1) d = Math.min(d, 3); dist[i] = d; }
  let dmax = 1; for (let i = 0; i < N * N; i++) if (dist[i] > dmax) dmax = dist[i];
  const zelle = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? -1 : y * N + x;
  const ecke = (x, y, f) => { let s2 = 0, n = 0; for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const i = zelle(x + dx, y + dy); s2 += i < 0 ? 0 : f[i]; n++; } return s2 / n; };
  const H = .34, g = { punkte: [], normalen: [], uv: [], dreiecke: [] };
  const hoeheEcke = [];
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) {
    const d = ecke(x, y, dist) / dmax, a = ecke(x, y, alpha);
    hoeheEcke.push(d > 0 ? (Math.pow(d, .55) * H + (ecke(x, y, hell) - .4) * .025 * Math.min(1, d * 4)) * Math.min(1, a * 1.5) : 0);
  }
  for (const seite of [1, -1]) {
    const start = g.punkte.length / 3;
    for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) {
      const u = x / N, v = y / N, h = hoeheEcke[y * (N + 1) + x];
      g.punkte.push(u - .5, .5 - v, seite > 0 ? h : -h * .3); g.normalen.push(0, 0, seite); g.uv.push(u, v);
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (alpha[y * N + x] < .2) continue;
      const a2 = start + y * (N + 1) + x, b = a2 + 1, c = a2 + N + 1, d = c + 1;
      if (seite > 0) g.dreiecke.push(a2, c, b, c, d, b); else g.dreiecke.push(a2, b, c, c, b, d);
    }
  }
  const pg = new Puffergeometrie(Geo.normalen(g));
  KOERPER.set(typ, pg);
  return pg;
}
const AUFRECHT = new Set();   // seit 30.11.2026 alle Endgegner als 3D-Modelle mit Draufsicht-Haut
let gelaende = null, gelaendeMat, wasser = null, wegNetze = [], florNetze = [], reaktor, portale = [];
let baender, baenderGeo, flecken, fleckenGeo, schattenNetz, schattenGeo, bauGeo, bauNetz, teilchen = [];
let dornen, kugeln, granaten, geist = null, geistTyp = "";
const turmKnoten = new Map(), gegnerKnoten = new Map();
let nebelBasis = .006, wetterBlitz = 0, feinNetze = [];
let sonne, umgebung, reaktorLicht, blitzLichter = [], himmel = null;
let levelGebaut = null, versionGebaut = -1;
export const info = { ok: false, grund: "", renderer: "" };
// Fehlersuche und Leistungsmessung: ?ohne=gegner,effekte,fx,blick,gras,gelaende,schatten,nach
const OHNE = new Set(typeof location !== "undefined" ? (new URLSearchParams(location.search).get("ohne") || "").split(",") : []);
export let minimap = null;

// -- Texturen -----------------------------------------------------------------------------------------------------------------------------------
function leinwandTextur(b, h, malen, opt = {}) {
  const c = document.createElement("canvas");
  c.width = b; c.height = h;
  malen(c.getContext("2d"), b, h);
  const t = new Textur(c, { breite: b, hoehe: h, farbe: true, wiederholen: false, ...opt });
  t.bild = c;
  return t;
}
function weich(farbe = "#ffffff", kern = 0) {
  return leinwandTextur(128, 128, (g, b) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, farbe); r.addColorStop(kern, farbe); r.addColorStop(.45, farbe + "88"); r.addColorStop(1, farbe + "00");
    g.fillStyle = r; g.fillRect(0, 0, b, b);
  });
}
export function bildTextur(name, bild) {
  T[name] = new Textur(bild, { breite: bild.naturalWidth || bild.width, hoehe: bild.naturalHeight || bild.height, farbe: true, wiederholen: false });
  T[name].bild = bild;
  return T[name];
}
export const textur = (name) => T[name] || null;
function zufall(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// -- Aufbau -------------------------------------------------------------------------------------------------------------------------------------
export function init(canvas) {
  const u = unterstuetzung();
  if (!u.webgl2) { info.grund = u.grund; return false; }
  leinwand = canvas;
  renderer = new Renderer(canvas, { antialias: true, meldung: (t) => console.warn(t) });
  renderer.ton = "aces";
  renderer.belichtung = 1.1;
  renderer.nachbearbeitung = { leuchten: { schwelle: 1.0, staerke: .75 }, vignette: .35 };
  renderer.nachMsaa = +(new URLSearchParams(location.search).get("msaa") ?? 2);   // 4-fach MSAA in Gleitkomma kostete in der Nahsicht 60 -> 5 Bilder/s
  info.renderer = renderer.kennung().renderer || "";
  szene = new G.Szene();
  truemmerStart(szene, (xw, zw) => gh(xw * E, zw * E));
  setTimeout(() => wetterStart(szene), 0);
  szene.hintergrund = [.02, .025, .03, 1];
  kamera = new G.Kamera("perspektive", { spanne: 42, nah: .3, fern: 400 });
  szene.anhaengen(kamera);
  sonne = new G.Licht("richtung", { richtung: [-.55, .72, .42], intensitaet: 2.0, farbe: [1, .94, .84] });
  sonne.schattenWerfen = true;
  sonne.schatten.groesse = 2048;
  sonne.schatten.weich = 2;
  umgebung = new G.Licht("halbkugel", { farbe: [.42, .5, .62], boden: [.1, .085, .06], intensitaet: .9 });
  szene.anhaengen(sonne, umgebung);
  // Himmelskuppel mit Verlauf (sichtbar beim Drehen und Neigen)
  { const g = Geo.kugel(320, 32, 16); const f = []; for (let i = 0; i < g.punkte.length; i += 3) { const t = Math.max(0, g.punkte[i + 1] / 320); f.push(.32 * (1 - t) + .08 * t, .38 * (1 - t) + .16 * t, .44 * (1 - t) + .32 * t, 1); } g.farben = f; himmel = new G.Netz(new Puffergeometrie(g), new Material("ohne_licht", { farbe: [1, 1, 1], eckfarben: true, doppelseitig: true, nebel: false, tiefe_schreiben: false, wolken: true }), "himmel"); himmel.reihenfolge = -50; himmel.aussortieren = false; szene.anhaengen(himmel); }
  reaktorLicht = new G.Licht("punkt", { farbe: [.5, 1, .55], intensitaet: 6, reichweite: 9 });
  szene.anhaengen(reaktorLicht);
  for (let i = 0; i < 4; i++) { const l = new G.Licht("punkt", { farbe: [1, .6, .2], intensitaet: 0, reichweite: 5 }); l.verschiebung = [0, -50, 0]; blitzLichter.push({ l, life: 0, max: 1 }); szene.anhaengen(l); }

  T.weiss = weich("#ffffff", .05);
  T.schatten = leinwandTextur(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(0,0,0,.75)"); r.addColorStop(.55, "rgba(0,0,0,.45)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  T.feld = leinwandTextur(64, 64, (g) => { g.fillStyle = "#fff"; g.globalAlpha = .9; g.fillRect(4, 4, 56, 56); g.globalAlpha = 1; g.strokeStyle = "#fff"; g.lineWidth = 3; g.strokeRect(5, 5, 54, 54); });

  const dyn = (name, mat, reihe) => { const geo = new Puffergeometrie({ punkte: [0, -99, 0, 0, -99, 0, 0, -99, 0], farben: new Array(12).fill(0), uv: new Array(6).fill(0), dreiecke: [0, 1, 2] }); const n = new G.Netz(geo, mat, name); n.aussortieren = false; n.reihenfolge = reihe; szene.anhaengen(n); return [n, geo]; };
  [baender, baenderGeo] = dyn("baender", new Material("ohne_licht", { farbe: [1, 1, 1, 1], eckfarben: true, transparent: true, additiv: true, doppelseitig: true, tiefe_schreiben: false, karten: { grund: T.weiss } }), 20);
  [flecken, fleckenGeo] = dyn("flecken", new Material("ohne_licht", { farbe: [1, 1, 1, 1], eckfarben: true, transparent: true, doppelseitig: true, tiefe_schreiben: false, karten: { grund: T.weiss } }), -5);
  [schattenNetz, schattenGeo] = dyn("schatten", new Material("ohne_licht", { farbe: [1, 1, 1, 1], eckfarben: true, transparent: true, doppelseitig: true, tiefe_schreiben: false, karten: { grund: T.schatten } }), -4);
  [bauNetz, bauGeo] = dyn("bauplaetze", new Material("ohne_licht", { farbe: [1, 1, 1, 1], eckfarben: true, transparent: true, additiv: true, doppelseitig: true, tiefe_schreiben: false, karten: { grund: T.feld } }), -3);

  for (const [art, gr, add] of [["funke", 7, true], ["glut", 15, true], ["licht", 40, true], ["rauch", 38, false]]) {
    const geo = new Puffergeometrie({ punkte: [0, -99, 0], farben: [0, 0, 0, 0] });
    const n = new G.Punkte(geo, new Material("punkte", { farbe: [1, 1, 1, 1], eckfarben: true, weich: true, transparent: true, additiv: add, tiefe_schreiben: false, groesse: gr }), "teilchen-" + art);
    n.aussortieren = false; n.reihenfolge = add ? 30 : 25; n.basis = gr;
    teilchen.push({ art, n, geo });
    szene.anhaengen(n);
  }
  // Instanzen: Dornen (ROOT), Leuchtkugeln (Feuerball/Spore), Granaten (Mörser)
  dornen = new G.InstanzNetz(new Puffergeometrie(Geo.transformieren(Geo.kegel(.09, .9, 6), R.m_trs([0, .45, 0], [0, 0, 0, 1], [1, 1, 1]))), new Material("physikalisch", { farbe: [.22, .14, .07], rauheit: .8, kante: [.3, .9, .3], kante_exp: 2 }), 400, "dornen");
  dornen.aussortieren = false; dornen.schattenWerfen = true;
  kugeln = new G.InstanzNetz(new Puffergeometrie(Geo.kugel(1, 12, 8)), new Material("ohne_licht", { farbe: [1, 1, 1], emission: [1, 1, 1] }), 300, "kugeln");
  kugeln.aussortieren = false;
  granaten = new G.InstanzNetz(new Puffergeometrie(Geo.kapsel(.09, .16, 4, 10)), new Material("physikalisch", { farbe: [.08, .08, .07], metall: .8, rauheit: .4 }), 120, "granaten");
  granaten.aussortieren = false; granaten.schattenWerfen = true;
  szene.anhaengen(dornen, kugeln, granaten);

  reaktor = new G.Gruppe("reaktor");
  const rs = new G.Sprite(new Material("sprite", { farbe: [1, 1, 1, 1], transparent: true, groesse: 2.6, karten: { grund: T.weiss } }), "reaktor-sprite");
  rs.anker = [.5, .06];
  reaktor.sprite = rs;
  reaktor.ringe = [];
  for (let i = 0; i < 3; i++) {
    const r = new G.Netz(new Puffergeometrie(Geo.torus(1.05 + i * .28, .035, 48, 6)), new Material("ohne_licht", { farbe: [0, 0, 0], emission: i % 2 ? [3, 1.2, .3] : [.8, 3, 1] }), "reaktor-ring" + i);
    r.verschiebung = [0, .3 + i * .5, 0];
    reaktor.ringe.push(r);
    reaktor.anhaengen(r);
  }
  const plat = new G.Netz(new Puffergeometrie(Geo.drehkoerper([[0, 0], [1.6, 0], [1.5, .18], [1.2, .26], [0, .26]], 10)), new Material("physikalisch", { farbe: [.08, .09, .1], metall: .8, rauheit: .4 }));
  plat.schattenEmpfangen = true;
  reaktor.anhaengen(plat, rs);
  szene.anhaengen(reaktor);
  info.ok = true;
  return true;
}

export function spritesVerbinden() {
  for (const k in belagCache) delete belagCache[k];
  turmTexturen((name) => (T["b-" + name] ? belagTextur(name, S.level ? S.level.ch : { theme: "" }) : null));
  if (T.reactor) { reaktor.sprite.material.karten.grund = T.reactor; reaktor.sprite.material.geaendert(); }
  levelGebaut = null;
}

// -- Level aufbauen -----------------------------------------------------------------------------------------------------------------------------
function freigeben(n) { if (!n) return; n.loesen(); renderer.entsorgen(n); }

function bodenTextur(ch) {
  const b = T["g-" + ch.theme];
  if (b && b.bild) return new Textur(b.bild, { breite: b.breite, hoehe: b.hoehe, farbe: true, wiederholen: true, mipmaps: true });
  return leinwandTextur(256, 256, (g) => { const z = zufall(ch.id * 99); g.fillStyle = ch.ground[0]; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4000; i++) { g.globalAlpha = .3; g.fillStyle = z() < .5 ? ch.ground[1] : ch.ground[2]; g.fillRect(z() * 256, z() * 256, 2 + z() * 4, 2 + z() * 4); } }, { wiederholen: true, mipmaps: true });
}
function wegTextur(ch) {
  return leinwandTextur(256, 256, (g) => {
    const z = zufall(ch.id * 313 + 5);
    const grund = { chlorophyll: "#8a7050", ember: "#6e5a4a", glass: "#5e686c", bone: "#a08a66", neon: "#56685e", char: "#5a4a44", iron: "#6e6a66", umbra: "#62546a", molten: "#5a443a", singularity: "#585266", apex: "#8a8a78" }[ch.theme] || "#7a6448";
    g.fillStyle = grund; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = z(); g.globalAlpha = .2 + z() * .3; g.fillStyle = v < .35 ? "#2a2218" : v < .75 ? "#a08a6a" : "#c8b89a"; const r = .6 + z() * 2.6; g.beginPath(); g.ellipse(z() * 256, z() * 256, r, r * (.6 + z() * .5), z() * 3, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = .18; g.strokeStyle = "#000"; g.lineWidth = 7;
    for (const x of [78, 178]) { g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= 256; y += 16) g.lineTo(x + Math.sin(y * .05) * 4, y); g.stroke(); }
  }, { wiederholen: true, mipmaps: true });
}

// Beläge je Thema: [Grund, Flecken, dritter Belag (Mulden), abgenutzt am Weg, Fels (Hang), nass (Ufer, Senken)]
const BELAEGE = {
  chlorophyll: ["gras", "waldboden", "moos", "erde", "fels", "kies"],   // nass = Kiesgrund im Flussbett
  ember: ["asche", "erde", "grastrocken", "schotter", "felsdunkel", "basalt"],
  glass: ["moor", "kristall", "matsch", "kies", "felsdunkel", "sand"],
  bone: ["lehm", "sand", "grastrocken", "schotter", "fels", "kies"],
  neon: ["moos", "moor", "waldboden", "matsch", "felsdunkel", "kristall"],
  char: ["asche", "laub", "erde", "schotter", "felsdunkel", "basalt"],
  iron: ["schotter", "kies", "erde", "lehm", "fels", "matsch"],
  umbra: ["laub", "waldboden", "moos", "erde", "felsdunkel", "moor"],
  molten: ["asche", "schotter", "lehm", "erde", "felsdunkel", "basalt"],
  singularity: ["felsdunkel", "kristall", "kies", "asche", "fels", "sand"],
  apex: ["gras", "moos", "sand", "kies", "fels", "waldboden"]
};
const SKALA = { gras: 4.5, waldboden: 5, moos: 5, erde: 9, lehm: 9, kies: 5, schotter: 6, fels: 10, felsdunkel: 10, sand: 8, moor: 7, matsch: 7, laub: 5, asche: 7, basalt: 9, erdweg: 3.5, kristall: 6, grastrocken: 5 };
const HELL = { gras: 1, waldboden: 1, moos: .9, erde: .9, lehm: .55, kies: .6, schotter: .7, fels: .55, felsdunkel: 1, sand: .55, moor: 1, matsch: .9, laub: .9, asche: .38, basalt: 1, kristall: 1, grastrocken: .75 };
const belagCache = {};
function belagTextur(name, ch) {
  if (belagCache[name]) return belagCache[name];
  const eigen = T["b-" + name], b = eigen || T["g-" + ch.theme];
  if (!b || !b.bild) return null;
  const t = new Textur(b.bild, { breite: b.breite, hoehe: b.hoehe, farbe: true, wiederholen: true, mipmaps: true });
  if (eigen) belagCache[name] = t;   // Ersatz (Bodentextur des Themas) nie zwischenspeichern: sonst bleibt er nach dem Laden (Weg mit Laubmuster, 30.11.)
  return t;
}
function rausch2(saat) { const p = []; const z = zufall(saat); for (let i = 0; i < 512; i++) p.push(z()); return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, h = (a, b) => p[((a * 73856093) ^ (b * 19349663)) & 511], u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v; }; }

function gelaendeBauen(L) {
  const ch = L.ch, nx = L.nx, ny = L.ny, z = L.zelle;
  const n = nx * ny;
  const punkte = new Float32Array(n * 3), normalen = new Float32Array(n * 3), uv = new Float32Array(n * 2), farben = new Float32Array(n * 4);
  const r1 = rausch2(ch.id * 11 + 1), r2 = rausch2(ch.id * 11 + 2), r3 = rausch2(ch.id * 11 + 3);
  const fbm = (r, x, y) => r(x, y) * .55 + r(x * 2.1, y * 2.1) * .3 + r(x * 4.3, y * 4.3) * .15;
  const wl = L.wasser !== null ? L.wasser : (L.lava ? -.9 : -99);
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = i * z - L.RAND_W, y = j * z - L.RAND_W, h = L.hoehe[k];
    punkte.set([x / E, h, y / E], k * 3);
    const hl = L.hoehe[j * nx + Math.max(0, i - 1)], hr = L.hoehe[j * nx + Math.min(nx - 1, i + 1)], hu = L.hoehe[Math.max(0, j - 1) * nx + i], hd = L.hoehe[Math.min(ny - 1, j + 1) * nx + i];
    const dx = (hr - hl) / (2 * z / E), dz = (hd - hu) / (2 * z / E), nl = Math.hypot(dx, 1, dz);
    normalen.set([-dx / nl, 1 / nl, -dz / nl], k * 3);
    const steil = Math.hypot(dx, dz);
    // Gewichte
    const fels = Math.max(sm(.38, .8, steil), sm(3.2, 5.5, h) * .8);
    // nass: Ufer und Senken; in den Glut-Themen ist der sechste Belag Basalt -- der Vulkankegel wird schwarz
    const vk = L.blick && L.blick.vulkan ? sm(L.blick.vulkan.r * .85, L.blick.vulkan.r * .35, Math.hypot(x - L.blick.vulkan.x, y - L.blick.vulkan.y)) : 0;
    const nass = Math.max(sm(wl + 1.1, wl + .25, h) * (1 - fels), vk);
    const weg = sm(WEG_BREITE * .5 + 90, WEG_BREITE * .5 + 5, L.wegNaehe[k]) * (1 - fels) * .9;
    const f1 = fbm(r1, x / 900, y / 900), f2 = fbm(r2, x / 420, y / 420), f3 = fbm(r3, x / 1500, y / 1500);
    const rest = Math.max(0, 1 - fels - nass - weg);
    const flecken = sm(.42, .62, f1) * rest, mulde = sm(.5, .72, f3 * .6 + f2 * .4) * (rest - flecken) * .9;
    const grund = Math.max(0, rest - flecken - mulde);
    farben.set([grund, flecken, mulde, weg], k * 4);
    uv.set([fels, nass], k * 2);
  }
  const dreiecke = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let o = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; dreiecke.set([a, c, b, b, c, d], o); o += 6; }
  const namen = BELAEGE[ch.theme] || BELAEGE.chlorophyll;
  const belaege = namen.map((nm) => belagTextur(nm, ch));
  if (belaege.every(Boolean) && !OHNE.has("gelaende")) {
    gelaendeMat = new Material("physikalisch", { farbe: [1, 1, 1], metall: 0, rauheit: .92, belaege, belag_skala: namen.map((nm) => SKALA[nm] || 5), belag_hell: namen.map((nm) => HELL[nm] ?? 1), relief: 1.4 });
  } else {
    gelaendeMat = new Material("lambert", { farbe: [.8, .8, .8], karten: { grund: bodenTextur(ch) } });
  }
  const netz = new G.Netz(new Puffergeometrie({ punkte, normalen, uv, farben, dreiecke }), gelaendeMat, "gelaende");
  netz.schattenEmpfangen = true;
  netz.schattenWerfen = true;
  netz.reihenfolge = -10;
  return netz;
}

function wegeBauen(L) {
  if (OHNE.has("weg")) return [];   // Prüfschalter ?ohne=weg
  const tex = belagTextur("erdweg", L.ch) || wegTextur(L.ch);
  const mat = new Material("lambert", { farbe: T["b-erdweg"] ? [.62, .58, .52, 1] : [1.35, 1.25, 1.1, 1], eckfarben: true, transparent: true, tiefe_schreiben: false, karten: { grund: tex } });
  const netze = [];
  const breiten = [-(WEG_BREITE / 2 + 22), -(WEG_BREITE / 2 - 12), WEG_BREITE / 2 - 12, WEG_BREITE / 2 + 22], alpha = [0, 1, 1, 0], vs = [0, .2, .8, 1];
  for (const s of L.strecken) {
    const pl = s.pl;
    let p = [], nrm = [], u = [], c = [], d = [];
    let laenge = 0, zeilen = 0;
    const abschliessen = () => {
      if (zeilen > 1) { const n = new G.Netz(new Puffergeometrie({ punkte: new Float32Array(p), normalen: new Float32Array(nrm), uv: new Float32Array(u), farben: new Float32Array(c), dreiecke: new Uint32Array(d) }), mat, "weg"); n.reihenfolge = -8; n.schattenEmpfangen = true; netze.push(n); }
      p = []; nrm = []; u = []; c = []; d = []; zeilen = 0;
    };
    for (let i = 0; i < pl.length; i++) {
      if (s.tunnel[i] || s.bruecke[i] === 2) { if (i) laenge += Math.hypot(pl[i].x - pl[i - 1].x, pl[i].y - pl[i - 1].y); abschliessen(); continue; }
      const a = pl[Math.max(0, i - 1)], b = pl[Math.min(pl.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
      if (i) laenge += Math.hypot(pl[i].x - pl[i - 1].x, pl[i].y - pl[i - 1].y);
      for (let k = 0; k < 4; k++) {
        const x = pl[i].x + nx * breiten[k], y = pl[i].y + ny * breiten[k];
        const hy = s.bruecke[i] ? s.h[i] + .36 : gh(x, y) + .1;
        p.push(x / E, hy, y / E); nrm.push(0, 1, 0); u.push(vs[k], laenge / E / 3); c.push(1, 1, 1, alpha[k] * .95);
      }
      if (zeilen) { const o = (zeilen - 1) * 4; for (let k = 0; k < 3; k++) d.push(o + k, o + k + 1, o + k + 4, o + k + 1, o + k + 5, o + k + 4); }   // Umlauf nach oben (doppelseitig zeigte die Rückseite mit Normale nach unten: schwarz)
      zeilen++;
    }
    abschliessen();
  }
  return netze;
}

function wasserBauen(L) {
  if (L.wasser === null && !L.lava) return null;
  const lava = L.lava;
  const h = lava ? -.9 : L.wasser;
  const mat = lava
    ? new Material("ohne_licht", { farbe: [2.2, 1.6, 1.2, 1], karten: { grund: leinwandTextur(512, 512, (g) => { const z = zufall(7); g.fillStyle = "#1a0d08"; g.fillRect(0, 0, 512, 512);
        // dunkle Kruste mit glühenden Rissen und Lachen
        for (let i = 0; i < 90; i++) { const x = z() * 512, y = z() * 512, r = 6 + z() * 26, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, "rgba(255,170,60,.9)"); gr.addColorStop(.5, "rgba(220,70,10,.6)"); gr.addColorStop(1, "rgba(60,10,0,0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
        for (let i = 0; i < 260; i++) { g.strokeStyle = z() < .4 ? "#ffb347" : "#e2440c"; g.globalAlpha = .55 + z() * .4; g.lineWidth = .8 + z() * 2.4; g.beginPath(); let x = z() * 512, y = z() * 512; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (z() - .5) * 40; y += (z() - .5) * 40; g.lineTo(x, y); } g.stroke(); } }, { wiederholen: true, mipmaps: true }) } })
    : wasserMaterial(L, wasserDaten(L));
  const B = (L.B + 2 * L.RAND_W) / E, H = (L.H + 2 * L.RAND_W) / E;
  const g = Geo.ebene(B, H, 1, 1);
  if (lava) g.uv = g.uv.map((v) => v * 22);
  const n = new G.Netz(new Puffergeometrie(g), mat, lava ? "lava" : "wasser");
  n.drehung = QX;
  n.verschiebung = [(L.B / 2) / E, h, (L.H / 2) / E];
  n.reihenfolge = -6;
  return n;
}

// Wasser (30.11.2026): Farbe der Tiefe (rgb, Deckkraft) und trübe Uferfarbe je Thema
const WASSER_FARBE = {
  glass: { farbe: [.04, .06, .035, .9], truebe: [.1, .1, .05] }, neon: { farbe: [.01, .06, .06, .86], truebe: [.02, .09, .07], emission: [0, .05, .045] },
  umbra: { farbe: [.02, .015, .03, .9], truebe: [.07, .055, .04] }, standard: { farbe: [.012, .045, .042, .72], truebe: [.13, .11, .06] }
};
function wasserMaterial(L, karte) {
  const f = WASSER_FARBE[L.ch.theme] || WASSER_FARBE.standard;
  return new Material("physikalisch", { farbe: f.farbe, spiegel: f.truebe, emission: f.emission || [0, 0, 0], metall: 0, rauheit: .9, transparent: true, wasser: true, karten: { grund: karte } });
}
/** Datenkarte über die ganze Wasserebene: R Tiefe/2 (Welteinheiten), GB Strömung (-1..1), A Schaum. Zeile j = Kartentiefe y (v wächst mit z). */
function wasserDaten(L) {
  const W = 512, Hh = Math.round(512 * (L.H + 2 * L.RAND_W) / (L.B + 2 * L.RAND_W)), d = new Uint8Array(W * Hh * 4);
  const segs = [];
  for (const f of (L.bauwerke ? L.bauwerke.fluesse : [])) for (let i = 0; i < f.pl.length - 1; i++) segs.push([f.pl[i], f.pl[i + 1]]);
  const wf = L.blick.wasserfall, P = wf && wf.kante !== undefined ? { x: wf.x + wf.dx * wf.aufprall, y: wf.y + wf.dy * wf.aufprall } : null;
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const x = -L.RAND_W + (i + .5) / W * (L.B + 2 * L.RAND_W), y = -L.RAND_W + (j + .5) / Hh * (L.H + 2 * L.RAND_W), o = (j * W + i) * 4;
    const t = L.wasser - hoeheBei(L, x, y);
    if (t <= 0) { d[o + 1] = d[o + 2] = 128; continue; }
    let fx = 0, fy = 0, bd = Infinity;
    for (const [a, b] of segs) { const vx = b.x - a.x, vy = b.y - a.y, c2 = vx * vx + vy * vy || 1, k = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / c2)), dd = Math.hypot(x - a.x - k * vx, y - a.y - k * vy); if (dd < bd) { bd = dd; const l = Math.sqrt(c2); fx = vx / l; fy = vy / l; } }
    const st = .12 + .7 * (1 - clamp((bd - 60) / 340, 0, 1));
    fx *= st; fy *= st;
    let schaum = 0;
    if (P) { const px = x - P.x, py = y - P.y, dp = Math.hypot(px, py) || 1, k = 1 - clamp((dp - 30) / 190, 0, 1); fx = fx * (1 - k) + px / dp * k * .9; fy = fy * (1 - k) + py / dp * k * .9; schaum = Math.pow(1 - clamp((dp - 15) / 120, 0, 1), 1.5); }
    d[o] = clamp(t / 2, 0, 1) * 255; d[o + 1] = (clamp(fx, -1, 1) * .5 + .5) * 255; d[o + 2] = (clamp(fy, -1, 1) * .5 + .5) * 255; d[o + 3] = schaum * 255;
  }
  return new Textur(d, { breite: W, hoehe: Hh, farbe: false, wiederholen: false, mipmaps: false });
}

// Vegetation je Thema: Arten und Farben
const FLORA = {
  chlorophyll: ["laub", "laub", "nadel"], ember: ["tot", "tot"], glass: ["kristall", "nadel"], bone: ["tot"], neon: ["pilz", "laub"],
  char: ["tot", "nadel"], iron: ["nadel", "tot"], umbra: ["pilz", "laub"], molten: ["tot"], singularity: ["kristall"], apex: ["pilz", "laub", "nadel"]
};
// Gebrochener Fels (Owner 30.11.: 'Keine runden Steine'): Ecken über zufällige Ebenen geschnitten -> flache Bruchflächen; quer < 1 legt die Ebenen
// eher senkrecht (Säulen/Nadeln); boden schneidet eine flache Standfläche. Rückgabe ungeteilt mit Flächennormalen.
function kantig(g, saat, schnitte = 12, tief = [.5, .85], quer = .8, boden = .4) {
  const z = zufall(saat), n7 = rausch2(saat + 3);
  let r = 0; for (let i = 0; i < g.punkte.length; i += 3) r = Math.max(r, Math.hypot(g.punkte[i], g.punkte[i + 1], g.punkte[i + 2]));
  const eb = [];
  for (let k = 0; k < schnitte; k++) { const n = [z() * 2 - 1, (z() * 2 - 1) * quer, z() * 2 - 1], l = Math.hypot(...n) || 1; eb.push([n.map((v) => v / l), r * (tief[0] + z() * (tief[1] - tief[0]))]); }
  if (boden) eb.push([[0, -1, 0], r * boden]);
  for (let i = 0; i < g.punkte.length; i += 3) {
    const v = [g.punkte[i], g.punkte[i + 1], g.punkte[i + 2]];
    for (let it = 0; it < 3; it++) for (const [n, d] of eb) { const sv = v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - d; if (sv > 0) { v[0] -= n[0] * sv; v[1] -= n[1] * sv; v[2] -= n[2] * sv; } }
    const f = 1 + (n7(v[0] / r * 4 + 9, v[2] / r * 4 + v[1] / r * 3) - .5) * .06;   // leicht aufgeraut (aus dem Ort: Naht bleibt geschlossen)
    g.punkte[i] = v[0] * f; g.punkte[i + 1] = v[1] * f; g.punkte[i + 2] = v[2] * f;
  }
  return Geo.normalen(Geo.ungeteilt(g));
}
function verbeult(g, saat, staerke) {
  const z = zufall(saat), n = new Map();
  const r = (x, y, zz) => { const k = `${Math.round(x * 97)},${Math.round(y * 97)},${Math.round(zz * 97)}`; if (!n.has(k)) n.set(k, 1 + (z() - .5) * staerke); return n.get(k); };
  for (let i = 0; i < g.punkte.length; i += 3) { const f = r(g.punkte[i], g.punkte[i + 1], g.punkte[i + 2]); g.punkte[i] *= f; g.punkte[i + 1] *= f; g.punkte[i + 2] *= f; }
  return Geo.normalen(g);
}
// Gemalte Laub-/Nadelbüschel mit Alpha (Owner 30.11.: Baumtexturen schlecht). Nadelzweig: u längs (Stamm -> Spitze), v quer.
const BUESCHEL = {};
function nadelZweigTextur() {
  return BUESCHEL.nadel || (BUESCHEL.nadel = leinwandTextur(512, 256, (g, b, h) => {
    const z = zufall(91), m = h / 2;
    const breite = (u) => Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15 + .04)), .65) * (1 - u * .3) * .47 * h;
    const nadel = (x, y, w, l, hell) => { g.strokeStyle = `hsl(${118 + z() * 22},${42 + z() * 18}%,${hell}%)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(w) * l, y + Math.sin(w) * l); g.stroke(); };
    g.lineCap = "round";
    // Seitenzweige mit Nadeln, dunkel innen, heller zu den Spitzen
    for (let x = 14; x < b * .96; x += 15 + z() * 6) for (const s of [-1, 1]) {
      const u = x / b, len = breite(u) * (.8 + z() * .3), ex = x + len * .62, ey = m + s * len;
      g.strokeStyle = "#3a2717"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x, m); g.lineTo(ex, ey); g.stroke();
      const wz = Math.atan2(ey - m, ex - x);
      for (let t = .08; t < 1.02; t += .07) {
        const px = x + (ex - x) * t, py = m + (ey - m) * t, l = 9 + z() * 7, hell = 17 + t * 18 + z() * 8 + (u > .8 ? 8 : 0);
        g.lineWidth = 1.6 + z() * .6;
        nadel(px, py, wz - .9 - z() * .3, l, hell); nadel(px, py, wz + .9 + z() * .3, l, hell); nadel(px, py, wz + (z() - .5) * .3, l * .8, hell + 4);
      }
    }
    for (let x = 6; x < b * .98; x += 5) { g.lineWidth = 1.7; const hl = 15 + z() * 10; nadel(x, m, -.8 - z() * .5, 10 + z() * 5, hl); nadel(x, m, .8 + z() * .5, 10 + z() * 5, hl); }
    g.strokeStyle = "#4a321e"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, m); g.lineTo(b * .95, m); g.stroke();
  }, { mipmaps: true }));
}
function laubBueschelTextur(herbst) {
  const k = herbst ? "laubrot" : "laub";
  return BUESCHEL[k] || (BUESCHEL[k] = leinwandTextur(512, 512, (g, b, h) => {
    const z = zufall(herbst ? 57 : 53), cx = b / 2, cy = h / 2;
    g.strokeStyle = "#3b2a1a"; g.lineCap = "round";
    for (let i = 0; i < 9; i++) { const w = z() * 6.28, r = b * (.25 + z() * .18); g.lineWidth = 3 - i * .15; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + Math.cos(w + .4) * r * .5, cy + Math.sin(w + .4) * r * .5, cx + Math.cos(w) * r, cy + Math.sin(w) * r); g.stroke(); }
    const blatt = [];
    for (let i = 0; i < 520; i++) { const r = Math.sqrt(z()) * b * .44, w = z() * 6.28; blatt.push([cx + Math.cos(w) * r, cy + Math.sin(w) * r, r / (b * .44), w]); }
    blatt.sort((a, c) => a[2] - c[2]);   // innen zuerst (dunkler), außen darüber
    for (const [x, y, rr, w] of blatt) {
      const l = 20 + z() * 18, br = l * (.36 + z() * .12), a = w + (z() - .5) * 1.4 + Math.PI / 2;
      const hell = 27 + rr * 24 + z() * 12 - (y > cy ? 5 : 0) * rr;
      g.fillStyle = herbst ? `hsl(${12 + z() * 30},${62 + z() * 20}%,${hell + 8}%)` : `hsl(${78 + z() * 36},${46 + z() * 22}%,${hell}%)`;
      g.save(); g.translate(x, y); g.rotate(a);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(br, -l * .45, 0, -l); g.quadraticCurveTo(-br, -l * .45, 0, 0); g.fill();
      g.strokeStyle = `rgba(255,255,220,${.08 + rr * .1})`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -2); g.lineTo(0, -l * .85); g.stroke();
      g.restore();
    }
  }, { mipmaps: true }));
}
// Karte als Streifen (2 Abschnitte, gebogen): p0 Ansatz, pm Mitte, p1 Spitze, s halbe Breite quer; Normalen kugelig um c, etwas nach oben
function karteStreifen(g, p0, pm, p1, s, c) {
  const b = g.punkte.length / 3, ecken = [[p0, -1, 0], [p0, 1, 0], [pm, -1, .5], [pm, 1, .5], [p1, -1, 1], [p1, 1, 1]];
  for (const [p, sg, u] of ecken) {
    const q = [p[0] + s[0] * sg, p[1] + s[1] * sg, p[2] + s[2] * sg];
    let n = [q[0] - c[0], (q[1] - c[1]) * .8 + .45, q[2] - c[2]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
    g.punkte.push(...q); g.normalen.push(...n); g.uv.push(u, sg < 0 ? 0 : 1);
  }
  g.dreiecke.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4);
}
function nadelKrone(saat, dichte = 1, gross = 1) {
  const z = zufall(saat), g = Geo.leer(), stufen = dichte < 1 ? 7 : 12, c = [0, 1.5, 0];
  for (let k = 0; k < stufen; k++) {
    const t = k / (stufen - 1), y = .42 + t * 2.2, L = .14 + .98 * Math.pow(1 - t, 1.05), n = Math.max(3, Math.round((L > .5 ? 7 : L > .28 ? 6 : 5) * dichte));
    for (let j = 0; j < n; j++) {
      const w = k * 2.4 + j * 6.283 / n + (z() - .5) * .5, d = [Math.cos(w), 0, Math.sin(w)], l = L * (.85 + z() * .3);
      const p0 = [d[0] * .04, y, d[2] * .04], pm = [d[0] * l * .5, y - l * .1, d[2] * l * .5], p1 = [d[0] * l, y - l * .3 - z() * .06, d[2] * l];
      const q = .5 * l * .62 * gross, roll = (z() - .5) * .5, s = [-d[2] * q, roll * q, d[0] * q];
      karteStreifen(g, p0, pm, p1, s, c);
    }
  }
  for (let j = 0; j < 4; j++) { const w = j * 1.571 + .4, d = [Math.cos(w), 0, Math.sin(w)]; karteStreifen(g, [0, 2.5, 0], [d[0] * .06, 2.68, d[2] * .06], [d[0] * .1, 2.86, d[2] * .1], [-d[2] * .09, 0, d[0] * .09], c); }   // Wipfel: kurze, steile Triebe
  return g;
}
function laubKrone(saat, mitten, dichte = 1, gross = 1) {
  const z = zufall(saat), g = Geo.leer(), c = [0, 1.85, 0];
  for (const [mx, my, mz, r] of mitten) {
    const anzahl = Math.max(4, Math.round((16 + r * 22) * dichte));
    for (let i = 0; i < anzahl; i++) {
      let d = [z() * 2 - 1, z() * 1.6 - .5, z() * 2 - 1]; const dl = Math.hypot(...d) || 1; d = d.map((v) => v / dl);
      const p = [mx + d[0] * r * (.55 + z() * .35), my + d[1] * r * (.55 + z() * .35), mz + d[2] * r * (.55 + z() * .35)], gr = (.44 + z() * .2) * gross;
      let a = [d[2], 0, -d[0]]; const al = Math.hypot(...a) || 1; a = a.map((v) => v / al);
      const bb = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
      const roll = z() * 6.28, ca = Math.cos(roll), sa = Math.sin(roll), u = a.map((v, k) => v * ca + bb[k] * sa), v = a.map((v0, k) => -v0 * sa + bb[k] * ca);
      karteStreifen(g, p.map((x, k) => x - u[k] * gr), p, p.map((x, k) => x + u[k] * gr), v.map((x) => x * gr), c);
    }
  }
  return g;
}
function baumArt(art, saat) {
  const T_ = (g, t, q, sk) => Geo.transformieren(g, R.m_trs(t, q || [0, 0, 0, 1], sk || [1, 1, 1]));
  const z = zufall(saat);
  if (art === "laub") {
    const teile = [T_(Geo.zylinder(.065, .13, 1.6, 8), [0, .8, 0])], mitten = [[0, 2.0, 0, .62]];
    for (let k = 0; k < 5; k++) {
      const w = k * 1.26 + z() * .5, r = .32 + z() * .22, h = 1.45 + z() * .55, m = [Math.cos(w) * r, h, Math.sin(w) * r];
      mitten.push([m[0], m[1], m[2], .42 + z() * .18]);
      const d = [m[0], m[1] - 1.05, m[2]], l = Math.hypot(...d), ax = [d[2], 0, -d[0]], al = Math.hypot(...ax) || 1;
      teile.push(T_(Geo.zylinder(.022, .045, l, 5), [m[0] / 2, 1.05 + d[1] / 2, m[2] / 2], R.q_aus_achse(ax.map((v) => v / al), Math.acos(d[1] / l))));
    }
    return { stamm: Geo.zusammenfuegen(teile), krone: laubKrone(saat, mitten), kroneFern: laubKrone(saat, mitten, .3, 1.75), karten: "laub", farbeStamm: [.13, .085, .05], farbeKrone: [.055, .12, .03] };
  }
  if (art === "nadel") {
    const stamm = T_(Geo.zylinder(.02, .11, 2.4, 7), [0, 1.2, 0]);
    return { stamm, krone: nadelKrone(saat), kroneFern: nadelKrone(saat, .5, 1.6), karten: "nadel", farbeStamm: [.11, .07, .045], farbeKrone: [.025, .07, .035] };
  }
  if (art === "tot") {
    const teile = [T_(Geo.zylinder(.05, .14, 1.9, 6), [0, .95, 0])];
    for (let k = 0; k < 4; k++) { const w = z() * 6.28, h = .9 + z() * .8; teile.push(T_(Geo.zylinder(.02, .05, .8, 5), [Math.cos(w) * .25, h + .25, Math.sin(w) * .25], R.q_mal(R.q_aus_achse([0, 1, 0], w), R.q_aus_achse([0, 0, 1], .8)))); }
    return { stamm: Geo.zusammenfuegen(teile), krone: null, farbeStamm: [.09, .07, .06], farbeKrone: null };
  }
  if (art === "pilz") {
    const stamm = T_(Geo.zylinder(.12, .2, 1.3, 9), [0, .65, 0]);
    const krone = T_(verbeult(Geo.kugel(.75, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), saat, .15), [0, 1.25, 0], null, [1, .55, 1]);
    return { stamm, krone, farbeStamm: [.6, .55, .45], farbeKrone: [.35, .08, .3] };
  }
  // Kristall
  const k = []; for (let i = 0; i < 5; i++) { const w = z() * 6.28; k.push(T_(Geo.zylinder(0, .16, 1 + z(), 6), [Math.cos(w) * .2, .5, Math.sin(w) * .2], R.q_aus_achse([Math.cos(w), 0, Math.sin(w)], .3 + z() * .3))); }
  return { stamm: Geo.zusammenfuegen(k), krone: null, farbeStamm: [.25, .5, .75], farbeKrone: null, glas: true };
}
function texMat(name, ch, skala, tint, extra = {}) {
  const t = belagTextur(name, ch);
  if (!t || !T["b-" + name]) return new Material("physikalisch", { farbe: tint.map((v) => v * .35), rauheit: .9, ...extra });
  return new Material("physikalisch", { farbe: tint, rauheit: .9, karten: { grund: t }, triplanar: true, tri_skala: skala, relief: 2.2, ...extra });
}
// Entfernungsstufe der Kronen: Liste je Baumart, Abgleich alle 0,3 s
let kronenLod = [], lodZeit = 0;
function kronenLodAbgleich(zeit) {
  if (!kronenLod.length || zeit - lodZeit < .3) return;
  lodZeit = zeit;
  const k = kamera.weltPosition();
  for (const l of kronenLod) {
    for (let i = 0; i < l.ort.length; i++) {
      const o = l.ort[i], d = Math.hypot(o[0] - k[0], o[1] - k[1], o[2] - k[2]), weit = l.weit[i] ? d > 26 : d > 30;
      if (weit === !!l.weit[i]) continue;
      l.weit[i] = weit ? 1 : 0;
      const punkt = R.m_trs(o, [0, 0, 0, 1], [1e-5, 1e-5, 1e-5]);
      l.nah.setzen(i, weit ? punkt : l.mtx[i]); l.fern.setzen(i, weit ? l.mtx[i] : punkt);
    }
  }
}
const KRONE_TEX = { laub: "blaetter", nadel: "nadeln", pilz: "pilzhaut" }, STAMM_TEX = { laub: "rinde", nadel: "rinde", tot: "totholz", pilz: "totholz" };
function vegetationBauen(L) {
  kronenLod = []; lodZeit = -1;
  const netze = [];
  const baeume = L.requisiten.filter((r) => r.art === "baum"), felsen = L.requisiten.filter((r) => r.art === "fels");
  const arten = FLORA[L.ch.theme] || ["laub"];
  arten.forEach((art, ai) => {
    const liste = baeume.filter((_, i) => i % arten.length === ai);
    if (!liste.length) return;
    const m = baumArt(art, L.kapitel * 13 + ai);
    const herbst = L.ch.theme === "umbra" || L.ch.theme === "char";
    const stammMat = m.glas ? new Material("physikalisch", { farbe: m.farbeStamm, rauheit: .2, metall: .3, emission: [.05, .15, .3] }) : texMat(STAMM_TEX[art] || "rinde", L.ch, .9, art === "pilz" ? [1.1, 1.05, .95] : [1, 1, 1]);
    stammMat.durchsicht = true;
    const sn = new G.InstanzNetz(new Puffergeometrie(m.stamm), stammMat, liste.length, "stamm-" + art);
    const kroneTex = art === "laub" && herbst ? "laubrot" : KRONE_TEX[art];
    const kroneMat = m.karten
      ? new Material("physikalisch", { farbe: [1, 1, 1], rauheit: .85, doppelseitig: true, alpha_schwelle: .42, karten: { grund: m.karten === "nadel" ? nadelZweigTextur() : laubBueschelTextur(herbst) } })
      : texMat(kroneTex, L.ch, art === "pilz" ? 1.2 : .7, [1, 1, 1], art === "pilz" ? { kante: [.5, .15, .6], kante_exp: 3 } : {});
    kroneMat.durchsicht = true;
    const kn = m.krone ? new G.InstanzNetz(new Puffergeometrie(m.krone), kroneMat, liste.length, "krone-" + art) : null;
    const kf = m.kroneFern ? new G.InstanzNetz(new Puffergeometrie(m.kroneFern), kroneMat, liste.length, "krone-fern-" + art) : null;   // Entfernungsstufe
    const lod = kf ? { nah: kn, fern: kf, mtx: [], ort: [], weit: new Uint8Array(liste.length) } : null;
    const z = zufall(L.kapitel * 77 + ai);
    liste.forEach((b, i) => {
      const s2 = (b.innen ? 1.15 : 1.6) * b.gr * (art === "pilz" ? 1.3 : art === "nadel" ? .95 : 1);
      const mtx = R.m_trs([b.x / E, b.h - .05, b.y / E], R.q_aus_achse([0, 1, 0], b.dreh), [s2, s2 * (.85 + z() * .4), s2]);
      const tint = .75 + z() * .5;
      sn.setzen(i, mtx, [tint, tint, tint]);
      if (kn) { const t2 = .75 + z() * .45, fb = [t2 * (.9 + z() * .2), t2, t2 * (.85 + z() * .2)]; kn.setzen(i, mtx, fb);
        if (lod) { const o = [b.x / E, b.h - .05, b.y / E]; lod.mtx.push(mtx); lod.ort.push(o); kf.setzen(i, R.m_trs(o, [0, 0, 0, 1], [1e-5, 1e-5, 1e-5]), fb); } }
    });
    const wind = art === "pilz" ? .003 : art === "tot" ? .004 : .009;   // Wind (Owner 30.11.): Stamm und Krone gleich, sonst löst sich die Krone
    sn.material.wind = wind; if (kn) kn.material.wind = wind;
    sn.schattenWerfen = true; netze.push(sn);
    if (kn) { kn.schattenWerfen = true; kn.schattenEmpfangen = true; netze.push(kn); }
    if (kf) { kf.material.wind = wind; kf.schattenWerfen = true; kf.schattenEmpfangen = true; netze.push(kf); kronenLod.push(lod); }
  });
  // Bodendetails
  {
    const z = zufall(L.kapitel * 997 + 3), dichte = rausch2(L.kapitel * 3 + 1);
    const wl = L.wasser !== null ? L.wasser : (L.lava ? -.9 : -99);
    const thema = L.ch.theme, buschThema = ["chlorophyll", "umbra", "neon", "apex", "glass"].includes(thema);
    const grasFarbe = { chlorophyll: [.09, .18, .04], umbra: [.12, .08, .14], neon: [.05, .2, .16], apex: [.16, .2, .12], ember: [.2, .16, .08], bone: [.3, .26, .14], char: [.08, .07, .06], iron: [.14, .14, .08], glass: [.08, .16, .14], molten: [.12, .07, .05], singularity: [.12, .1, .18] }[thema] || [.1, .16, .06];
    const halm = [];
    for (let k = 0; k < 9; k++) { const w = k * 2.4 + z(), neig = .2 + z() * .35, hoch = .22 + z() * .2; const q = R.q_mal(R.q_aus_achse([0, 1, 0], w), R.q_aus_achse([0, 0, 1], neig)); halm.push(Geo.transformieren({ punkte: [-.012, 0, 0, .012, 0, 0, 0, hoch, 0], normalen: [0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [0, 0, 1, 0, .5, 1], dreiecke: [0, 1, 2] }, R.m_trs([Math.cos(w) * .05, 0, Math.sin(w) * .05], q, [1, 1, 1]))); }
    const grasGeo = new Puffergeometrie(Geo.zusammenfuegen(halm));
    const buschGeo = new Puffergeometrie(Geo.zusammenfuegen([verbeult(Geo.kugel(.3, 8, 5), 5, .4), Geo.transformieren(verbeult(Geo.kugel(.22, 7, 5), 6, .4), R.m_trs([.18, .05, .1], [0, 0, 0, 1], [1, 1, 1]))]));
    const kieselGeo = new Puffergeometrie(kantig(Geo.verschweissen(Geo.polyeder("ikosaeder", .06, 1), 1e-4), L.kapitel * 3 + 17, 8, [.45, .8], .9, .35));
    const orte = { gras: [], busch: [], kiesel: [] };
    for (let k = 0; k < 26000 && (orte.gras.length < 7000 || orte.kiesel.length < 2500); k++) {
      const x = -300 + z() * (L.B + 600), y = -300 + z() * (L.H + 600);
      const r = L.raster.naechster(x, y);
      if (r.d < WEG_BREITE * .5 + 4) { if (r.d > WEG_BREITE * .3 && orte.kiesel.length < 2500 && z() < .5) orte.kiesel.push([x, y]); continue; }
      const h = gh(x, y);
      if (h < wl + .05 || wasserfallSperre(L, x, y)) continue;
      const d = dichte(x / 500, y / 500) + (r.d < WEG_BREITE + 60 ? .25 : 0);
      if (d < .45) { if (z() < .15 && orte.kiesel.length < 2500) orte.kiesel.push([x, y]); continue; }
      if (buschThema && z() < .06 && orte.busch.length < 1400) orte.busch.push([x, y]); else if (orte.gras.length < 7000) orte.gras.push([x, y]);
    }
    const setze = (geo, mat, liste, groesse, name, schatten) => {
      if (!liste.length) return;
      const n = new G.InstanzNetz(geo, mat, liste.length, name);
      liste.forEach(([x, y], i) => { const s2 = groesse * (.6 + z() * .9), t = .7 + z() * .6; n.setzen(i, R.m_trs([x / E, gh(x, y) - .02, y / E], R.q_aus_achse([0, 1, 0], z() * 6.28), [s2, s2 * (.7 + z() * .6), s2]), [t, t * (.9 + z() * .2), t * .9]); });
      n.schattenWerfen = schatten; n.schattenEmpfangen = true;
      netze.push(n);
    };
    if (!OHNE.has("gras")) setze(grasGeo, new Material("lambert", { farbe: grasFarbe, doppelseitig: true, wind: .45 }), orte.gras, 1.4, "gras", false);
    if (!OHNE.has("gras")) setze(buschGeo, texMat(thema === "umbra" ? "laubrot" : "blaetter", L.ch, .5, [.85, .9, .8], { wind: .12, durchsicht: true }), orte.busch, 1.6, "busch", true);
    setze(kieselGeo, texMat("fels", L.ch, .3, [.45, .43, .4]), orte.kiesel, 1.3, "kiesel", false);
  }
  // Flussbett und Ufer (nur Wasser-Themen): Steine, Schilf, Rohrkolben, Seerosen, Wasserpflanzen
  if (L.wasser !== null && !OHNE.has("gras")) {
    const wl = L.wasser, z = zufall(L.kapitel * 4711 + 5), n4 = rausch2(L.kapitel * 7 + 3);
    const orte = { stein: [], schilf: [], kolben: [], rose: [], kraut: [] };
    for (let k = 0; k < 90000 && (orte.stein.length < 1600 || orte.schilf.length < 2200); k++) {
      const x = -300 + z() * (L.B + 600), y = -300 + z() * (L.H + 600), h = gh(x, y);
      if (h > wl + .45 || h < wl - 3 || wasserfallSperre(L, x, y)) continue;
      const r = L.raster.naechster(x, y); if (r.d < WEG_BREITE * .55) continue;
      const fl = n4(x / 260, y / 260);
      if (h < wl - .12) {   // unter Wasser
        if (orte.stein.length < 1600 && z() < .55) orte.stein.push([x, y, h, .5 + z() * 1.6]);
        else if (orte.kraut.length < 700 && fl > .45) orte.kraut.push([x, y, h]);
        if (h > wl - .9 && orte.rose.length < 260 && fl > .55 && z() < .12 && L.ch.theme !== "neon") orte.rose.push([x, y, wl + .012]);
      } else {              // Uferstreifen
        if (fl > .35 && orte.schilf.length < 2200) (z() < .25 ? orte.kolben : orte.schilf).push([x, y, h]);
        else if (orte.stein.length < 1600 && z() < .35) orte.stein.push([x, y, h, .8 + z() * 2.2]);
      }
    }
    const setzeU = (geo, mat, liste, gr, name, schatten, streu = .5) => {
      if (!liste.length) return;
      const n = new G.InstanzNetz(geo, mat, liste.length, name);
      liste.forEach(([x, y, h, f], i) => { const s2 = gr * (f || (1 - streu / 2 + z() * streu)), t = .75 + z() * .5;
        n.setzen(i, R.m_trs([x / E, h - .02, y / E], R.q_aus_achse([0, 1, 0], z() * 6.28), [s2, s2 * (.8 + z() * .4), s2]), [t, t * (.9 + z() * .2), t * (.85 + z() * .2)]); });
      n.schattenWerfen = schatten; n.schattenEmpfangen = true; netze.push(n);
    };
    // Flussstein: gerundet, flach, unregelmäßig
    const sg = kantig(Geo.verschweissen(Geo.polyeder("ikosaeder", .1, 2), 1e-4), L.kapitel * 3 + 23, 9, [.55, .85], .7, .3);
    for (let i = 0; i < sg.punkte.length; i += 3) { sg.punkte[i] *= 1.2; sg.punkte[i + 1] *= .55; }
    setzeU(new Puffergeometrie(Geo.normalen(sg)), texMat("kies", L.ch, .25, [.62, .58, .52], { rauheit: .55 }), orte.stein, 1, "flusssteine", true);
    // Schilf: Büschel aus schmalen, sich verjüngenden Blättern; Rohrkolben mit braunem Kolben
    const halme = (n, hoch, kolben) => { const t = [];
      for (let k = 0; k < n; k++) { const w = k * 2.39 + .3, a = .025 + (k % 3) * .012, hh = hoch * (.7 + (k % 4) * .12), neig = .08 + (k % 5) * .05;
        const q = R.q_mal(R.q_aus_achse([0, 1, 0], w), R.q_aus_achse([0, 0, 1], neig));
        t.push(Geo.transformieren({ punkte: [-.018, 0, 0, .018, 0, 0, .006, hh * .6, .01, -.004, hh, 0], normalen: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [0, 0, 1, 0, .6, .6, .5, 1], dreiecke: [0, 1, 2, 0, 2, 3] }, R.m_trs([Math.cos(w) * a, 0, Math.sin(w) * a], q, [1, 1, 1])));
        if (kolben && k % 3 === 0) t.push(Geo.transformieren(Geo.kapsel(.022, .1, 3, 8), R.m_trs([Math.cos(w) * a, hh * .95, Math.sin(w) * a], [0, 0, 0, 1], [1, 1, 1]))); }
      return Geo.zusammenfuegen(t); };
    const schilfMat = new Material("lambert", { farbe: [.16, .24, .07], doppelseitig: true });
    schilfMat.wind = .22;
    schilfMat.durchsicht = true;   // Sichtkanal auch durch Schilf (Prüfbild 06-zoom-turm)
    setzeU(new Puffergeometrie(halme(9, 1.1, false)), schilfMat, orte.schilf, 1, "schilf", true, .7);
    setzeU(new Puffergeometrie(halme(8, 1.4, true)), new Material("lambert", { farbe: [.2, .22, .08], doppelseitig: true, wind: .18, durchsicht: true }), orte.kolben, 1, "rohrkolben", true, .6);
    // Seerosen: Blatt mit Kerbe, manche mit Blüte
    const blatt = Geo.transformieren(Geo.ring(.004, .2, 16, 1, .35, Math.PI * 2 - .7), R.m_trs([0, 0, 0], R.q_aus_achse([1, 0, 0], -Math.PI / 2), [1, 1, 1]));
    setzeU(new Puffergeometrie(blatt), new Material("physikalisch", { farbe: [.08, .2, .05], rauheit: .35, doppelseitig: true }), orte.rose, 1, "seerosen", false, .8);
    setzeU(new Puffergeometrie(Geo.transformieren(Geo.kugel(.05, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), R.m_trs([.06, 0, .03], [0, 0, 0, 1], [1, .7, 1]))),
      new Material("physikalisch", { farbe: [.95, .75, .85], rauheit: .5, emission: [.05, .03, .04] }), orte.rose.filter((_, i) => i % 4 === 0), 1, "seerosenblueten", false, .4);
    // Wasserpflanzen am Grund: gewellte Stränge
    const kraut = []; for (let k = 0; k < 5; k++) { const w = k * 1.26, pf = []; for (let j = 0; j <= 5; j++) pf.push([Math.cos(w) * .05 + Math.sin(j * 1.3 + k) * .04, j * .09, Math.sin(w) * .05]); kraut.push(Geo.rohr(pf, .01, 4)); }
    setzeU(new Puffergeometrie(Geo.zusammenfuegen(kraut)), new Material("lambert", { farbe: [.05, .16, .05] }), orte.kraut, 1.3, "wasserpflanzen", false, .8);
  }
  if (felsen.length) {
    const varianten = [0, 1, 2].map((v) => { const g = kantig(Geo.verschweissen(Geo.polyeder("ikosaeder", .5, 2), 1e-4), L.kapitel * 5 + 9 + v * 101, 11 + v * 2, [.42, .82], .85, .32);
      for (let i = 1; i < g.punkte.length; i += 3) g.punkte[i] *= .7; return Geo.normalen(g); });
    const farbe = { molten: [.06, .05, .05], char: [.07, .06, .06], glass: [.18, .3, .4], singularity: [.14, .1, .2], bone: [.4, .37, .32] }[L.ch.theme] || [.05, .047, .044];
    const felsTex = ["molten", "char", "ember", "glass", "neon", "singularity"].includes(L.ch.theme) ? "felsdunkel" : "fels";
    const fmat = texMat(felsTex, L.ch, 1.1, felsTex === "fels" ? [.48, .46, .43] : [.9, .9, .9], { metall: L.ch.theme === "glass" ? .25 : 0 });
    fmat.durchsicht = true;
    const z = zufall(L.kapitel * 31);
    varianten.forEach((vg, v) => {
      const teil = felsen.filter((_, i) => i % 3 === v); if (!teil.length) return;
      const fn = new G.InstanzNetz(new Puffergeometrie(vg), fmat, teil.length, "felsen-" + v);
      teil.forEach((f, i) => { const s2 = f.gr * (f.innen ? 1.3 : 2.3); const t = .75 + z() * .5; fn.setzen(i, R.m_trs([f.x / E, f.h - .12, f.y / E], R.q_aus_achse([0, 1, 0], f.dreh), [s2 * (.8 + z() * .5), s2 * (.6 + z() * .7), s2]), [t, t * (.95 + z() * .1), t]); });
      fn.schattenWerfen = true; fn.schattenEmpfangen = true;
      netze.push(fn);
    });
  }
  return netze;
}

// -- Bauwerke ------------------------------------------------------------------------------------------------------------------------------------
const STEIN = () => { const t = belagCache.fels || (T["b-fels"] && belagTextur("fels", S.level.ch)); return t ? new Material("physikalisch", { farbe: [.75, .72, .68], rauheit: .9, doppelseitig: true, karten: { grund: t }, triplanar: true, tri_skala: 2.4, relief: 1.2 }) : new Material("physikalisch", { farbe: [.13, .12, .11], metall: 0, rauheit: .9, doppelseitig: true, flach: true }); };
let bauwerkNetze = [], blickZustand = null;
/** Bogen (Tunnelportal, Höhle): Umriss mit Rundbogen-Öffnung, extrudiert, entlang der Wegrichtung ausgerichtet. */
function bogenGeo(breite, hoehe, oeffB, oeffH, tiefe) {
  const aussen = [[-breite / 2, 0], [breite / 2, 0], [breite / 2, hoehe], [-breite / 2, hoehe]];
  const loch = [];
  const r = oeffB / 2, gerade = oeffH - r;
  loch.push([-r, 0], [r, 0], [r, gerade]);
  for (let k = 1; k < 16; k++) { const w = k / 16 * Math.PI; loch.push([Math.cos(w) * r, gerade + Math.sin(w) * r]); }
  loch.push([-r, gerade]);
  const g = Geo.extrusion(aussen, [loch.reverse()], tiefe);
  return Geo.normalen(Geo.ungeteilt(Geo.transformieren(g, R.m_trs([0, 0, -tiefe / 2], [0, 0, 0, 1], [1, 1, 1]))));
}
function ausrichten(n, x, y, dx, dy, h) { n.verschiebung = [x / E, h, y / E]; n.drehung = R.q_aus_achse([0, 1, 0], Math.atan2(dx, dy)); }
function bauwerkeBauen(L) {
  const netze = [], b = L.bauwerke, stein = STEIN(), dunkel = new Material("ohne_licht", { farbe: [.01, .01, .012] });
  const bogen = new Puffergeometrie(bogenGeo(3.6, 3.0, 2.6, 2.3, 1.2)), schwarz = new Puffergeometrie(Geo.transformieren(Geo.ebene(2.6, 2.3), R.m_trs([0, 1.15, .4], [0, 0, 0, 1], [1, 1, 1])));
  for (const t of b.tunnel) {
    const q = L.strecken[t.strecke];
    for (const [i, vor] of [[t.i0, 1], [t.i1, -1]]) {
      const a = q.pl[i], c = q.pl[Math.min(q.pl.length - 1, Math.max(0, i + vor * 3))], dx = (c.x - a.x) * vor, dy = (c.y - a.y) * vor;
      const n = new G.Netz(bogen, stein, "tunnelportal"); ausrichten(n, a.x, a.y, dx, dy, q.h[i] - .1); n.skalierung = [.9 * WEG_BREITE / 80, 1, 1]; n.schattenWerfen = true; n.schattenEmpfangen = true;
      const sch = new G.Netz(schwarz, dunkel, "tunnelinnen"); ausrichten(sch, a.x, a.y, dx, dy, q.h[i] - .1); sch.skalierung = [.9 * WEG_BREITE / 80, 1, 1];
      netze.push(n, sch);
    }
  }
  for (const hl of b.hoehlen) {
    const n = new G.Netz(bogen, stein, "hoehle"); ausrichten(n, hl.x + hl.dx * 80, hl.y + hl.dy * 80, -hl.dx, -hl.dy, gh(hl.x + hl.dx * 80, hl.y + hl.dy * 80) - .2); n.skalierung = [1.25, 1.2, 1.4];   // Tor 50 Punkte zurück in den Hang (Owner 30.11.: Portal halb verdeckt) n.schattenWerfen = true;
    const sch = new G.Netz(schwarz, dunkel, "hoehleninnen"); ausrichten(sch, hl.x + hl.dx * 80, hl.y + hl.dy * 80, -hl.dx, -hl.dy, gh(hl.x + hl.dx * 80, hl.y + hl.dy * 80) - .2); sch.skalierung = [1.25, 1.2, 1];
    netze.push(n, sch);
  }
  // Brücken: Deck je Wegpunkt-Abschnitt, Geländer, Pfeiler bis zum Grund
  // Überführungen aus Beton: große Kachel, wenig Relief, helles Grau (Owner 30.11.: Beton sah komisch aus -- Felstextur in 1,4er Kachel, körnig)
  const beton = T["b-beton"] ? texMat("beton", L.ch, 3.2, [.6, .59, .58], { doppelseitig: true }) : stein;
  // Holzbrücke aus Bohlen quer zur Fahrt, Längsträger, Pfosten mit Handlauf (Owner 30.11.: Holzbrücke sah wie Beton aus -- Wegband lag darüber)
  const holz = texMat("totholz", L.ch, .6, [.82, .52, .3]), traeger = texMat("rinde", L.ch, .7, [.8, .62, .45]);
  const metall = T["b-metall"] ? texMat("metall", L.ch, .5, [.7, .72, .75], { metall: .8, rauheit: .45 }) : new Material("physikalisch", { farbe: [.18, .19, .2], metall: .8, rauheit: .45 });
  for (const br of b.bruecken) {
    const q = L.strecken[br.strecke], teile = [], pfosten = [], bohlen = [];
    const mat = br.art === "ueber" ? beton : ["chlorophyll", "umbra", "apex"].includes(L.ch.theme) ? holz : metall;
    const i0 = Math.max(0, br.i0 - 2), i1 = Math.min(q.pl.length - 1, br.i1 + 2);
    for (let i = i0; i < i1; i++) {
      const a = q.pl[i], c = q.pl[i + 1], l = Math.hypot(c.x - a.x, c.y - a.y) || 1, w = Math.atan2(c.x - a.x, c.y - a.y);
      const m = [(a.x + c.x) / 2 / E, (q.h[i] + q.h[i + 1]) / 2 + .2, (a.y + c.y) / 2 / E], neig = Math.atan2(q.h[i + 1] - q.h[i], l / E);
      const dreh = R.q_mal(R.q_aus_achse([0, 1, 0], w), R.q_aus_achse([1, 0, 0], -neig));
      if (mat === holz) {
        const n = Math.max(1, Math.round(l / E / .3));
        for (let k = 0; k < n; k++) {
          const t = (k + .5) / n - .5, j = Math.sin(i * 12.9 + k * 78.2) * 43758.5 % 1;
          const pm = [m[0] + Math.sin(w) * t * l / E, m[1] + .09 + t * (q.h[i + 1] - q.h[i]) + j * .015, m[2] + Math.cos(w) * t * l / E];
          const dj = R.q_mal(dreh, R.q_aus_achse([0, 1, 0], j * .03));
          bohlen.push(Geo.transformieren(Geo.kasten((WEG_BREITE + 22 + j * 8) / E, .07, l / E / n - .035), R.m_trs(pm, dj, [1, 1, 1])));
        }
        for (const seite of [-.32, .32]) bohlen.push(Geo.transformieren(Geo.kasten(.16, .2, l / E + .04), R.m_trs([m[0] + Math.cos(w) * seite * WEG_BREITE / E, m[1] - .05, m[2] - Math.sin(w) * seite * WEG_BREITE / E], dreh, [1, 1, 1])));
      } else teile.push(Geo.transformieren(Geo.kasten((WEG_BREITE + 30) / E, .26, l / E + .04), R.m_trs(m, dreh, [1, 1, 1])));
      for (const seite of [-1, 1]) {
        const off = [Math.cos(w) * seite * (WEG_BREITE / 2 + 12) / E, 0, -Math.sin(w) * seite * (WEG_BREITE / 2 + 12) / E];
        teile.push(Geo.transformieren(Geo.kasten(.08, .08, l / E + .04), R.m_trs([m[0] + off[0], m[1] + .62, m[2] + off[2]], dreh, [1, 1, 1])));
        if (i % 2 === 0) teile.push(Geo.transformieren(Geo.kasten(.1, .6, .1), R.m_trs([a.x / E + off[0], q.h[i] + .5, a.y / E + off[2]], dreh, [1, 1, 1])));
      }
      if (i % 3 === 0) { const boden = gh(a.x, a.y), hh = q.h[i] + .1 - boden; if (hh > .4) pfosten.push(Geo.transformieren(Geo.zylinder(.22, .3, hh, 10), R.m_trs([a.x / E, boden + hh / 2, a.y / E], [0, 0, 0, 1], [1, 1, 1]))); }
    }
    const n = new G.Netz(new Puffergeometrie(Geo.zusammenfuegen([...teile, ...pfosten])), mat, "bruecke");
    n.schattenWerfen = true; n.schattenEmpfangen = true;
    netze.push(n);
    if (bohlen.length) { const nb = new G.Netz(new Puffergeometrie(Geo.zusammenfuegen(bohlen)), traeger === mat ? mat : holz, "bruecke-bohlen"); nb.schattenWerfen = true; nb.schattenEmpfangen = true; netze.push(nb); }
  }
  // Teleporter: Felder aus dem Owner-Blatt (grün Eingang, gelb Ausgang), Leuchtring
  for (const tp of b.teleports) {
    for (const [pt, tex, farbe] of [[tp.a, "fx-7-0", [.3, 2.4, .5]], [tp.b, "fx-7-2", [2.4, 1.6, .2]]]) {
      if (T[tex]) { const sp = new G.Sprite(new Material("sprite", { farbe: [1, 1, 1, 1], transparent: true, groesse: 1, karten: { grund: T[tex] } }), "teleport"); sp.anker = [.5, .2]; const asp = (T[tex].hoehe || 1) / (T[tex].breite || 1); sp.skalierung = [2.2, 2.2 * asp, 1]; sp.verschiebung = W(pt.x, pt.y, 4); netze.push(sp); }
      const r = new G.Netz(new Puffergeometrie(Geo.torus(1.05, .05, 40, 6)), new Material("ohne_licht", { farbe: [0, 0, 0], emission: farbe }), "teleportring");
      r.drehung = QX; r.verschiebung = W(pt.x, pt.y, 8); netze.push(r);
    }
  }
  // Blickfänge
  const bl = L.blick;
  blickZustand = { vulkan: null, wasserfall: null, geysire: bl.geysire.map((g) => ({ ...g, letzt: -99 })), nadeln: null, lava: [] };
  if (L.lava) { const z6 = zufall(L.kapitel * 19); for (let k = 0; k < 6000 && blickZustand.lava.length < 400; k++) { const x = -600 + z6() * (L.B + 1200), y = -600 + z6() * (L.H + 1200); if (hoeheBei(L, x, y) < -1.0) blickZustand.lava.push([x, y]); } }
  if (bl.vulkan) {
    const v = bl.vulkan, glut = new G.Netz(new Puffergeometrie(Geo.kreis(3.6, 40)), new Material("ohne_licht", { farbe: [0, 0, 0], emission: [6, 1.4, .2] }), "kraterglut");
    glut.drehung = QX; glut.verschiebung = W(v.x, v.y, -60);
    const licht = new G.Licht("punkt", { farbe: [1, .4, .1], intensitaet: 30, reichweite: 30 }); licht.verschiebung = W(v.x, v.y, 80);
    netze.push(glut, licht);
    // Lavaströme: vom Kraterrand in mehreren Richtungen dem steilsten Abstieg folgen
    const lavaTex = leinwandTextur(64, 256, (g) => { const z3 = zufall(9); g.fillStyle = "#2a0c04"; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 160; i++) { g.fillStyle = z3() < .5 ? "rgba(255,170,60,.85)" : "rgba(230,70,10,.8)"; g.fillRect(8 + z3() * 48, z3() * 256, 2 + z3() * 10, 6 + z3() * 30); } }, { wiederholen: true });
    const lavaMat = new Material("ohne_licht", { farbe: [2.4, 1.7, 1.2, 1], karten: { grund: lavaTex }, doppelseitig: true });
    const z5 = zufall(L.kapitel * 3 + 77);
    const stroeme = [];
    for (let k = 0; k < 5; k++) {
      const w = k / 5 * Math.PI * 2 + z5() * .6;
      let x = v.x + Math.cos(w) * 200, y = v.y + Math.sin(w) * 200;
      const pfad = [[x, y]];
      for (let i = 0; i < 70; i++) {
        let bx = 0, by = 0, bh = Infinity;
        for (let a = 0; a < 12; a++) { const wa = a / 12 * Math.PI * 2, nx2 = x + Math.cos(wa) * 40, ny2 = y + Math.sin(wa) * 40, hh = gh(nx2, ny2) + (z5() - .5) * .05; if (hh < bh) { bh = hh; bx = nx2; by = ny2; } }
        if (bh >= gh(x, y) - .005) break;
        x = bx; y = by; pfad.push([x, y]);
      }
      if (pfad.length > 4) stroeme.push(pfad);
    }
    for (const pf of stroeme) for (let i = 0; i < pf.length; i += 3) blickZustand.lava.push(pf[i]);
    for (const pf of stroeme) {
      const p = [], uvs = [], d = [];
      pf.forEach(([x, y], i) => { const a = pf[Math.max(0, i - 1)], c = pf[Math.min(pf.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx2 = -(c[1] - a[1]) / l, ny2 = (c[0] - a[0]) / l, b = 40 * (1 - i / pf.length * .6);
        for (const sgn of [-1, 1]) { const px = x + nx2 * b * sgn, py = y + ny2 * b * sgn; p.push(px / E, gh(px, py) + .08, py / E); uvs.push(sgn < 0 ? 0 : 1, i * .25); }
        if (i) { const o = (i - 1) * 2; d.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } });
      const strom = new G.Netz(new Puffergeometrie({ punkte: new Float32Array(p), normalen: new Float32Array(p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), uv: new Float32Array(uvs), dreiecke: new Uint32Array(d) }), lavaMat, "lavastrom");
      strom.reihenfolge = -7; netze.push(strom);
    }
    blickZustand.vulkan = { ...v, licht, naechster: 4 };
  }
  if (bl.wasserfall && bl.wasserfall.kante !== undefined) {
    // Wasserfall (Neubau 30.11.2026): Gelände bildet Hochfläche, Wand und Tosbecken (level.js); hier Oberlauf-Wasser, Fallfläche, Felsen
    const w = bl.wasserfall, z2 = zufall(L.kapitel * 41);
    const pkt = (sl, ql) => ({ x: w.x + w.dx * sl - w.dy * ql, y: w.y + w.dy * sl + w.dx * ql });
    // Oberlauf: Wasserband in der Rinne (von der Kante 900 Punkte flussauf), Strömung zur Kante, weißes Wasser an der Kante
    { const p = [], uv = [], dr = [], nL = 30, br = w.rinne * 1.15;
      for (let i = 0; i <= nL; i++) { const sl = w.kante + 4 - i / nL * 900; for (let k = 0; k <= 1; k++) { const q = pkt(sl, (k - .5) * 2 * br); p.push(q.x / E, w.oben - .45, q.y / E); uv.push(k, i / nL); } if (i) { const o = (i - 1) * 2; dr.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
      const KW = 16, KH = 32, dk = new Uint8Array(KW * KH * 4);
      for (let j = 0; j < KH; j++) for (let i = 0; i < KW; i++) { const o = (j * KW + i) * 4, u = (i + .5) / KW, tief = Math.max(0, 1 - Math.abs(u - .5) * 2.1) ** .7 * .5, v = (j + .5) / KH;
        dk[o] = tief / 2 * 255; dk[o + 1] = (-w.dx * -.9 * .5 + .5) * 255; dk[o + 2] = (-w.dy * -.9 * .5 + .5) * 255; dk[o + 3] = Math.max(0, 1 - v * 9) * 200; }
      const band = new G.Netz(new Puffergeometrie({ punkte: new Float32Array(p), normalen: new Float32Array(p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), uv: new Float32Array(uv), dreiecke: new Uint32Array(dr) }),
        wasserMaterial(L, new Textur(dk, { breite: KW, hoehe: KH, farbe: false, wiederholen: false, mipmaps: false })), "oberlauf");
      band.reihenfolge = -6; band.aussortieren = false; netze.push(band); }
    // Fallfläche: Wurfparabel von der Kante (Wasser verlässt die Kante waagerecht) bis zum Becken; zwei Schichten, Ränder weich, unten breiter
    const nz = 26, nq = 6, punkte = [], uvs = [], dreiecke = [], fall = w.oben - .5 - w.wl, aus = w.aufprall - w.kante;
    for (const [lage, vor, breite, vs] of [[0, 0, w.rinne * 1.7, 1], [1, 6, w.rinne * 2.1, .63]]) {
      const o0 = punkte.length / 3;
      for (let i = 0; i <= nz; i++) { const t = i / nz, sl = w.kante + aus * Math.sqrt(t) + vor, b = breite * (1 + t * .35);
        for (let k = 0; k <= nq; k++) { const u = k / nq, q = pkt(sl + Math.sin(u * 9 + lage) * 3, (u - .5) * b); punkte.push(q.x / E, w.oben - .5 - fall * t + (lage ? .05 : 0), q.y / E); uvs.push(u + lage * .37, t * 2.4 * vs); } }
      for (let i = 0; i < nz; i++) for (let k = 0; k < nq; k++) { const o = o0 + i * (nq + 1) + k; dreiecke.push(o, o + nq + 1, o + 1, o + 1, o + nq + 1, o + nq + 2); }
    }
    const wtex = leinwandTextur(128, 256, (g) => { const z3 = zufall(5), im = g.createImageData(128, 256);
      const spalte = []; for (let x = 0; x < 128; x++) spalte.push(.35 + z3() * .65);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) { const o = (y * 128 + x) * 4, rand = Math.min(1, Math.min(x, 127 - x) / 22), str = spalte[x] * (.75 + .25 * Math.sin(y / 256 * 6.283 * (2 + (x % 5)) + x)), a = rand * rand * (.45 + .5 * str);
        im.data[o] = 205 + 50 * str; im.data[o + 1] = 222 + 33 * str; im.data[o + 2] = 235 + 20 * str; im.data[o + 3] = a * 255; }
      g.putImageData(im, 0, 0);
      for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${.15 + z3() * .45})`; g.fillRect(14 + z3() * 100, z3() * 256, 1 + z3() * 2.5, 10 + z3() * 50); } }, { wiederholen: true, mipmaps: true });
    const geo = new Puffergeometrie({ punkte: new Float32Array(punkte), normalen: new Float32Array(punkte.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), uv: new Float32Array(uvs), dreiecke: new Uint32Array(dreiecke) });
    const fallNetz = new G.Netz(geo, new Material("ohne_licht", { farbe: [.82, .9, .96, .9], emission: [.05, .06, .07], transparent: true, doppelseitig: true, tiefe_schreiben: false, karten: { grund: wtex } }), "wasserfall");
    fallNetz.aussortieren = false; fallNetz.reihenfolge = 12;
    // Felsen: seitlich an der Wand (nicht vor der Fallfläche), am Kantenrand und am Beckenrand; halb im Gelände
    const felsen = [];
    const n5 = rausch2(L.kapitel * 5 + 11);
    const fels = (sl, ql, hoch, gr) => { const g = Geo.verschweissen(Geo.polyeder("ikosaeder", 1, 2), 1e-4), o1 = z2() * 50, o2 = z2() * 50;
      const gk = kantig(g, Math.floor(o1 * 1000 + o2 * 7), 12, [.45, .82], .8, .3); for (let i = 1; i < gk.punkte.length; i += 3) gk.punkte[i] *= .75;
      const q = pkt(sl, ql); felsen.push(Geo.transformieren(Geo.normalen(gk), R.m_trs([q.x / E, hoch, q.y / E], R.q_aus_achse([0, 1, 0], z2() * 6), [gr, gr * (.8 + z2() * .5), gr]))); };
    for (const seite of [-1, 1]) {
      for (let k = 0; k < 7; k++) { const ql = seite * (w.rinne * 1.35 + 20 + z2() * 200); fels(w.kante - 10 + z2() * 30, ql, w.wl + z2() * (w.oben - w.wl), 1 + z2() * 1.3); }
      for (let k = 0; k < 3; k++) fels(w.kante - 30 - z2() * 60, seite * (w.rinne * 1.25 + 10 + z2() * 30), w.oben - .3, .6 + z2() * .5);
      for (let k = 0; k < 4; k++) { const wi = (z2() * .9 + .15) * seite, r = 150 + z2() * 50; fels(w.aufprall + Math.cos(wi * 1.6) * r * .7, Math.sin(wi * 1.6) * r, w.wl - .2, .7 + z2() * .8); }
    }
    const felsNetz = new G.Netz(new Puffergeometrie(Geo.zusammenfuegen(felsen)), texMat("fels", L.ch, 1.1, [.5, .48, .45]), "wasserfallfels");
    felsNetz.schattenWerfen = true; felsNetz.schattenEmpfangen = true; felsNetz.material.durchsicht = true;
    netze.push(felsNetz, fallNetz);
    const P = pkt(w.aufprall, 0);
    blickZustand.wasserfall = { ...w, px: P.x, py: P.y, geo, uvs: Float32Array.from(uvs) };
  }
  if (bl.nadeln.length) {
    const g = kantig(Geo.verschweissen(Geo.polyeder("ikosaeder", .6, 2), 1e-4), L.kapitel * 7 + 5, 10, [.5, .8], .25, 0);   // verschweißt, senkrechte Bruchflächen (Owner 30.11.: keine Lücken, keine runden Steine)
    for (let i = 0; i < g.punkte.length; i += 3) g.punkte[i + 1] = g.punkte[i + 1] * 3.2 + .95;   // tiefer eingegraben
    const nd = new G.InstanzNetz(new Puffergeometrie(Geo.normalen(g)), texMat("felsdunkel", L.ch, 1.6, [.9, .88, .85]), bl.nadeln.length, "felsnadeln");
    bl.nadeln.forEach((q, i) => nd.setzen(i, R.m_trs(W(q.x, q.y, -10), R.q_aus_achse([0, 1, 0], q.dreh), [q.gr, q.gr * (.8 + (i % 4) * .2), q.gr])));
    nd.schattenWerfen = true; nd.schattenEmpfangen = true; nd.material.durchsicht = true;
    netze.push(nd);
  }
  return netze;
}
/** Je Bild: Vulkan raucht und bricht aus, Wasserfall fließt (UV), Gischt, Geysire speien im Takt. Nur Darstellung, keine Spiellogik. */
function blickAbgleich(zeit, dt) {
  const z = blickZustand;
  if (!z) return;
  const rauch = (x, y, h, n, farbe, steig = 40, streu = 30, leben = 2.4, groesse = 1) => { for (let i = 0; i < n && S.particles.length < 1600; i++) S.particles.push({ x: x + (Math.random() - .5) * streu, y: y + (Math.random() - .5) * streu, h, vx: (Math.random() - .5) * 20, vy: (Math.random() - .5) * 20, vh: steig * (.6 + Math.random() * .8), g: -8, color: farbe, art: "rauch", life: leben * (.7 + Math.random() * .6) * groesse, max: leben * groesse, drag: .97, update(d) { this.x += this.vx * d; this.y += this.vy * d; this.h += this.vh * d; this.vh -= this.g * d; this.life -= d; } }); };
  const tropfen = (x, y, h, n, farbe, kraft, streu) => { for (let i = 0; i < n && S.particles.length < 1600; i++) { const a = Math.random() * 6.28, r = Math.random() * streu; S.particles.push({ x, y, h, vx: Math.cos(a) * r, vy: Math.sin(a) * r, vh: kraft * (.6 + Math.random() * .7), g: 420, color: farbe, art: Math.random() < .3 ? "glut" : "funke", life: 1.6, max: 1.6, drag: .99, update(d) { this.x += this.vx * d; this.y += this.vy * d; this.h += this.vh * d; this.vh -= this.g * d; if (this.h < 0) this.life = 0; this.life -= d; } }); } };
  // Lava: Qualm, Hitzeflimmern-Dunst und aufsteigende Glutfunken
  if (z.lava.length) {
    for (let k = 0; k < 3; k++) if (Math.random() < dt * 9) { const [x, y] = z.lava[Math.floor(Math.random() * z.lava.length)]; rauch(x, y, 8, 1, Math.random() < .6 ? "#2e2622" : "#4a3c32", 35, 60, 4.5, 1.8); }
    if (Math.random() < dt * 14) { const [x, y] = z.lava[Math.floor(Math.random() * z.lava.length)]; tropfen(x, y, 4, 2, "#ff8a30", 140, 30); }
  }
  if (z.vulkan) {
    const v = z.vulkan;
    if (Math.random() < dt * 6) rauch(v.x, v.y, 600, 1, Math.random() < .5 ? "#3a3530" : "#5a524a", 70, 160, 6, 2);
    v.licht.intensitaet = 26 + Math.sin(zeit * 2.3) * 6 + Math.random() * 4;
    v.naechster -= dt;
    if (v.naechster <= 0) { v.naechster = 9 + Math.random() * 10; tropfen(v.x, v.y, 600, 60, "#ff7a20", 500, 220); rauch(v.x, v.y, 620, 26, "#2a2420", 140, 200, 7, 2.5); S.shake = Math.max(S.shake, 2); }
  }
  if (z.wasserfall) {
    const w = z.wasserfall, uv = w.geo.daten.uv;
    for (let i = 1; i < uv.length; i += 2) uv[i] = w.uvs[i] - zeit * 1.35;
    w.geo.geaendert();
    if (Math.random() < dt * 34) rauch(w.px + (Math.random() - .5) * 60 * w.dy, w.py - (Math.random() - .5) * 60 * w.dx, 6, 1, "#d4e2ea", 26, 90, 2.2, 1.3);   // Gischt am Aufprall
  }
  for (const g of z.geysire) {
    const t = (zeit + g.phase) % g.takt;
    if (t < 2.2) { tropfen(g.x, g.y, 6, 3, "#cfe9ff", 520 + Math.sin(t * 9) * 60, 40); rauch(g.x, g.y, 30, 1, "#e8f0f4", 90, 50, 2.6, 1.3); if (t - dt < 0) AudioBusSpritz(g); }
    else if (Math.random() < dt * 2) rauch(g.x, g.y, 4, 1, "#d8e4ea", 25, 30, 2, 1);
  }
}
let AudioBusSpritz = () => {};
export function geysirKlang(f) { AudioBusSpritz = f; }

function portaleBauen(L) {
  return L.portale.map((p, i) => {
    const g = new G.Gruppe("portal" + i);
    const s = new G.Sprite(new Material("sprite", { farbe: [1, 1, 1, 1], transparent: true, groesse: 2.4, karten: { grund: T.portal || T.weiss } }), "portal-sprite");
    s.anker = [.5, .12];
    const asp = T.portal ? (T.portal.hoehe || 1) / (T.portal.breite || 1) : 1;
    s.skalierung = [1, asp, 1];
    const r = new G.Netz(new Puffergeometrie(Geo.torus(1.0, .05, 40, 6)), new Material("ohne_licht", { farbe: [0, 0, 0], emission: [3, .4, .6] }), "portal-ring");
    r.drehung = QX; r.verschiebung = [0, .06, 0];
    g.anhaengen(r, s);
    g.ring = r;
    const hl = (L.bauwerke.hoehlen || []).find((h) => Math.hypot(h.x - p.x, h.y - p.y) < 2);   // vor die Höhlenöffnung (Owner 30.11.: Portal halb verdeckt)
    g.verschiebung = hl ? W(p.x - hl.dx * 35, p.y - hl.dy * 35) : W(p.x, p.y);
    return g;
  });
}

function minimapBauen(L) {
  const b = 240, h = Math.round(240 * L.H / L.B);
  const c = document.createElement("canvas"); c.width = b; c.height = h;
  const g = c.getContext("2d"), img = g.createImageData(b, h);
  const tint = hex(L.ch.ground[1]);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    const mx = x / b * L.B, my = y / h * L.H, hh = hoeheBei(L, mx, my);
    let f = clamp(.55 + hh * .09, .3, 1.2);
    let col = tint.map((v) => v * 255 * f * 1.6);
    if (L.wasser !== null && hh < L.wasser) col = [20, 50, 70];
    if (L.lava && hh < -.9) col = [160, 60, 10];
    const o = (y * b + x) * 4; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "rgba(200,170,120,.9)"; g.lineWidth = Math.max(2, WEG_BREITE / L.B * b);
  for (const s of L.strecken) { g.beginPath(); s.pl.forEach((p, i) => (i ? g.lineTo(p.x / L.B * b, p.y / L.H * h) : g.moveTo(p.x / L.B * b, p.y / L.H * h))); g.stroke(); }
  g.fillStyle = "rgba(0,0,0,.35)";
  for (const r of L.requisiten) if (r.innen && r.art === "baum") { g.beginPath(); g.arc(r.x / L.B * b, r.y / L.H * h, 1.6, 0, 7); g.fill(); }
  return { bild: c, b, h };
}

function levelAufbauen() {
  const L = S.level;
  if (!L) return;
  freigeben(gelaende); freigeben(wasser);
  for (const n of florNetze) freigeben(n);
  for (const n of wegNetze) freigeben(n);
  for (const p of portale) p.loesen();
  for (const [, k] of turmKnoten) k.loesen();
  truemmerLeeren();
  turmKnoten.clear();
  gelaende = gelaendeBauen(L);
  wegNetze = wegeBauen(L);
  wasser = wasserBauen(L);
  florNetze = vegetationBauen(L);
  feinNetze = florNetze.filter((n) => ["gras", "kiesel", "wasserpflanzen", "seerosenblueten"].includes(n.name));   // nur in der Nähe zeichnen (GPU: 15 -> 5 ms in der Übersicht, Messung 30.11.2026)
  portale = portaleBauen(L);
  for (const n of bauwerkNetze) freigeben(n);
  bauwerkNetze = bauwerkeBauen(L);
  szene.anhaengen(gelaende, ...wegNetze, ...portale, ...bauwerkNetze);
  if (wasser) szene.anhaengen(wasser);
  szene.anhaengen(...florNetze);
  reaktor.verschiebung = W(L.reaktor.x, L.reaktor.y);
  reaktorLicht.verschiebung = W(L.reaktor.x, L.reaktor.y, 70);
  stimmungSetzen(L);
  sonne.schatten.ausdehnung = Math.max(L.B, L.H) / E * .62;
  sonne.schatten.fern = 300;
  minimap = minimapBauen(L);
  kameraStart();
  kamHinder = [];   // Kamerakollision: Kreis (Weltmaß) und Oberkante je Baum, Findling, Felsnadel
  for (const r of L.requisiten) {
    if (r.art === "baum") { const s2 = (r.innen ? 1.15 : 1.6) * r.gr; kamHinder.push({ x: r.x / E, z: r.y / E, r: 1.25 * s2, oben: r.h + 3.1 * s2 }); }
    else if (r.art === "fels") { const s2 = r.gr * (r.innen ? 1.3 : 2.3); kamHinder.push({ x: r.x / E, z: r.y / E, r: .55 * s2 * 1.3, oben: r.h + .5 * s2 * 1.3 }); }
  }
  for (const q of (L.blick && L.blick.nadeln) || []) kamHinder.push({ x: q.x / E, z: q.y / E, r: .6 * q.gr, oben: gh(q.x, q.y) + 3.6 * q.gr });
  levelGebaut = L;
}

// -- Szenario-Stimmung je Kapitel (Owner 30.11.2026: '11 verschiedene Szenarien'): Tageszeit, Himmel, Sonne, Umgebung, Dunst --------------------------
// h: Himmel [Horizont, Zenit], s: Sonne [Richtung, Farbe, Stärke], u: Umgebung [Himmel, Boden, Stärke], d: Dunstdichte, b: Belichtung
const STIMMUNG = {
  chlorophyll: { name: "Waldtal am Morgen", h: [[.55, .66, .78], [.16, .32, .62]], s: [[-.55, .72, .42], [1, .94, .82], 2.1], u: [[.42, .52, .64], [.1, .09, .06], .9], d: 0.006, b: 1.1 },
  ember: { name: "Glutsteppe im Abendrot", h: [[.95, .5, .25], [.25, .12, .16]], s: [[-.8, .32, .3], [1, .55, .3], 2.2], u: [[.55, .36, .3], [.14, .07, .04], .7], d: 0.007, b: 1.05 },
  glass: { name: "Nebelsumpf", h: [[.5, .6, .62], [.28, .36, .4]], s: [[-.3, .82, .48], [.82, .92, 1], 1.0], u: [[.4, .5, .54], [.06, .08, .07], .75], d: .011, b: .95 },
  bone: { name: "Wüstencanyon zur Mittagszeit", h: [[.86, .82, .72], [.32, .52, .82]], s: [[-.2, .95, .25], [1, .96, .86], 2.4], u: [[.5, .52, .56], [.26, .2, .14], .65], d: .004, b: .88 },
  neon: { name: "Leuchtpilzwald bei Nacht", h: [[.05, .1, .14], [.01, .02, .05]], s: [[.4, .6, -.5], [.45, .6, 1], .55], u: [[.1, .18, .26], [.03, .05, .04], .55], d: 0.008, b: 1.35 },
  char: { name: "Brennender Wald im Rauch", h: [[.42, .32, .26], [.16, .12, .12]], s: [[-.6, .45, .5], [1, .62, .38], 1.3], u: [[.36, .28, .24], [.12, .05, .03], .75], d: 0.011, b: 1.1 },
  iron: { name: "Festungsruinen unter Wolken", h: [[.5, .53, .58], [.26, .3, .36]], s: [[-.45, .8, -.4], [.85, .9, 1], 1.5], u: [[.38, .42, .48], [.08, .08, .08], .6], d: .007, b: .9 },
  umbra: { name: "Obstgarten in der Dämmerung", h: [[.7, .4, .48], [.16, .12, .3]], s: [[.75, .25, .4], [1, .5, .55], 1.3], u: [[.34, .28, .44], [.06, .04, .06], .7], d: .006, b: 1.05 },
  molten: { name: "Vulkan bei Nacht", h: [[.3, .07, .04], [.03, .015, .02]], s: [[-.5, .5, .5], [1, .5, .3], .6], u: [[.22, .12, .1], [.18, .05, .01], .45], d: .007, b: 1.05 },
  singularity: { name: "Kristallhain unter fremdem Himmel", h: [[.22, .14, .38], [.03, .02, .1]], s: [[.3, .7, .6], [.7, .65, 1], 1.3], u: [[.26, .22, .42], [.05, .04, .08], .6], d: .005, b: 1.0 },
  apex: { name: "Reaktorgarten in der goldenen Stunde", h: [[.95, .78, .45], [.3, .45, .55]], s: [[-.75, .4, .5], [1, .82, .55], 2.3], u: [[.5, .55, .45], [.14, .12, .06], .85], d: 0.005, b: 1.1 }
};
// Wolken (Owner 30.11.2026: 'Wetter Wolken, passend zu level, tageszeit etc'): Grundbedeckung je Kapitel, Wetter legt zu und verdunkelt
// [Bedeckung +, Helligkeit ×, Farbstich]; Farben aus Sonnenfarbe/-stärke (Tageszeit) und Horizont, Zug mit dem Wind.
const WOLKEN_THEMA = { chlorophyll: .38, ember: .3, glass: .55, bone: .1, neon: .32, char: .62, iron: .72, umbra: .45, molten: .5, singularity: .36, apex: .3 };
const WOLKEN_WETTER = { regen: [.46, .5], gewitter: [.56, .34], nebel: [.3, .8], asche: [.28, .58, [.9, .88, .86]], rauch: [.32, .42, [1, .85, .7]],
  staub: [.22, .72, [1.1, .9, .65]], glut: [.05, .85, [1.25, .7, .45]], sporen: [0, .9, [.85, 1, 1]], kristall: [0, 1, [.9, .9, 1.15]] };
const wolkenIst = { deckung: -1, licht: 1, stich: [1, 1, 1], zug: [0, 0] };
function wolkenAbgleich(dt) {
  if (!S.level) return;
  const th = S.level.ch.theme, st = STIMMUNG[th] || STIMMUNG.chlorophyll;
  const ww = (S.scene !== "menu" && S.scene !== "intro" && WOLKEN_WETTER[S.wetter]) || [0, 1];
  const zielD = Math.min(.95, (WOLKEN_THEMA[th] ?? .35) + ww[0]), zielS = ww[2] || [1, 1, 1];
  const k = wolkenIst.deckung < 0 ? 1 : Math.min(1, dt * .2);   // Wetterwechsel zieht in einigen Sekunden auf
  if (wolkenIst.deckung < 0) wolkenIst.deckung = zielD;
  wolkenIst.deckung += (zielD - wolkenIst.deckung) * k; wolkenIst.licht += (ww[1] - wolkenIst.licht) * k;
  wolkenIst.stich = wolkenIst.stich.map((v, i) => v + (zielS[i] - v) * k);
  const tempo = 1.4 * (renderer.wind || 1);
  wolkenIst.zug[0] = (wolkenIst.zug[0] - .8 * tempo * dt) % 1e4; wolkenIst.zug[1] = (wolkenIst.zug[1] - .6 * tempo * dt) % 1e4;
  const [hz, ze] = st.h, sf = st.s[1], ss = Math.min(1.3, st.s[2] * .5), li = wolkenIst.licht, sc = wolkenIst.stich;
  const hell = sf.map((v, i) => (v * ss * .8 + hz[i] * .4) * li * sc[i]);
  const dunkel = hz.map((v, i) => (v * .5 + ze[i] * .3 + st.u[1][i] * .5) * (.4 + .6 * li) * sc[i]);
  const n = Math.hypot(...st.s[0]);
  if (umgebung) umgebung.intensitaet = st.u[2] * (.68 + .32 * li);   // bedeckt: weniger Himmelslicht
  renderer.wolken = { deckung: wolkenIst.deckung, dichte: .6 + .38 * wolkenIst.deckung, hoehe: 70, skala: 17, zug: wolkenIst.zug,
    schatten: (.72 + .22 * wolkenIst.deckung) * Math.min(1, ss + .25), hell, dunkel, sonne: st.s[0].map((v) => v / n) };
  if (window.__wolkenAus) renderer.wolken = null;   // Prüfschalter (Vorher/Nachher)
}
function stimmungSetzen(L) {
  const st = STIMMUNG[L.ch.theme] || STIMMUNG.chlorophyll;
  const n = Math.hypot(...st.s[0]); sonne.richtung = st.s[0].map((v) => v / n); sonne.farbe = st.s[1]; sonne.intensitaet = st.s[2];
  umgebung.farbe = st.u[0]; umgebung.boden = st.u[1]; umgebung.intensitaet = st.u[2];
  renderer.belichtung = st.b;
  const [hz, ze] = st.h;
  if (himmel) { const g = himmel.geometrie.daten, f = []; for (let i = 0; i < g.punkte.length; i += 3) { const t = Math.pow(Math.max(0, g.punkte[i + 1] / 320), .6); f.push(hz[0] * (1 - t) + ze[0] * t, hz[1] * (1 - t) + ze[1] * t, hz[2] * (1 - t) + ze[2] * t, 1); } g.farben = f; himmel.geometrie.geaendert(); }
  szene.nebel = { art: "exponentiell", farbe: hz.map((v, i) => v * .5 + st.u[1][i] * .6), dichte: st.d }; nebelBasis = st.d;   // Dunst gedämpft (Prüfbild 30.11.: zu milchig)
  szene.hintergrund = [...hz, 1];
  L.stimmung = st.name;
}

// -- Kamera -------------------------------------------------------------------------------------------------------------------------------------
export const cam = { fx: 0, fy: 0, yaw: 0, pitch: 52 * Math.PI / 180, dist: 60, zielDist: 60 };
function kameraStart() {
  const L = S.level;
  // Fokus auf die Mitte aller Wege, Abstand so, dass die Wege ins Bild passen
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of L.strecken) for (const p of s.pl) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  cam.fx = (x0 + x1) / 2; cam.fy = (y0 + y1) / 2 + 80; cam.yaw = 0; cam.pitch = 56 * Math.PI / 180;
  cam.dist = cam.zielDist = Math.max((x1 - x0) * .62, (y1 - y0) * 1.0) / E;
}
function grenzen() {
  const L = S.level;
  if (!L) return;
  cam.fx = clamp(cam.fx, 0, L.B); cam.fy = clamp(cam.fy, 0, L.H);
  cam.pitch = clamp(cam.pitch, 18 * Math.PI / 180, 86 * Math.PI / 180);
  const maxD = Math.max(L.B, L.H) / E * .9;
  cam.dist = clamp(cam.dist, 5, maxD);
}
let wackel = [0, 0];
let kamHinder = [];
function kameraFrei(p) {   // Kamera über Kronen/Steine heben, falls sie darin landet (Owner 30.11.)
  for (const h of kamHinder) {
    const dx = p[0] - h.x, dz = p[2] - h.z;
    if (dx * dx + dz * dz < h.r * h.r && p[1] < h.oben + .5) p[1] = h.oben + .5;
  }
}
function kameraSetzen() {
  grenzen();
  const f = [cam.fx / E + wackel[0], gh(cam.fx, cam.fy), cam.fy / E + wackel[1]];
  const cp = Math.cos(cam.pitch);
  kamera.verschiebung = [f[0] + Math.sin(cam.yaw) * cp * cam.dist, f[1] + Math.sin(cam.pitch) * cam.dist, f[2] + Math.cos(cam.yaw) * cp * cam.dist];
  // nie unter das Gelände
  const boden = gh(kamera.verschiebung[0] * E, kamera.verschiebung[2] * E) + 1.2;
  if (kamera.verschiebung[1] < boden) kamera.verschiebung[1] = boden;
  if (S.scene !== "menu" && S.scene !== "intro") kameraFrei(kamera.verschiebung);
  kamera.nah = Math.max(.1, cam.dist * .01);
  kamera.blickAuf(f);
  kamera.weltAktualisieren();
}
const groesse = () => ({ Wd: leinwand.clientWidth || innerWidth, Hd: leinwand.clientHeight || innerHeight });

/** Strahl durch einen Bildschirmpunkt (CSS-Pixel) -> Schnitt mit dem Gelände (Kartenpunkte) oder null. */
export function bildschirmZuKarte(px, py) {
  if (!kamera || !S.level) return null;
  const { Wd, Hd } = groesse();
  const inv = R.m_invers(kamera.matrizen(Wd / Hd).blick_projektion);
  const nx = 2 * px / Wd - 1, ny = 1 - 2 * py / Hd;
  const a = R.m_projizieren(inv, [nx, ny, -1]), b = R.m_projizieren(inv, [nx, ny, 1]);
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
  const r = d.map((v) => v / l);
  let t0 = 0, t = 0, schritt = Math.max(.3, cam.dist / 120);
  const unter = (t) => { const p = [a[0] + r[0] * t, a[1] + r[1] * t, a[2] + r[2] * t]; return p[1] < gh(p[0] * E, p[2] * E); };
  for (let k = 0; k < 2000; k++) { t += schritt; if (unter(t)) break; t0 = t; if (t > 600) return null; }
  for (let k = 0; k < 24; k++) { const m = (t0 + t) / 2; if (unter(m)) t = m; else t0 = m; }
  return { x: (a[0] + r[0] * t) * E, y: (a[2] + r[2] * t) * E };
}

/** Kartenpunkt (Höhe h in Punkten über Grund) -> Basis-Koordinaten der Oberfläche (1280 x 720), oder null. */
export function karteZuHud(x, y, h = 0) {
  if (!kamera) return null;
  const { Wd, Hd } = groesse();
  const bp = kamera.matrizen(Wd / Hd).blick_projektion;
  const w = W(x, y, h);
  const cw = bp[12] * w[0] + bp[13] * w[1] + bp[14] * w[2] + bp[15];
  if (cw <= 0) return null;
  const q = R.m_projizieren(bp, w);
  if (q[0] < -1.3 || q[0] > 1.3 || q[1] < -1.3 || q[1] > 1.3) return null;
  return { x: ((q[0] + 1) / 2 * Wd - S.ox) / S.scale, y: ((1 - q[1]) / 2 * Hd - S.oy) / S.scale };
}
export function hudMassstab(x, y) {
  const a = karteZuHud(x - 20, y), b = karteZuHud(x + 20, y);
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) / 40 : 1;
}

/** Linke Taste ziehen: der gegriffene Bodenpunkt folgt dem Zeiger. */
export function kameraVerschieben(sx0, sy0, sx1, sy1) {
  const a = bildschirmZuKarte(sx0, sy0), b = bildschirmZuKarte(sx1, sy1);
  if (!a || !b) return;
  cam.fx += a.x - b.x; cam.fy += a.y - b.y;
  grenzen();
}
/** Mitteltaste ziehen: um den Fokus drehen und neigen. */
export function kameraDrehen(dx, dy) { cam.yaw -= dx * .006; cam.pitch += dy * .005; grenzen(); }
/** Mausrad: Zoom auf den Punkt unter dem Zeiger (der Punkt bleibt unter dem Zeiger). */
export function kameraZoom(delta, sx, sy) {
  const vor = bildschirmZuKarte(sx, sy);
  cam.dist *= Math.exp(delta * .0012);
  grenzen();
  kameraSetzen();
  const nach = bildschirmZuKarte(sx, sy);
  if (vor && nach) { cam.fx += vor.x - nach.x; cam.fy += vor.y - nach.y; grenzen(); }
}
export function kameraFokus(x, y) { cam.fx = x; cam.fy = y; grenzen(); }
/** Bodenfläche im Bild (vier Ecken, Kartenpunkte) für die Minikarte. */
export function kameraFussabdruck() {
  const { Wd, Hd } = groesse();
  return [[0, Hd * .08], [Wd, Hd * .08], [Wd, Hd * .9], [0, Hd * .9]].map(([x, y]) => bildschirmZuKarte(x, y)).filter(Boolean);
}

// -- Abgleich je Bild -----------------------------------------------------------------------------------------------------------------------------
function turmAbgleich(zeit) {
  const lebend = new Set(S.towers);
  for (const [t, k] of turmKnoten) if (!lebend.has(t)) { if (t.hp <= 0) turmZerlegen(k); k.loesen(); turmKnoten.delete(t); }   // zerstört: Trümmer fliegen
  for (const t of S.towers) {
    let k = turmKnoten.get(t);
    const schl = `${t.key}|${t.level >= 4 ? 2 : t.level >= 2 ? 1 : 0}|${Math.min(5, t.mountCount)}|${t.spec || ""}`;
    if (!k || k.schl !== schl) {
      if (k) k.loesen();
      k = turmModell(t);
      k.verschiebung = [t.x / E, 0, t.y / E];
      k.schl = schl;
      szene.anhaengen(k);
      turmKnoten.set(t, k);
    }
    turmAnimieren(k, t, zeit, gh(t.x, t.y));
    if (t.baut > 0 && Math.random() < .35) teilchenFunken(t);
  }
}
let funkenQ = [];
function teilchenFunken(t) { funkenQ.push(t); }

function gegnerAbgleich() {
  const lebend = new Set(S.enemies);
  for (const [e, k] of gegnerKnoten) if (!lebend.has(e)) { k.loesen(); gegnerKnoten.delete(e); }
  const schar = [], jetzt = performance.now() / 1000;
  for (const e of S.enemies) {
    let k = gegnerKnoten.get(e);
    // Lebende 3D-Gegner als Instanzen (schar3d.js); eigener Knoten erst beim Sterben
    if (SCHAR_AN && e.alive && !k && !AUFRECHT.has(e.type)) {
      if (e._hd === undefined) e._hd = Math.atan2(e.hy, e.hx);
      let dh = Math.atan2(e.hy, e.hx) - e._hd;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      e._hd += dh * Math.min(1, S.dt * 8);
      let gr = e.r * 3.5 / E * (e.boss ? 1.1 : e.def.size), hoch = 0;
      if (e.spawnIn > 0) { const q = 1 - e.spawnIn / .6; gr *= .3 + .7 * q; hoch = (1 - q) * -.4; }
      const grund = gh(e.x, e.y), boden = e.aufBruecke ? Math.max(grund, e.hBahn + .33) : grund;
      e.hudHoehe = (boden - grund) * E;
      const flug = e.def.fly ? 1.7 + Math.sin(e.phase * 2.6) * .18 : 0;
      const dreh = R.q_mal(R.q_aus_achse([0, 1, 0], -(e._hd + Math.PI / 2)), R.q_aus_achse([0, 0, 1], e.def.fly ? Math.sin(e.phase * 1.7) * .12 : 0));
      schar.push({ e, tex: T["e-" + e.type] || T.weiss, M: R.m_trs([e.x / E, boden + hoch + flug, e.y / E], dreh, [gr, gr, gr]) });
      continue;
    }
    if (!k) {
      const tex = T["e-" + e.type] || T.weiss;
      if (AUFRECHT.has(e.type)) {
        k = new G.Sprite(new Material("sprite", { farbe: [1, 1, 1, 1], transparent: true, groesse: 1, karten: { grund: tex } }), "gegner");
        k.anker = [.5, .04]; k.aufrecht = true;
      } else {
        // beleuchtet (Sonne, Schatten der Bäume) statt flach leuchtend
        // 3D-Insekt mit Haut aus dem Kai-Image-Foto (Owner 30.11.2026), Rückfall: Wölbkörper aus dem Umriss
        let ins = null; try { ins = insektBauen(e.type, tex, e.def); } catch (err) { console.warn("insekt", e.type, err); }
        const kg = ins ? null : koerperGeo(e.type, tex);
        if (ins) { k = ins.wurzel; k.ins = ins; }
        else if (kg) {
          k = new G.Netz(kg, new Material("physikalisch", { farbe: [1.15, 1.15, 1.15, 1], metall: .15, rauheit: .42, alpha_schwelle: .3, karten: { grund: tex } }), "gegner");
          k.koerper = true; k.schattenWerfen = true;
        } else k = new G.Netz(EBENE || (EBENE = new Puffergeometrie(Geo.ebene(1, 1))), new Material("lambert", { farbe: [1.25, 1.25, 1.25, 1], transparent: true, doppelseitig: true, karten: { grund: tex } }), "gegner");
        if (!k.ins) k.schattenEmpfangen = true;
      }
      k.asp = (tex.hoehe || 1) / (tex.breite || 1);
      k.heading = e._hd !== undefined ? e._hd : Math.atan2(e.hy, e.hx);
      if (k.ins && e.beinWeg !== undefined && k.ins.beine[e.beinWeg]) { k.ins.beine[e.beinWeg].g.sichtbar = false; k.ins.beinWeg = true; }   // in der Schar verlorenes Bein bleibt weg
      k.reihenfolge = 10;
      szene.anhaengen(k);
      gegnerKnoten.set(e, k);
    }
    const ziel = Math.atan2(e.hy, e.hx);
    let d = ziel - k.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    k.heading += d * Math.min(1, S.dt * 8);
    const basis = e.r * 3.5 / E * (e.boss ? 1.1 : e.def.size);
    const lauf = Math.sin(e.phase * (e.speed / 9)) * .06;
    let gr = basis, alpha = 1, hoch = 0;
    if (!e.alive) { const q = clamp(e.dying / (e.dyingMax || .45), 0, 1); gr *= 1 + (1 - q) * .4; alpha = q; }
    if (e.spawnIn > 0) { const q = 1 - e.spawnIn / .6; gr *= .3 + .7 * q; alpha = q; hoch = (1 - q) * -.4; }     // steigt aus dem Portal
    const boden = e.aufBruecke ? Math.max(gh(e.x, e.y), e.hBahn + .33) : gh(e.x, e.y);   // auf Brücke/Überführung über dem Deck statt am Grund (30.11.2026)
    e.hudHoehe = (boden - gh(e.x, e.y)) * E;
    const y = boden + hoch + (e.def.fly ? .7 + Math.sin(e.phase * 3) * .12 : .05 + Math.abs(lauf) * .3);
    k.verschiebung = [e.x / E, y, e.y / E];
    if (k.ins) {
      // Flieger in Flughöhe mit Schwanken; beim Tod Absturz mit Trudeln
      const sturz = !e.alive && e.absturz ? Math.min(1, (1 - e.dying / (e.dyingMax || 1)) * 1.8) : 0;
      const flug = e.def.fly ? (1.7 + Math.sin(e.phase * 2.6) * .18) * (1 - sturz * sturz) : 0;
      k.verschiebung[1] = boden + hoch + flug;
      k.drehung = R.q_mal(R.q_aus_achse([0, 1, 0], -(k.heading + Math.PI / 2) + sturz * 5), R.q_aus_achse([0, 0, 1], e.def.fly && e.alive ? Math.sin(e.phase * 1.7) * .12 : 0));
      const gi = e.alive ? gr : basis; k.skalierung = [gi, gi, gi];
      insektAnimieren(k.ins, e, performance.now() / 1000);
      truemmerPruefen(k.ins, e, gi);
    }
    else if (k.aufrecht) { k.winkel = lauf * .8; k.skalierung = [gr * .85 * (1 + lauf * .4), gr * .85 * k.asp * (1 - lauf * .4), 1]; }
    else if (k.koerper) {
      // Laufen: leichtes Wiegen um die Längsachse, Nicken, Atmen des Panzers; Körper über dem Boden (Unterseite)
      const wiegen = Math.sin(e.phase * (e.speed / 9) * 2) * .07, nicken = Math.cos(e.phase * (e.speed / 9)) * .04;
      k.drehung = R.q_mal(R.q_mal(R.q_aus_achse([0, 1, 0], -(k.heading + Math.PI / 2) + lauf * .5), QX), R.q_mal(R.q_aus_achse([0, 1, 0], wiegen), R.q_aus_achse([1, 0, 0], nicken)));
      k.skalierung = [gr * (1 - lauf * .3), gr * k.asp * (1 + lauf * .3), gr * (1 + Math.sin(e.phase * 2.1) * .04)];
      k.verschiebung[1] += gr * .11;
      const m2 = k.material, tr = alpha * (e.phased > 0 ? .45 : 1) < .999;
      if (m2.transparent !== tr) { m2.transparent = tr; m2.alpha_schwelle = tr ? 0 : .3; }
    }
    else { k.drehung = R.q_mal(R.q_aus_achse([0, 1, 0], -(k.heading + Math.PI / 2) + lauf), QX); k.skalierung = [gr * (1 - lauf), gr * k.asp * (1 + lauf), 1]; }
    const fl = e.alive && e.flash > 0 ? 1.4 : 0, ph = e.phased > 0 ? .45 : 1;   // Trefferblitz nur lebend (sonst bleibt der Sterbende weiß)
    if (k.ins) {
      const st = e.slow > 0 ? [0, .25, .05] : [0, 0, 0], br = e.burn > 0 ? [.4, .12, 0] : [0, 0, 0], po = e.poison > 0 ? [.18, 0, .3] : [0, 0, 0];
      insektFarbe(k.ins, [fl + st[0] + br[0] + po[0], fl + st[1] + br[1] + po[1], fl + st[2] + br[2] + po[2]], (e.alive ? alpha : 1) * ph, e);
      continue;
    }
    const m = k.material;
    m.farbe = k.aufrecht ? [1, 1, 1, alpha * ph] : k.koerper ? [1.15, 1.15, 1.15, alpha * ph] : [1.25, 1.25, 1.25, alpha * ph];
    const st = e.slow > 0 ? [0, .25, .05] : [0, 0, 0], br = e.burn > 0 ? [.4, .12, 0] : [0, 0, 0], po = e.poison > 0 ? [.18, 0, .3] : [0, 0, 0];
    m.emission = [fl + st[0] + br[0] + po[0], fl + st[1] + br[1] + po[1], fl + st[2] + br[2] + po[2]];
  }
  if (SCHAR_AN) scharAbgleich(szene, schar, jetzt);
}

function bandRein(feld, a, b, breite, c, alpha0, alpha1 = alpha0) {
  const kam = kamera.weltPosition();
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const m = [(a[0] + b[0]) / 2 - kam[0], (a[1] + b[1]) / 2 - kam[1], (a[2] + b[2]) / 2 - kam[2]];
  let s = [d[1] * m[2] - d[2] * m[1], d[2] * m[0] - d[0] * m[2], d[0] * m[1] - d[1] * m[0]];
  const l = Math.hypot(...s) || 1;
  s = s.map((v) => v / l * breite / 2);
  const i0 = feld.p.length / 3;
  feld.p.push(a[0] - s[0], a[1] - s[1], a[2] - s[2], a[0] + s[0], a[1] + s[1], a[2] + s[2], b[0] + s[0], b[1] + s[1], b[2] + s[2], b[0] - s[0], b[1] - s[1], b[2] - s[2]);
  feld.u.push(.5, 0, .5, 1, .5, 1, .5, 0);
  feld.c.push(...c, alpha0, ...c, alpha0, ...c, alpha1, ...c, alpha1);
  feld.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}
/** Fläche am Boden, an den vier Ecken der Geländehöhe folgend. */
function bodenQuad(feld, x, y, r, c, a, h = .03, dreh = 0) {
  const i0 = feld.p.length / 3, co = Math.cos(dreh), si = Math.sin(dreh);
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = x + (u * co - v * si) * r, py = y + (u * si + v * co) * r;
    feld.p.push(px / E, gh(px, py) + h, py / E);
  }
  feld.u.push(0, 0, 1, 0, 1, 1, 0, 1);
  feld.c.push(...c, a, ...c, a, ...c, a, ...c, a);
  feld.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}
function geoSetzen(geo, feld) {
  if (!feld.i.length) geo.daten = { punkte: [0, -99, 0, 0, -99, 0, 0, -99, 0], farben: new Array(12).fill(0), uv: new Array(6).fill(0), dreiecke: [0, 1, 2] };
  else geo.daten = { punkte: new Float32Array(feld.p), farben: new Float32Array(feld.c), uv: new Float32Array(feld.u), dreiecke: new Uint32Array(feld.i) };
  geo.geaendert();
}
const farbCache = new Map();
const lc = (c) => { let v = farbCache.get(c); if (!v) { v = lin(c); farbCache.set(c, v); } return v; };

function kreisAmBoden(feld, x, y, rad, c, a, breite = .12) {
  const n = Math.max(24, Math.min(96, Math.round(rad / 6)));
  let vor = null;
  for (let i = 0; i <= n; i++) {
    const w = i / n * Math.PI * 2, px = x + Math.cos(w) * rad, py = y + Math.sin(w) * rad, p = [px / E, gh(px, py) + .08, py / E];
    if (vor) bandRein(feld, vor, p, breite, c, a);
    vor = p;
  }
}

function effekte(zeit) {
  const B = { p: [], u: [], c: [], i: [] };
  for (const b of S.beams) {
    const a = clamp(b.life / b.max, 0, 1), c = lc(b.color);
    const p0 = W(b.x1, b.y1, b.h1), p1 = W(b.x2, b.y2, b.h2);
    const zweige = b.zweige || 0, teile = b.jag ? 7 : 1;
    for (let z = 0; z <= zweige; z++) {
      let vor = p0;
      for (let i = 1; i <= teile; i++) {
        const t = i / teile;
        let q = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
        if (b.jag && i < teile) { const r = Math.sin(b.seed + i * 12.9 + z * 31 + zeit * 45) * b.jag / E * (z ? 1.6 : 1); q = [q[0] + r, q[1] + Math.abs(r) * .6, q[2] - r * .7]; }
        bandRein(B, vor, q, b.width * (z ? 1.2 : 2.2) / E, c.map((v) => v * 2.2), a * (z ? .3 : .55));
        if (!z) bandRein(B, vor, q, b.width * .6 / E, [3, 3, 3], a);
        vor = q;
      }
    }
  }
  const kug = [], gra = [];
  for (const s of S.shots) {
    const c = lc(s.key === "FLAME" ? "#ff8a2a" : s.def.color);
    for (let i = 1; i < s.trail.length; i++) {
      const a = s.trail[i - 1], b = s.trail[i], q = i / s.trail.length;
      bandRein(B, W(a.x, a.y, a.h), W(b.x, b.y, b.h), s.r * 1.8 * q / E, c.map((v) => v * 2), q * .6);
    }
    kug.push([s.x, s.y, s.h, s.key === "FLAME" ? [5, 2, .4] : [2.2, .8, 3], s.key === "FLAME" ? .16 + Math.random() * .04 : .13]);
  }
  for (const s of S.shells) {
    for (let i = 1; i < s.trail.length; i++) {
      const a = s.trail[i - 1], b = s.trail[i], q = i / s.trail.length;
      bandRein(B, W(a.x, a.y, a.h), W(b.x, b.y, b.h), 5 * q / E, [1.4, .9, .3], q * .5);
    }
    gra.push(s);
  }
  for (const r of S.rings) {
    const q = 1 - r.life / r.max, rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - q, 3));
    kreisAmBoden(B, r.x, r.y, rad, lc(r.color).map((v) => v * 2), (1 - q) * .9, .16 + q * .2);
  }
  // Reichweite: gewählter Turm oder Bauvorschau
  if (S.selectedTower) kreisAmBoden(B, S.selectedTower.x, S.selectedTower.y, S.selectedTower.range, lc(S.selectedTower.def.color).map((v) => v * 1.6), .7, .1);
  else if (S.buildMode && S.mouse.onMap) kreisAmBoden(B, S.mouse.x, S.mouse.y, SIGNALS[S.selectedBuild].range, lc(SIGNALS[S.selectedBuild].color).map((v) => v * 1.4), .5, .08);
  geoSetzen(baenderGeo, B);

  // Instanzen Kugeln/Granaten/Dornen
  let i = 0;
  for (const [x, y, h, c, r] of kug) { if (i >= kugeln.anzahl) break; kugeln.setzen(i++, R.m_trs(W(x, y, h), [0, 0, 0, 1], [r, r, r]), c); }
  while (i < kugeln.anzahl && kugeln.matrizen[i * 16] !== 0) kugeln.setzen(i++, R.m_trs([0, -99, 0], [0, 0, 0, 1], [0, 0, 0]));
  let g = 0;
  if (!T["fx-4-0"]) for (const s of gra) { if (g >= granaten.anzahl) break; granaten.setzen(g++, R.m_trs(W(s.x, s.y, s.h), R.q_aus_achse([1, 0, 0], s.dreh), [1, 1, 1])); }
  while (g < granaten.anzahl && granaten.matrizen[g * 16] !== 0) granaten.setzen(g++, R.m_trs([0, -99, 0], [0, 0, 0, 1], [0, 0, 0]));
  let d = 0;
  for (const sp of S.spikes) {
    const q = 1 - sp.life / sp.max, raus = q < .15 ? q / .15 : q > .7 ? (1 - q) / .3 : 1;
    for (let k = 0; k < sp.n && d < dornen.anzahl; k++) {
      const a = sp.dreh + k * 2.4, r = (k ? 10 + (k % 3) * 9 : 0), px = sp.x + Math.cos(a) * r, py = sp.y + Math.sin(a) * r;
      const s = sp.gr * (k ? .7 : 1.1) * Math.max(.01, raus);
      const kipp = R.q_mal(R.q_aus_achse([0, 1, 0], a), R.q_aus_achse([0, 0, 1], k ? .45 : 0));
      dornen.setzen(d++, R.m_trs(W(px, py, -6), kipp, [1, s, 1]));
    }
  }
  while (d < dornen.anzahl && dornen.matrizen[d * 16] !== 0) dornen.setzen(d++, R.m_trs([0, -99, 0], [0, 0, 0, 1], [0, 0, 0]));

  // Flecken, Schatten der Gegner
  const F = { p: [], u: [], c: [], i: [] };
  for (const dc of S.decals) { const a = clamp(dc.life / dc.max, 0, 1); bodenQuad(F, dc.x, dc.y, dc.r * (1.6 - a * .4), lc(dc.color).map((v) => v * .35), .6 * a, .045); }
  geoSetzen(fleckenGeo, F);
  const SCH = { p: [], u: [], c: [], i: [] };
  for (const e of S.enemies) {
    if (e.aufBruecke) continue;   // Bodenschatten nicht unter der Brücke
    const a = e.alive ? (e.spawnIn > 0 ? 1 - e.spawnIn / .6 : 1) : clamp(e.dying / (e.dyingMax || .45), 0, 1);
    bodenQuad(SCH, e.x + 4, e.y + 5, e.r * 1.5 * (e.boss ? 1.1 : e.def.size), [1, 1, 1], (e.def.fly ? .45 : .8) * a, .05);
  }
  geoSetzen(schattenGeo, SCH);
  bauplaetze(zeit);

  // Teilchen (inkl. Baufunken)
  for (const t of funkenQ) { const a = Math.random() * 6, r = 20 + Math.random() * 14; S.particles.push({ x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r, h: 10 + Math.random() * 60, vx: (Math.random() - .5) * 80, vy: (Math.random() - .5) * 80, vh: 40 + Math.random() * 80, g: 260, color: Math.random() < .5 ? "#ffd27a" : "#9fe8ff", art: "funke", life: .5, max: .5, drag: .9, update(dt) { this.x += this.vx * dt; this.y += this.vy * dt; this.h += this.vh * dt; this.vh -= this.g * dt; if (this.h < 1) { this.h = 1; this.vh *= -.3; } this.life -= dt; } }); }
  funkenQ = [];
  const P = { funke: { p: [], c: [] }, glut: { p: [], c: [] }, licht: { p: [], c: [] }, rauch: { p: [], c: [] } };
  for (const p of S.particles) {
    const a = clamp(p.life / p.max, 0, 1), c = lc(p.color), z = P[p.art];
    z.p.push(...W(p.x, p.y, p.h));
    if (p.art === "rauch") z.c.push(c[0], c[1], c[2], a * .5); else z.c.push(c[0] * 2.5, c[1] * 2.5, c[2] * 2.5, a);
  }
  for (const [x, y, h, c] of kug) { P.licht.p.push(...W(x, y, h)); P.licht.c.push(c[0] * .4, c[1] * .4, c[2] * .4, .6); }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const nahe = clamp(40 / cam.dist, .35, 1.4);   // Nahsicht: Punktgröße begrenzen (Füllrate, Messung 29.11.2026: 8 statt 60 Bilder/s nah an Kämpfen)
  for (const t of teilchen) {
    const z = P[t.art];
    t.geo.daten = z.p.length ? { punkte: new Float32Array(z.p), farben: new Float32Array(z.c) } : { punkte: [0, -99, 0], farben: [0, 0, 0, 0] };
    t.geo.geaendert();
    t.n.material.groesse = t.n.basis * S.scale * dpr * nahe;
  }
}

// Bauplätze nur im Baumodus, nur um den Zeiger: grüne Felder, wo gebaut werden kann (Owner 29.11.2026 21:0x)
const FELD = 26, FELD_R = 270;
let bauCache = { x: NaN, y: NaN, n: -1, felder: [] };
function bauplaetze(zeit) {
  const F = { p: [], u: [], c: [], i: [] };
  if (S.scene === "game" && S.buildMode && S.mouse.onMap && !S.selectedTower) {
    const mx = Math.round(S.mouse.x / FELD) * FELD, my = Math.round(S.mouse.y / FELD) * FELD;
    if (mx !== bauCache.x || my !== bauCache.y || S.towers.length !== bauCache.n) {
      const felder = [];
      for (let y = my - FELD_R; y <= my + FELD_R; y += FELD) for (let x = mx - FELD_R; x <= mx + FELD_R; x += FELD) {
        const d = Math.hypot(x - S.mouse.x, y - S.mouse.y);
        if (d > FELD_R) continue;
        if (kannBauen(x, y).ok) felder.push([x, y]);
      }
      bauCache = { x: mx, y: my, n: S.towers.length, felder };
    }
    const gruen = [.25, 1.6, .45], puls = .75 + .25 * Math.sin(zeit * 4);
    for (const [x, y] of bauCache.felder) {
      const d = Math.hypot(x - S.mouse.x, y - S.mouse.y), a = Math.pow(1 - d / FELD_R, 1.4) * .55 * puls;
      bodenQuad(F, x, y, FELD * .46, gruen, a, .07);
    }
  }
  geoSetzen(bauGeo, F);
  // Turm-Vorschau (Hologramm) am Zeiger
  const zeigen = S.scene === "game" && S.buildMode && S.mouse.onMap && !S.selectedTower;
  if (zeigen && geistTyp !== S.selectedBuild) {
    if (geist) geist.loesen();
    geist = turmModell({ key: S.selectedBuild, level: 1, mountCount: 1, spec: null });
    const holo = new Material("ohne_licht", { farbe: [.2, 1, .4, .35], emission: [.1, .6, .2], transparent: true, additiv: true, tiefe_schreiben: false });
    geist.durchlaufen((k) => { if (k.material) { k.material = k.art === "linien" ? k.material : holo; k.schattenWerfen = false; } });
    geist.holo = holo;
    geist.geruest.sichtbar = false;
    szene.anhaengen(geist);
    geistTyp = S.selectedBuild;
  }
  if (geist) {
    geist.sichtbar = zeigen;
    if (zeigen) {
      const ok = kannBauen(S.mouse.x, S.mouse.y).ok && S.money >= SIGNALS[S.selectedBuild].cost;
      geist.verschiebung = W(S.mouse.x, S.mouse.y);
      geist.kopf.drehung = R.q_aus_achse([0, 1, 0], zeit * .8);
      geist.holo.farbe = ok ? [.2, 1, .4, .35] : [1, .15, .1, .35];
      geist.holo.emission = ok ? [.1, .7, .2] : [.8, .08, .05];
    }
  }
}

// Bild-Effekte (Owner-Effektblatt) und Geschoss-Sprites: Pool aus Sprites (aufrecht) und Bodenflächen (flach)
const fxPool = { auf: [], flach: [] };
function poolHol(art, i) {
  const liste = fxPool[art];
  while (liste.length <= i) {
    const mat = new Material(art === "auf" ? "sprite" : "ohne_licht", { farbe: [1, 1, 1, 1], transparent: true, additiv: true, tiefe_schreiben: false, doppelseitig: true, groesse: 1, karten: { grund: T.weiss } });
    const n = art === "auf" ? new G.Sprite(mat, "fx") : new G.Netz(EBENE || (EBENE = new Puffergeometrie(Geo.ebene(1, 1))), mat, "fxboden");
    n.reihenfolge = art === "auf" ? 28 : -2;
    n.aussortieren = false;
    szene.anhaengen(n);
    liste.push(n);
  }
  const n = liste[i];
  n.sichtbar = true;
  return n;
}
function bildschirmWinkel(a, b) {
  const p = karteZuHud(a.x, a.y, a.h), q = karteZuHud(b.x, b.y, b.h);
  return p && q ? Math.atan2(-(q.y - p.y), q.x - p.x) : 0;
}
function fxAbgleich() {
  let ia = 0, ib = 0;
  for (const f of S.fx) {
    const tex = T[f.name];
    if (!tex) continue;
    const q = 1 - f.life / f.max, a = clamp(f.life / f.max * 1.6, 0, 1), gr = f.gr * (1 + (f.wachs - 1) * Math.sqrt(q));
    const asp = (tex.hoehe || 1) / (tex.breite || 1);
    const n = poolHol(f.boden ? "flach" : "auf", f.boden ? ib++ : ia++);
    if (n.material.karten.grund !== tex) { n.material.karten.grund = tex; n.material.geaendert(); }
    n.material.additiv = f.additiv;
    n.material.farbe = f.additiv ? [a * .6, a * .6, a * .6, a * .8] : [1, 1, 1, a];
    if (f.boden) {
      n.verschiebung = W(f.x, f.y, 2.5);
      n.drehung = R.q_mal(R.q_aus_achse([0, 1, 0], f.dreh), QX);
      n.skalierung = [gr, gr * asp, 1];
    } else {
      n.verschiebung = W(f.x, f.y, f.h);
      n.winkel = 0;
      n.skalierung = [gr, gr * asp, 1];
      n.anker = [.5, .35];
    }
  }
  const geschoss = (name, s, gr) => {
    const tex = T[name]; if (!tex) return;
    const n = poolHol("auf", ia++);
    if (n.material.karten.grund !== tex) { n.material.karten.grund = tex; n.material.geaendert(); }
    n.material.additiv = true; n.material.farbe = [1.2, 1.2, 1.2, 1];
    const vor = s.trail.length > 2 ? s.trail[s.trail.length - 3] : s.trail[0] || s;
    n.verschiebung = W(s.x, s.y, s.h); n.anker = [.75, .5];
    n.winkel = bildschirmWinkel(vor, s);
    const asp = (tex.hoehe || 1) / (tex.breite || 1);
    n.skalierung = [gr, gr * asp, 1];
  };
  for (const s of S.shots) geschoss(s.key === "FLAME" ? "fx-1-1" : "fx-2-0", s, s.key === "FLAME" ? 1.1 : .9);
  for (const s of S.shells) geschoss("fx-4-0", s, 1.0);
  for (let i = ia; i < fxPool.auf.length; i++) fxPool.auf[i].sichtbar = false;
  for (let i = ib; i < fxPool.flach.length; i++) fxPool.flach[i].sichtbar = false;
}

export function blitz(x, y, farbe, staerke = 4, dauer = .12, h = 30) {
  if (!renderer || !S.level) return;
  const frei = blitzLichter.reduce((a, b) => (b.life < a.life ? b : a));
  frei.life = dauer; frei.max = dauer; frei.staerke = staerke;
  frei.l.farbe = lin(farbe);
  frei.l.verschiebung = W(x, y, h);
}

export function rendern(dt) {
  if (!renderer || !info.ok || !S.level) return;
  if (S.scene === "intro" && S.loadProgress < .3) return;   // Intro noch ganz abgedeckt: Rechenzeit dem Laden lassen
  if (levelGebaut !== S.level || versionGebaut !== S.version3d) { if (levelGebaut !== S.level) levelAufbauen(); versionGebaut = S.version3d; }
  const zeit = S.realTime;
  wackel = S.shake ? [(Math.random() - .5) * S.shake * .02, (Math.random() - .5) * S.shake * .02] : [0, 0];
  if (S.scene === "intro") {   // Intro: Kamerafahrt, Anflug auf den Reaktor (weich, 45 s), Reaktor mittig
    const rk = S.level.reaktor, t = Math.min(1, (S.realTime || 0) / 45), e = 1 - Math.pow(1 - t, 3);
    cam.yaw = 1.05 - e * .75 + Math.sin((S.realTime || 0) * .05) * .05; cam.pitch = (34 - e * 10) * Math.PI / 180; cam.dist = 36 - e * 19;   // von oben über die Kronen herab
    cam.fx = rk.x - Math.cos(cam.yaw) * 5.5 * E; cam.fy = rk.y + Math.sin(cam.yaw) * 5.5 * E;   // Reaktor rechts neben dem Titel
  } else if (S.scene === "menu") {   // Menü (Vorlage TerpReactor1): Kamera kreist langsam um den Reaktor, Reaktor rechts im Bild
    cam.yaw += dt * .05; cam.pitch = 17 * Math.PI / 180; cam.dist = 15;
    const rk = S.level.reaktor; cam.fx = rk.x - Math.cos(cam.yaw) * 4.2 * E; cam.fy = rk.y + Math.sin(cam.yaw) * 4.2 * E;
  }
  kameraSetzen();
  renderer.zeit = zeit;
  renderer.wind = { gewitter: 2.3, regen: 1.5, staub: 1.7, sturm: 2.3 }[S.wetter] || 1;
  wolkenAbgleich(dt);
  renderer.sicht = S.scene === "menu" || S.scene === "intro" ? null : { a: kamera.weltPosition(), b: [cam.fx / E, gh(cam.fx, cam.fy) + .8, cam.fy / E], r: 2.4 };
  kronenLodAbgleich(zeit);
  {   // Wasserfallrauschen (Owner 30.11.: zu leise): laut nah dran, verklingt mit Abstand; im Menü leise im Hintergrund
    const w = blickZustand && blickZustand.wasserfall;
    let v = 0, pan = 0;
    if (w) {
      const d = Math.hypot(cam.fx - w.px, cam.fy - w.py) / E + cam.dist * .6;
      v = 1.6 / (1 + Math.pow(d / 18, 2));
      if (S.scene === "menu" || S.scene === "intro") v *= .35;
      const p = karteZuHud(w.px, w.py, 0); if (p) pan = (p.x - 640) / 640 * .8;
    }
    AudioBus.wasserfallPegel(v, pan);
  }
  if (himmel) himmel.verschiebung = kamera.weltPosition();
  turmAbgleich(zeit);
  if (!OHNE.has("gegner")) gegnerAbgleich();
  if (!OHNE.has("blick")) blickAbgleich(zeit, dt);
  if (!OHNE.has("effekte")) effekte(zeit);
  if (!OHNE.has("fx")) fxAbgleich();
  truemmerAbgleich(dt);
  for (const n of feinNetze) n.sichtbar = cam.dist < 34;
  if (S.level && S.scene !== "menu") {
    const wa = wetterAbgleich(dt, [cam.fx / E, 0, cam.fy / E], clamp(cam.dist * .8, 14, 60), gh(cam.fx, cam.fy));
    if (szene.nebel) szene.nebel.dichte = nebelBasis * wa.dunst;
    if (wa.blitz) { wetterBlitz = .35; S.flash = Math.max(S.flash, .9); setTimeout(() => AudioBus.sfx("explode"), 400 + Math.random() * 1400); }
    if (wetterBlitz > 0) { wetterBlitz -= dt; sonne.intensitaet = (STIMMUNG[S.level.ch.theme] || STIMMUNG.chlorophyll).s[2] * (1 + Math.max(0, wetterBlitz) * 12 * (Math.random() < .5 ? 1 : .3)); }
    else sonne.intensitaet = (STIMMUNG[S.level.ch.theme] || STIMMUNG.chlorophyll).s[2] * (["regen", "gewitter", "nebel", "rauch", "staub"].includes(S.wetter) ? .6 : 1);
  }
  const hp = S.reactorMax ? S.reactorHp / S.reactorMax : 1;
  reaktor.ringe.forEach((ring, i) => { ring.drehung = R.q_mal(R.q_aus_achse([0, 1, 0], zeit * (i % 2 ? -.8 : .6)), R.q_aus_achse([1, 0, 0], Math.PI / 2 + Math.sin(zeit * .7 + i) * .25)); });
  if (T.reactor) { const a = (T.reactor.hoehe || 1) / (T.reactor.breite || 1); reaktor.sprite.skalierung = [1, a, 1]; }
  reaktor.sprite.material.emission = hp < .35 ? [Math.sin(zeit * 8) * .3 + .3, 0, 0] : [0, 0, 0];
  reaktorLicht.farbe = hp < .35 ? [1, .25, .2] : [.5, 1, .55];
  reaktorLicht.intensitaet = 6 + Math.sin(zeit * 3) * 1.4;
  for (const p of portale) { const s = 1 + Math.sin(zeit * 4) * .08; p.ring.skalierung = [s, s, 1]; }
  for (const b of blitzLichter) { b.life = Math.max(0, b.life - dt); b.l.intensitaet = b.life > 0 ? (b.staerke || 4) * (b.life / b.max) : 0; }
  // Schatten folgen dem Fokus (Karte deckt den sichtbaren Bereich)
  sonne.schatten.mitte = [cam.fx / E, gh(cam.fx, cam.fy), cam.fy / E];
  sonne.schatten.ausdehnung = clamp(cam.dist * 1.1, 12, 90);
  // Automatische Qualität (30.11.2026): bei anhaltend < 40 Bildern/s Auflösung, dann Schatten und Nachbearbeitung zurücknehmen; bei > 57 stufenweise zurück.
  // Grund: Messungen auf einer geteilten Grafikkarte schwankten zwischen 1 und 60 Bildern/s. ?qualitaet=voll schaltet die Anpassung ab.
  qualitaetAnpassen();
  const dpr = Math.min(2, window.devicePixelRatio || 1) * QSTUFEN[qStufe].skala;
  renderer.groesse(leinwand.clientWidth || innerWidth, leinwand.clientHeight || innerHeight, dpr);
  if (renderer.nachbearbeitung) renderer.nachbearbeitung.vignette = .35 + S.flash * .6;
  else if (nachGemerkt) nachGemerkt.vignette = .35 + S.flash * .6;
  renderer.belichtung = (S.level && STIMMUNG[S.level.ch.theme] ? STIMMUNG[S.level.ch.theme].b : 1.0) + S.flash * .5;
  renderer.schatten = !OHNE.has("schatten") && QSTUFEN[qStufe].schatten;
  if (OHNE.has("nach") || !QSTUFEN[qStufe].nach) { if (renderer.nachbearbeitung) nachGemerkt = renderer.nachbearbeitung; renderer.nachbearbeitung = null; }
  else if (!renderer.nachbearbeitung && nachGemerkt) renderer.nachbearbeitung = nachGemerkt;
  renderer.rendern(szene, kamera);
}

const QSTUFEN = [{ skala: 1, schatten: true, nach: true }, { skala: .8, schatten: true, nach: true }, { skala: .66, schatten: true, nach: false }, { skala: .66, schatten: false, nach: false }, { skala: .5, schatten: false, nach: false }];
let qStufe = 0, qZeit = 0, qBilder = 0, qWarte = 0, nachGemerkt = null;
let Q_FEST = typeof location !== "undefined" && (new URLSearchParams(location.search).get("qualitaet") === "voll" || (typeof localStorage !== "undefined" && localStorage.getItem("trdp-qualitaet") === "voll"));
export const qualitaetFest = () => Q_FEST;
/** Einstellung: volle Qualität fest oder automatisch (im Browser gemerkt). */
export function qualitaetUmschalten() { Q_FEST = !Q_FEST; if (Q_FEST) qStufe = 0; try { localStorage.setItem("trdp-qualitaet", Q_FEST ? "voll" : "auto"); } catch { /* ohne Speicher */ } }
let qLetzt = 0;
function qualitaetAnpassen() {
  const jetzt = performance.now(), dt = qLetzt ? Math.min(.5, (jetzt - qLetzt) / 1000) : 0; qLetzt = jetzt;   // Echtzeit, unabhängig von Spieltempo und Pause
  if (Q_FEST || !(dt > 0) || document.hidden) return;
  qZeit += dt; qBilder++; qWarte = Math.max(0, qWarte - dt);
  if (qZeit < 3) return;
  const fps = qBilder / qZeit; qZeit = 0; qBilder = 0;
  if (qWarte > 0) return;
  if (fps < 30 && qStufe < QSTUFEN.length - 1) { qStufe++; qWarte = 3; }
  else if (fps > 50 && qStufe > 0) { qStufe--; qWarte = 5; }
}
export const qualitaet = () => ({ stufe: qStufe, ...QSTUFEN[qStufe] });
export function wolkenStand() { return renderer && renderer.wolken ? JSON.stringify(renderer.wolken) : null; }   // Prüfzugang
export function kennung() { return renderer ? renderer.kennung() : {}; }
export function bildZeit() { return renderer ? renderer.info : null; }
export function gpuZeiten() { const l = (renderer && renderer.gpuListe) || []; renderer && (renderer.gpuListe = []); const s = l.slice().sort((a, b) => a - b); return { n: s.length, median: s[s.length >> 1], p95: s[Math.floor(s.length * .95)], max: s[s.length - 1] }; }
/** Kameraort in Welteinheiten (für die räumliche Klangposition). */
export function kameraWelt() { return kamera ? kamera.weltPosition() : [0, 0, 0]; }
export const weltPunkt = (x, y, h = 0) => W(x, y, h);
