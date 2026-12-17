/* InfernoHarvest TD -- organische Level: Höhengelände (fBm-Rauschen), Wege als geglättete Kurven mit Abzweigungen und mehreren Portalen,
   Wasser, Hindernisse (Bäume/Felsen), freie Bauplätze. Koordinaten in Kartenpunkten (40 Punkte = 1 Welteinheit), Höhe in Welteinheiten.
   Ein Level ist deterministisch aus Kapitel und Saat. Strecken (Wegstücke) werden je einmal gezeichnet; Routen sind Folgen von Strecken. */
import { CHAPTERS } from "./config.js";

export const WEG_BREITE = 92;          // Punkte
export const TURM_RADIUS = 30;
export const RAND_BAU = 70;            // Abstand zum Levelrand für Türme

// -- Rauschen ----------------------------------------------------------------------------------------------------------------------------------
function mulberry(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rauschen2(saat) {
  const z = mulberry(saat), p = new Uint8Array(512), g = [];
  for (let i = 0; i < 256; i++) { p[i] = i; const a = z() * Math.PI * 2; g.push([Math.cos(a), Math.sin(a)]); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(z() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const d = (h, dx, dy) => { const q = g[p[h] & 255]; return q[0] * dx + q[1] * dy; };
    const a = d(X + p[Y], xf, yf), b = d(X + 1 + p[Y], xf - 1, yf), c = d(X + p[Y + 1], xf, yf - 1), e = d(X + 1 + p[Y + 1], xf - 1, yf - 1);
    const u = f(xf), v = f(yf);
    return (a + (b - a) * u) + ((c + (e - c) * u) - (a + (b - a) * u)) * v;
  };
}
function fbm(n, x, y, okt = 5) { let s = 0, a = .5, f = 1; for (let i = 0; i < okt; i++) { s += a * n(x * f, y * f); a *= .5; f *= 2.03; } return s; }

// -- Kurven ------------------------------------------------------------------------------------------------------------------------------------
function catmull(p, schritt = 18) {
  const aus = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / schritt));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (a, b, cc, d) => .5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      aus.push({ x: c(p0.x, p1.x, p2.x, p3.x), y: c(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  aus.push({ ...p[p.length - 1] });
  return aus;
}
export function laengen(pl) {
  const l = [0];
  for (let i = 1; i < pl.length; i++) l.push(l[i - 1] + Math.hypot(pl[i].x - pl[i - 1].x, pl[i].y - pl[i - 1].y));
  return l;
}
/** Punkt und Richtung auf einer Polylinie bei Strecke s (mit kumulierten Längen L). */
export function punktBei(pl, L, s) {
  s = Math.max(0, Math.min(L[L.length - 1], s));
  let lo = 0, hi = L.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; }
  const a = pl[lo], b = pl[hi], seg = (L[hi] - L[lo]) || 1, t = (s - L[lo]) / seg;
  const dx = (b.x - a.x) / seg, dy = (b.y - a.y) / seg;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx, dy };
}

// -- Level-Aufbau -------------------------------------------------------------------------------------------------------------------------------
/** Abstand Punkt -> Polylinie (grob über Raster beschleunigt). */
class Wegraster {
  constructor(B, H, zelle = 120) { Object.assign(this, { B, H, zelle, nx: Math.ceil(B / zelle) + 1 }); this.feld = new Map(); }
  rein(a, b, id, i) {
    const z = this.zelle, x0 = Math.floor(Math.min(a.x, b.x) / z) - 1, x1 = Math.floor(Math.max(a.x, b.x) / z) + 1, y0 = Math.floor(Math.min(a.y, b.y) / z) - 1, y1 = Math.floor(Math.max(a.y, b.y) / z) + 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y * 10000 + x; let l = this.feld.get(k); if (!l) this.feld.set(k, l = []); l.push([a, b, id, i]); }
  }
  naechster(px, py) {
    const z = this.zelle, kx = Math.floor(px / z), ky = Math.floor(py / z);
    let best = Infinity, bp = null, bid = -1;
    for (let r = 0; r <= 3 && (r < 2 || best === Infinity); r++) {
      for (let y = ky - r; y <= ky + r; y++) for (let x = kx - r; x <= kx + r; x++) {
        if (Math.max(Math.abs(x - kx), Math.abs(y - ky)) !== r) continue;
        const l = this.feld.get(y * 10000 + x);
        if (!l) continue;
        for (const [a, b, id, i] of l) {
          const vx = b.x - a.x, vy = b.y - a.y, c2 = vx * vx + vy * vy || 1;
          const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / c2));
          const qx = a.x + t * vx, qy = a.y + t * vy, d = Math.hypot(px - qx, py - qy);
          if (d < best) { best = d; bp = { x: qx, y: qy, a, b, t, i }; bid = id; }
        }
      }
    }
    return { d: best, p: bp, id: bid };
  }
}

/** Kapitelvorlagen: Größe, Portale, Abzweigungen, Wasser, Höhe. */
function vorlage(ch) {
  const id = ch.id;
  return {
    B: 3400 + id * 130, H: 2300 + id * 80,
    portale: [1, 2, 1, 2, 3, 2, 3, 2, 3, 3, 3][id - 1] || 2,
    abzweige: [2, 2, 3, 3, 3, 4, 3, 4, 4, 4, 4][id - 1] || 3,
    verbindungen: [0, 1, 1, 2, 2, 2, 3, 2, 3, 3, 3][id - 1] ?? 2,
    wasser: ch.theme === "glass" ? -0.2 : ["neon", "umbra", "chlorophyll"].includes(ch.theme) ? -0.55 : null,   // Glassroot: überfluteter Sumpf
    lava: ["molten", "ember"].includes(ch.theme),   // Charred Canopy: brennender Wald ohne Lavafluss (eigenes Szenario)
    huegel: { chlorophyll: 2.6, ember: 2.2, glass: 1.6, bone: 3.4, neon: 1.8, char: 2.8, iron: 2.0, umbra: 2.6, molten: 3.2, singularity: 3.0, apex: 2.8 }[ch.theme] || 2.5,
    baeume: { chlorophyll: 1.0, ember: .5, glass: .7, bone: .45, neon: .9, char: .55, iron: .35, umbra: .9, molten: .3, singularity: .45, apex: .8 }[ch.theme] || .6
  };
}

export function levelBauen(kapitel) {
  const ch = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, kapitel - 1))];
  const v = vorlage(ch);
  const z = mulberry(ch.id * 7919 + 13);
  const { B, H } = v;
  const n1 = rauschen2(ch.id * 101 + 1), n2 = rauschen2(ch.id * 101 + 2);
  const rand = 180;
  // Reaktor: rechts, Höhe variiert; Portale: linke Kante und (ab Kapitel 4) obere/untere Kante
  const reaktor = { x: B - 300 - z() * 120, y: H * (.35 + z() * .3) };
  const portale = [];
  const kanten = [{ x: rand, y: H * (.3 + z() * .4) }, { x: B * (.2 + z() * .25), y: rand }, { x: B * (.2 + z() * .25), y: H - rand }];
  for (let i = 0; i < v.portale; i++) portale.push(kanten[i]);
  // Hauptrouten: Mäander mit Rauschen zwischen Portal und Reaktor
  const strecken = [];      // {pl, L}
  const routen = [];        // {strecken: [ids], pl, L, portal}
  function maeander(a, b, amp, saat) {
    const nz = rauschen2(saat), d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(4, Math.round(d / 420));
    const nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d;
    const pkt = [{ ...a }];
    for (let i = 1; i < n; i++) {
      const t = i / n, w = Math.sin(t * Math.PI);
      const o = (nz(t * 2.1, .5) * 2 + Math.sin(t * Math.PI * (1.5 + (saat % 3))) * .6) * amp * w;
      let x = a.x + (b.x - a.x) * t + nx * o, y = a.y + (b.y - a.y) * t + ny * o;
      x = Math.max(rand + 60, Math.min(B - rand - 60, x)); y = Math.max(rand + 60, Math.min(H - rand - 60, y));
      pkt.push({ x, y });
    }
    pkt.push({ ...b });
    return pkt;
  }
  const neueStrecke = (kontroll) => { const pl = catmull(kontroll, 16); strecken.push({ pl, L: laengen(pl), kontroll }); return strecken.length - 1; };
  // Sammelpunkt vor dem Reaktor, damit alle Routen über eine gemeinsame Endstrecke laufen
  const vorReaktor = { x: reaktor.x - 520, y: reaktor.y + (z() - .5) * 200 };
  const endId = neueStrecke([vorReaktor, { x: (vorReaktor.x + reaktor.x) / 2, y: (vorReaktor.y + reaktor.y) / 2 + (z() - .5) * 140 }, reaktor]);
  for (let pi = 0; pi < portale.length; pi++) {
    const kontroll = maeander(portale[pi], vorReaktor, H * .22, ch.id * 31 + pi * 7);
    // Abzweige: Teilstück mit Alternativbogen; Route A nimmt den Hauptbogen, Route B den Alternativbogen
    const nAbz = pi === 0 ? v.abzweige : Math.max(0, v.abzweige - 1);
    const teile = [];
    let start = 0;
    const stellen = [];
    for (let k = 0; k < nAbz; k++) {
      const i = Math.floor(1 + (k + .3 + z() * .4) * (kontroll.length - 3) / nAbz);
      if (i + 2 < kontroll.length && (!stellen.length || i > stellen[stellen.length - 1] + 2)) stellen.push(i);
    }
    const varianten = [[]];
    for (const i of stellen) {
      teile.push({ art: "gemein", k: kontroll.slice(start, i + 1) });
      const a = kontroll[i], b = kontroll[i + 2], m = kontroll[i + 1];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d;
      const seite = (m.x - a.x) * nx + (m.y - a.y) * ny > 0 ? -1 : 1;
      const off = (260 + z() * 200) * seite;
      const alt = [a, { x: Math.max(rand + 40, Math.min(B - rand - 40, (a.x + b.x) / 2 + nx * off)), y: Math.max(rand + 40, Math.min(H - rand - 40, (a.y + b.y) / 2 + ny * off)) }, b];
      teile.push({ art: "gabel", haupt: [a, m, b], alt });
      start = i + 2;
    }
    teile.push({ art: "gemein", k: kontroll.slice(start) });
    // Strecken anlegen
    const ids = teile.map((t) => (t.art === "gemein" ? (t.k.length > 1 ? neueStrecke(t.k) : null) : [neueStrecke(t.haupt), neueStrecke(t.alt)]));
    // alle Kombinationen der Gabeln als Routen (höchstens 8)
    let kombis = [[]];
    for (const id of ids) {
      if (id === null) continue;
      if (Array.isArray(id)) kombis = kombis.flatMap((k) => [[...k, id[0]], [...k, id[1]]]); else kombis = kombis.map((k) => [...k, id]);
    }
    for (const k of kombis.slice(0, 8)) {
      const sids = [...k, endId];
      const pl = [], herkunft = [];
      for (const s of sids) { const q = strecken[s].pl; for (let j = pl.length ? 1 : 0; j < q.length; j++) { pl.push(q[j]); herkunft.push([s, j]); } }
      routen.push({ strecken: sids, pl, herkunft, L: laengen(pl), portal: pi });
    }
  }
  // Querverbindungen: von Route A (Anteil 25-55 %) zu Route B (Anteil 40-80 %) eines anderen Portals -- asynchron, Länge 500-1800 Punkte
  const basisRouten = routen.slice();
  for (let v2 = 0, versuch = 0; v2 < v.verbindungen && versuch < 80; versuch++) {
    const ra = basisRouten[Math.floor(z() * basisRouten.length)], rb = basisRouten[Math.floor(z() * basisRouten.length)];
    if (ra === rb || (portale.length > 1 && ra.portal === rb.portal) || ra.strecken.join() === rb.strecken.join()) continue;
    const ia = Math.floor(ra.pl.length * (.25 + z() * .3)), ib = Math.floor(rb.pl.length * (.4 + z() * .4));
    const a = ra.pl[ia], b2 = rb.pl[ib], d = Math.hypot(b2.x - a.x, b2.y - a.y);
    if (d < 500 || d > 1800) continue;
    if (strecken[ra.herkunft[ia][0]] === strecken[rb.herkunft[ib][0]]) continue;
    const kontroll = maeander(a, b2, Math.min(260, d * .25), ch.id * 53 + versuch);
    const sid = neueStrecke(kontroll);
    const vq = strecken[sid].pl;
    const pl = ra.pl.slice(0, ia + 1), herkunft = ra.herkunft.slice(0, ia + 1);
    for (let j = 1; j < vq.length; j++) { pl.push(vq[j]); herkunft.push([sid, j]); }
    for (let j = ib + 1; j < rb.pl.length; j++) { pl.push(rb.pl[j]); herkunft.push(rb.herkunft[j]); }
    routen.push({ strecken: [...new Set(herkunft.map((h) => h[0]))], pl, herkunft, L: laengen(pl), portal: ra.portal, verbindung: true });
    v2++;
  }
  // Wegraster
  const raster = new Wegraster(B, H);
  strecken.forEach((s, id) => { for (let i = 0; i < s.pl.length - 1; i++) raster.rein(s.pl[i], s.pl[i + 1], id, i); });

  // Höhenfeld (Welteinheiten) -- Gelände über das Spielfeld hinaus (Rand), Wege eingeebnet
  const RAND_W = 1400;                         // Punkte Gelände außerhalb des Spielfelds
  const zelle = 40;                            // Raster der Höhen (Punkte)
  const nx = Math.ceil((B + 2 * RAND_W) / zelle) + 1, ny = Math.ceil((H + 2 * RAND_W) / zelle) + 1;
  const hoehe = new Float32Array(nx * ny);
  const wegNaehe = new Float32Array(nx * ny);
  // -- Blickfänge: Vulkan (Glut-Themen), Wasserfall (Wasser-Themen), Geysire, Felsnadeln -----------------------------------------------------------
  const n3 = rauschen2(ch.id * 101 + 7), n4 = rauschen2(ch.id * 101 + 8);
  const blick = { vulkan: null, wasserfall: null, geysire: [], nadeln: [] };
  if (v.lava && ch.theme === "molten") blick.vulkan = { x: B * (.55 + z() * .3), y: -520 - z() * 200, r: 1300, hoehe: 15 };
  const ridge = (x, y) => { let s2 = 0, a = .5, f = 1; for (let i = 0; i < 4; i++) { const q = 1 - Math.abs(n3(x * f, y * f)); s2 += a * q * q; a *= .5; f *= 2.1; } return s2; };
  const basis = (x, y) => {
    // Grundhügel, Detail
    let h = fbm(n1, x / 900, y / 900, 5) * v.huegel + fbm(n2, x / 260, y / 260, 3) * .35;
    // Grate und Täler: im Feld schwach, außen stark
    const ax = Math.max(0, -x, x - B), ay = Math.max(0, -y, y - H), aus = Math.hypot(ax, ay);
    const innen = Math.min(1, Math.max(0, 1 - aus / 200));
    const gebirge = .25 * innen + (1 - innen) * (.6 + Math.min(1, aus / 900) * 1.6);
    h += (ridge(x / 1400, y / 1400) - .35) * 5.5 * gebirge;
    // Hänge und Terrassen (Klippen) in Teilbereichen
    const maske = Math.max(0, n4(x / 1600, y / 1600) * 2.2 - .35);
    if (maske > 0) { const stufe = 1.6, t = h / stufe, f = t - Math.floor(t), kante = Math.min(1, Math.max(0, (f - .62) / .18)); h += (Math.floor(t) * stufe + kante * kante * (3 - 2 * kante) * stufe - h) * Math.min(1, maske); }
    // außerhalb weiter ansteigen (Rand unsichtbar)
    h += Math.pow(aus / 650, 1.35) * 4.2 * (.6 + .4 * (fbm(n2, x / 500, y / 500, 3) + .5));
    // Vulkan: Kegel mit Krater
    if (blick.vulkan) { const d = Math.hypot(x - blick.vulkan.x, y - blick.vulkan.y), q = Math.max(0, 1 - d / blick.vulkan.r); h += blick.vulkan.hoehe * Math.pow(q, 1.8) - (d < 170 ? (1 - d / 170) * 5.5 : 0); }
    return h;
  };
  // Weghöhe: Grundhöhe entlang der Strecke stark geglättet
  for (const s of strecken) {
    const roh = s.pl.map((p) => basis(p.x, p.y));
    const gl = roh.map((_, i) => { let a = 0, n = 0; for (let k = -10; k <= 10; k++) { const j = i + k; if (j >= 0 && j < roh.length) { a += roh[j]; n++; } } return a / n; });
    s.h = gl.map((h) => (v.wasser !== null ? Math.max(v.wasser + .35, h) : h) - .12);
    s.tunnel = new Uint8Array(s.pl.length); s.bruecke = new Uint8Array(s.pl.length);
  }
  // -- Bauwerke (Owner 29.11.2026 21:1x: Tunnel, Höhlen, Brücken, Unterführungen, Teleports) -----------------------------------------------------------
  const bauwerke = { tunnel: [], bruecken: [], fluesse: [], teleports: [], hoehlen: [] };
  const lang = strecken.map((q, i) => [q.L[q.L.length - 1], i]).sort((x, y) => y[0] - x[0]);
  const idxBei = (q, d) => { const k = q.L.findIndex((l) => l >= d); return k < 0 ? q.L.length - 1 : k; };
  // Tunnel durch einen Berg: ab Kapitel 2 auf der längsten Strecke
  if (ch.id >= 2 && lang.length) {
    const q = strecken[lang[0][1]], gesamt = lang[0][0], d0 = gesamt * (.3 + z() * .1), laenge = Math.min(640, gesamt * .16);
    const i0 = idxBei(q, d0), i1 = idxBei(q, d0 + laenge);
    if (i0 > 2 && i1 > i0 + 4) { for (let i = i0; i <= i1; i++) q.tunnel[i] = 1; bauwerke.tunnel.push({ strecke: lang[0][1], i0, i1 }); }
  }
  // Fluss oder Schlucht quer über eine Strecke, dort eine Brücke (ungerade Kapitel und alle mit Wasser oder Lava)
  if (ch.id % 2 === 1 || v.wasser !== null || v.lava) {
    const k = lang[Math.min(lang.length - 1, 1)] || lang[0];
    const q = strecken[k[1]], d0 = k[0] * (.62 + z() * .1), i = idxBei(q, d0);
    if (i > 3 && i < q.pl.length - 4 && !q.tunnel[i]) {
      const p = q.pl[i], r = q.pl[i + 1], l = Math.hypot(r.x - p.x, r.y - p.y) || 1, tx = (r.x - p.x) / l, ty = (r.y - p.y) / l;
      const kontroll = [];
      for (let t = -1.6; t <= 1.6001; t += .4) kontroll.push({ x: p.x - ty * t * H * .5 + tx * Math.sin(t * 2.3) * 160, y: p.y + tx * t * H * .5 + ty * Math.sin(t * 2.3) * 160 });
      bauwerke.fluesse.push({ pl: catmull(kontroll, 30), breite: 150, tiefe: 2.6 });
      const i0 = Math.max(1, idxBei(q, d0 - 170)), i1 = idxBei(q, d0 + 170);
      for (let j = i0; j <= i1; j++) q.bruecke[j] = 2;   // 2 = Flussbrücke (eigenes Deck sichtbar, kein Wegband)
      bauwerke.bruecken.push({ strecke: k[1], i0, i1, art: v.wasser !== null ? "wasser" : v.lava ? "lava" : "schlucht" });
    }
  }
  // Über-/Unterführung: kreuzen sich zwei Strecken, hebt sich die spätere über Rampen
  const schnitt = (a, b2, c, d) => { const r = (b2.x - a.x) * (d.y - c.y) - (b2.y - a.y) * (d.x - c.x); if (Math.abs(r) < 1e-6) return null; const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / r, u = ((c.x - a.x) * (b2.y - a.y) - (c.y - a.y) * (b2.x - a.x)) / r; return t > 0 && t < 1 && u > 0 && u < 1 ? t : null; };
  for (let s1 = 0; s1 < strecken.length; s1++) for (let s2 = s1 + 1; s2 < strecken.length; s2++) {
    const A = strecken[s1].pl, Bp = strecken[s2].pl;
    let gefunden = false;
    for (let i = 4; i < A.length - 5 && !gefunden; i += 2) for (let j = 4; j < Bp.length - 5; j += 2) {
      if (schnitt(A[i], A[i + 2], Bp[j], Bp[j + 2]) === null) continue;
      const q = strecken[s2], dm = q.L[j], i0 = idxBei(q, dm - 380), i1 = idxBei(q, dm + 380);
      if (i0 < 1 || q.tunnel.slice(i0, i1 + 1).some(Boolean) || q.bruecke.slice(i0, i1 + 1).some(Boolean)) continue;
      for (let k = i0; k <= i1; k++) { const w = Math.cos((q.L[k] - dm) / 380 * Math.PI / 2); q.h[k] += 2.4 * Math.min(1, w * 1.6); if (Math.abs(q.L[k] - dm) < 130) q.bruecke[k] = 1; }
      bauwerke.bruecken.push({ strecke: s2, i0: idxBei(q, dm - 130), i1: idxBei(q, dm + 130), art: "ueber" });
      gefunden = true;
      break;
    }
  }
  // Höhlen: jedes Portal liegt am Hang (Hügel dahinter, Öffnung zum Weg)
  for (const p of portale) {
    const q = strecken.find((x) => Math.hypot(x.pl[0].x - p.x, x.pl[0].y - p.y) < 2);
    const d = q ? { x: q.pl[0].x - q.pl[4].x, y: q.pl[0].y - q.pl[4].y } : { x: -1, y: 0 };
    const l = Math.hypot(d.x, d.y) || 1;
    bauwerke.hoehlen.push({ x: p.x, y: p.y, dx: d.x / l, dy: d.y / l });
  }
  const flussAbstand = (x, y) => { let best = Infinity; for (const f of bauwerke.fluesse) for (let i = 0; i < f.pl.length - 1; i++) { const a = f.pl[i], b2 = f.pl[i + 1], vx = b2.x - a.x, vy = b2.y - a.y, c2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / c2)); best = Math.min(best, Math.hypot(x - a.x - t * vx, y - a.y - t * vy)); } return best; };
  const tunnelHuegel = (x, y) => { let hb = 0; for (const t of bauwerke.tunnel) { const q = strecken[t.strecke]; for (let i = t.i0; i <= t.i1; i += 2) { const d = Math.hypot(q.pl[i].x - x, q.pl[i].y - y); hb = Math.max(hb, 5.2 * Math.max(0, 1 - d / 430) ** 1.5 + 1.4 * Math.max(0, 1 - d / 160)); } } return hb; };
  const hoehlenHuegel = (x, y) => { let hb = 0; for (const c of bauwerke.hoehlen) { const cx = c.x + c.dx * 200, cy = c.y + c.dy * 200, d = Math.hypot(x - cx, y - cy); hb = Math.max(hb, 3.8 * Math.max(0, 1 - d / 360) ** 1.3); } return hb; };
  const wegHoehe = (r) => { const q = strecken[r.id], i0 = r.p.i; return q.h[i0] + (q.h[Math.min(i0 + 1, q.h.length - 1)] - q.h[i0]) * r.p.t; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * zelle - RAND_W, y = j * zelle - RAND_W;
    let h = basis(x, y) + tunnelHuegel(x, y) + hoehlenHuegel(x, y);
    const fd = bauwerke.fluesse.length ? flussAbstand(x, y) : Infinity;
    if (fd < 300) { const f = bauwerke.fluesse[0], k = Math.max(0, 1 - Math.max(0, fd - f.breite * .35) / (300 - f.breite * .35)) ** 1.4;
      // Flussbett unter dem Wasser- bzw. Lavaspiegel, sonst Schlucht relativ zum Gelände
      const ziel = v.wasser !== null ? Math.min(h - .4, v.wasser - .7) : v.lava ? Math.min(h - .4, -1.4) : h - f.tiefe;
      h = h + (ziel - h) * k; }
    const r = raster.naechster(x, y);
    if (r.d < 400) {
      const q = strecken[r.id], unter = q.tunnel[r.p.i] || q.bruecke[r.p.i];
      let w = 1 - Math.min(1, Math.max(0, (r.d - WEG_BREITE * .5) / 150));
      w = w * w * (3 - 2 * w);
      if (unter) w = 0;                // über dem Tunnel bleibt der Berg, unter der Brücke bleibt Fluss, Schlucht oder die untere Straße
      const wh = wegHoehe(r);
      h = h + (wh - h) * w;
      if (!unter && r.d < WEG_BREITE * .55) h -= .08 * (1 - r.d / (WEG_BREITE * .55));
    }
    hoehe[j * nx + i] = h;
    wegNaehe[j * nx + i] = r.d;
  }
  // Routen: Höhen- und Sichtprofil, Teleporter (ab Kapitel 3, auf der ersten Route und allen, die dasselbe Wegstück nutzen)
  for (const ro of routen) {
    ro.teleports = [];
    ro.h = ro.herkunft.map(([sid, k]) => strecken[sid].h[k]);
    ro.verdeckt = ro.herkunft.map(([sid, k]) => strecken[sid].tunnel[k]);
    ro.bruecke = ro.herkunft.map(([sid, k]) => strecken[sid].bruecke[k]);
  }
  if (ch.id >= 3) {
    const ro = routen[0], ges = ro.L[ro.L.length - 1];
    let s0 = ges * .46, s1 = ges * .6;
    const frei = (s) => { const k = ro.L.findIndex((l) => l >= s); return !ro.verdeckt[k]; };
    for (let n = 0; n < 10 && !(frei(s0) && frei(s1)); n++) { s0 -= 60; s1 -= 60; }
    const tp = { route: 0, s0, s1, a: punktBei(ro.pl, ro.L, s0), b: punktBei(ro.pl, ro.L, s1) };
    bauwerke.teleports.push(tp);
    for (const r2 of routen) {
      const ia = r2.pl.findIndex((p) => Math.hypot(p.x - tp.a.x, p.y - tp.a.y) < 12), ib = r2.pl.findIndex((p) => Math.hypot(p.x - tp.b.x, p.y - tp.b.y) < 12);
      if (ia > 0 && ib > ia) r2.teleports.push({ s0: r2.L[ia], s1: r2.L[ib] });
    }
  }
  // Wasserfall: am oberen Ende des Flusses eine Klippe außerhalb des Felds
  if (bauwerke.fluesse.length && v.wasser !== null) {
    const f = bauwerke.fluesse[0], a = f.pl[0], b2 = f.pl[3];
    const dx = b2.x - a.x, dy = b2.y - a.y, l = Math.hypot(dx, dy) || 1;
    let q = f.pl.find((pp) => pp.x > -300 && pp.y > -300 && pp.x < B + 300 && pp.y < H + 300) || f.pl[2];
    blick.wasserfall = { x: q.x - dx / l * 120, y: q.y - dy / l * 120, dx: dx / l, dy: dy / l, hoehe: 4.5 };
    // Klippe ins Gelände formen (30.11.2026): s längs (flussab positiv), q quer; Kante bei s = KANTE, Becken um s = AUFPRALL
    const w = blick.wasserfall, oben = v.wasser + 5.2;
    Object.assign(w, { oben, kante: -40, aufprall: 30, rinne: 62, wl: v.wasser });
    const glatt = (a0, b0, x0) => { const t = Math.max(0, Math.min(1, (x0 - a0) / (b0 - a0))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = i * zelle - RAND_W, y = j * zelle - RAND_W, rx = x - w.x, ry = y - w.y;
      const sl = rx * w.dx + ry * w.dy, ql = Math.abs(-rx * w.dy + ry * w.dx);
      if (sl > 400 || sl < -1200 || ql > 700) continue;
      let h = hoehe[j * nx + i];
      const wp = glatt(w.kante + 12, w.kante - 28, sl) * (1 - glatt(380, 600, ql)) * (1 - glatt(-900, -1150, sl));   // Hochfläche
      h = Math.max(h, h + (oben - h) * wp);
      const cw = (1 - glatt(w.rinne * .6, w.rinne * 1.25, ql)) * glatt(w.kante + 6, w.kante - 10, sl);              // Oberlauf-Rinne
      h = h + (Math.min(h, oben - .8) - h) * cw;
      const db = Math.hypot(sl - w.aufprall, ql);                                                                 // Tosbecken
      if (db < 220) h = Math.min(h, h + (v.wasser - 1.6 - h) * (1 - glatt(70, 220, db)));
      hoehe[j * nx + i] = h;
    }
  }
  // Geysire (Glas, Neon, Knochen, Singularität, Apex) und Felsnadeln (Eisen, Knochen, Apex, Singularität)
  const geysirThema = ["glass", "neon", "ember", "singularity", "apex"].includes(ch.theme), nadelThema = ["iron", "bone", "apex", "singularity", "molten"].includes(ch.theme);
  for (let k = 0; k < 60 && blick.geysire.length < (geysirThema ? 3 : 0); k++) {
    const x = 300 + z() * (B - 600), y = 300 + z() * (H - 600);
    if (raster.naechster(x, y).d < WEG_BREITE + 120 || Math.hypot(x - reaktor.x, y - reaktor.y) < 400) continue;
    blick.geysire.push({ x, y, takt: 7 + z() * 6, phase: z() * 10 });
  }
  for (let k = 0; k < 400 && blick.nadeln.length < (nadelThema ? 26 : 6); k++) {
    const x = -900 + z() * (B + 1800), y = -900 + z() * (H + 1800);
    if (raster.naechster(x, y).d < WEG_BREITE + 160 || Math.hypot(x - reaktor.x, y - reaktor.y) < 400) continue;
    if (portale.some((pp) => Math.hypot(x - pp.x, y - pp.y) < 300)) continue;
    blick.nadeln.push({ x, y, gr: .8 + z() * 1.8, dreh: z() * 6 });
  }
  const L = {
    kapitel: ch.id, ch, B, H, RAND_W, zelle, nx, ny, hoehe, wegNaehe, strecken, routen, raster, reaktor, portale, wasser: v.wasser, lava: v.lava, vorlage: v,
    hindernisse: [], requisiten: [], bauwerke, blick
  };
  for (const g of blick.geysire) L.hindernisse.push({ x: g.x, y: g.y, r: 70 });
  for (const nd of blick.nadeln) if (nd.x > 0 && nd.y > 0 && nd.x < B && nd.y < H) L.hindernisse.push({ x: nd.x, y: nd.y, r: 40 * nd.gr });
  // Hindernisse und Requisiten (Bäume, Felsen): Rauschdichte, nicht auf Wegen, nicht am Reaktor/Portal; Bereiche zum Bauen bleiben frei
  const dichte = rauschen2(ch.id * 101 + 3);
  for (let k = 0; k < 2600; k++) {
    const x = -RAND_W * .7 + z() * (B + RAND_W * 1.4), y = -RAND_W * .7 + z() * (H + RAND_W * 1.4);
    const innen = x > 0 && x < B && y > 0 && y < H;
    const dd = fbm(dichte, x / 700, y / 700, 3) + (innen ? -.12 : .25);
    if (dd < .08 / v.baeume - .1) continue;
    const r = raster.naechster(x, y);
    if (r.d < WEG_BREITE * .5 + 60) continue;
    if (Math.hypot(x - reaktor.x, y - reaktor.y) < 260 || portale.some((p) => Math.hypot(x - p.x, y - p.y) < 220)) continue;
    if (blick.vulkan && Math.hypot(x - blick.vulkan.x, y - blick.vulkan.y) < blick.vulkan.r * .75) continue;
    const h = hoeheBei(L, x, y);
    if (v.wasser !== null && h < v.wasser + .1) continue;
    if (wasserfallSperre(L, x, y)) continue;
    const art = z() < .62 ? "baum" : "fels";
    const gr = art === "baum" ? .8 + z() * .9 : .5 + z() * .9;
    if (innen && L.requisiten.filter((q) => q.innen).length > 140) continue;
    L.requisiten.push({ x, y, h, art, gr, innen, dreh: z() * Math.PI * 2, var: Math.floor(z() * 4) });
    if (innen) L.hindernisse.push({ x, y, r: art === "baum" ? 34 * gr : 30 * gr });
  }
  return L;
}

/** Geländehöhe (Welteinheiten) bilinear aus dem Höhenfeld. */
/** Wasserfall-Bereich (Rinne oberhalb, Kante, Tosbecken): dort keine Bäume, kein Gras, kein Schilf. */
export function wasserfallSperre(L, x, y) {
  const w = L.blick && L.blick.wasserfall;
  if (!w || w.kante === undefined) return false;
  const rx = x - w.x, ry = y - w.y, sl = rx * w.dx + ry * w.dy, ql = Math.abs(-rx * w.dy + ry * w.dx);
  if (sl < w.kante + 30 && sl > -1000 && ql < w.rinne * 1.6) return true;
  if (Math.abs(sl - w.kante) < 60 && ql < 300) return true;
  return Math.hypot(sl - w.aufprall, ql) < 190;
}

export function hoeheBei(L, x, y) {
  const fx = (x + L.RAND_W) / L.zelle, fy = (y + L.RAND_W) / L.zelle;
  const i = Math.max(0, Math.min(L.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(L.ny - 2, Math.floor(fy)));
  const tx = Math.max(0, Math.min(1, fx - i)), ty = Math.max(0, Math.min(1, fy - j));
  const h = L.hoehe, n = L.nx;
  const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
}

/** Bauplatz prüfen: {ok, grund}. */
export function bauPruefen(L, x, y, tuerme) {
  if (x < RAND_BAU || y < RAND_BAU || x > L.B - RAND_BAU || y > L.H - RAND_BAU) return { ok: false, grund: "außerhalb" };
  const r = L.raster.naechster(x, y);
  if (r.d < WEG_BREITE * .5 + TURM_RADIUS) return { ok: false, grund: "auf dem Weg" };
  if (Math.hypot(x - L.reaktor.x, y - L.reaktor.y) < 150) return { ok: false, grund: "am Reaktor" };
  if (L.portale.some((p) => Math.hypot(x - p.x, y - p.y) < 130)) return { ok: false, grund: "am Portal" };
  if (tuerme.some((t) => Math.hypot(t.x - x, t.y - y) < TURM_RADIUS * 2.1)) return { ok: false, grund: "zu nah am Turm" };
  if (L.hindernisse.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + TURM_RADIUS * .8)) return { ok: false, grund: "Hindernis" };
  const h = hoeheBei(L, x, y);
  if (L.wasser !== null && h < L.wasser + .15) return { ok: false, grund: "im Wasser" };
  const s = Math.max(Math.abs(hoeheBei(L, x + 30, y) - hoeheBei(L, x - 30, y)), Math.abs(hoeheBei(L, x, y + 30) - hoeheBei(L, x, y - 30)));
  if (s > .9) return { ok: false, grund: "zu steil" };
  return { ok: true, grund: "" };
}
