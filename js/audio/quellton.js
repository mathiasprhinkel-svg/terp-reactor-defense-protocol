/* Zenith Web3D -- UDiSCo-Intro, Quellton (Runde 3, Owner 29.11.2026 13:0x „Ton aus den getrennten Quellen“, 14:4x „Ton ist ok“).

   Liest die QTN1-Daten (zenith.engine.udisco_intro.quellton_format) und rechnet den Ton aus Bausteinen wie die Python-Referenz:
   Beat als Drum-Synthese (Schablonen aus gefiltertem Rauschen, Kick-Sinus, 808-Linie), Ereignis- und Kamera-Effekte prozedural (Familien wie
   ereignis_sfx.py / kamera_whoosh.py, Zufallswerte des Originals aus den Daten), c-Effekte aus Rauschhülle und Tonspuren, Finale-Ebene und
   Raumbett prozedural; das Bett (USS2) kommt vom vorhandenen Spektral-Synth. Danach die Mischung nach den final11-Pegeln (Ducking, Beat-
   Einsatz, Sprach-Ducking, Glue), Lautheit −15 LUFS mit der Stimme und Begrenzer −1 dBFS. Biquads in transponierter Direktform II (wie
   scipy lfilter), eigene Zufallsfolge (mulberry32), Faltung über FFT (Overlap-Add). */
const SR = 48000, PI = Math.PI, N140 = 140 * SR, X = 18.3;
// Rückgabe an den Browser zwischen den Abschnitten (Owner 29.11.2026 15:4x: Ton-Rechnung sichtbar im Ladebalken)
const PZ = () => new Promise((r) => setTimeout(r, 0));
const F64 = (n) => new Float64Array(n), hz = (m) => 440 * 2 ** ((m - 69) / 12), clip = (v, a, b) => Math.min(b, Math.max(a, v));

export function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (inv ? 2 : -2) * PI / len, wr = Math.cos(w), wi = Math.sin(w);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export function zufall(saat) {
  let s = saat >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Zufall mit gleich() und gauss() wie quellton_fx.Zufall */
function Zf(saat) {
  const u = zufall(saat);
  return { u, gl: (a, b) => a + (b - a) * u(), ga: (n) => { const g = F64(n); for (let i = 0; i < n; i++) { const a = u(), b = u(); g[i] = Math.sqrt(-2 * Math.log(Math.max(a, 1e-12))) * Math.cos(2 * PI * b); } return g; } };
}
const gauss = (saat, n) => Zf(saat).ga(n);

// -- Filter ----------------------------------------------------------------------------------------------------------------------
function bq(art, f, q = 0.7071, db = 0) {
  f = clip(f, 5, SR * 0.49);
  const w0 = 2 * PI * f / SR, cw = Math.cos(w0), sw = Math.sin(w0), al = sw / (2 * q), A = 10 ** (db / 40);
  let b, a;
  if (art === 'lp') { b = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2]; a = [1 + al, -2 * cw, 1 - al]; }
  else if (art === 'hp') { b = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2]; a = [1 + al, -2 * cw, 1 - al]; }
  else if (art === 'bp') { b = [al, 0, -al]; a = [1 + al, -2 * cw, 1 - al]; }
  else { const r = 2 * Math.sqrt(A) * al; b = [A * ((A + 1) + (A - 1) * cw + r), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - r)];
    a = [(A + 1) - (A - 1) * cw + r, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - r]; }
  return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}
const BW4 = [0.5412, 1.3066], lp4 = (f) => BW4.map((q) => bq('lp', f, q)), hp4 = (f) => BW4.map((q) => bq('hp', f, q));
const lp2 = (f) => [bq('lp', f)], hp2 = (f) => [bq('hp', f)];
function band(lo, hi) {
  hi = Math.min(hi, SR * 0.45);
  if (hi / lo < 1.999) { const m = Math.sqrt(lo * hi), q = m / (hi - lo) * 0.6436; return [bq('bp', m, q), bq('bp', m, q)]; }
  return [bq('hp', lo), bq('lp', hi)];
}
/** Biquad-Stufen in DF2T über x[a..b) mit Zustand z (je Stufe [z1, z2]); in place. */
function stufe(x, st, z, a = 0, b = x.length) {
  for (let k = 0; k < st.length; k++) {
    const [b0, b1, b2, a1, a2] = st[k], zz = z[k];
    let z1 = zz[0], z2 = zz[1];
    for (let i = a; i < b; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; x[i] = y; }
    zz[0] = z1; zz[1] = z2;
  }
}
const nullz = (st) => st.map(() => [0, 0]);
const filt = (x, st) => { const y = Float64Array.from(x); stufe(y, st, nullz(st)); return y; };
const umk = (x) => x.slice().reverse();
const hinrueck = (x, st) => { const y = Float64Array.from(x); stufe(y, st, nullz(st)); y.reverse(); stufe(y, st, nullz(st)); return y.reverse(); };
function zeitvar(x, fn, blk) {
  const y = Float64Array.from(x);
  let z = null;
  for (let a = 0; a < y.length; a += blk) { const st = fn(a); if (!z) z = nullz(st); stufe(y, st, z, a, Math.min(y.length, a + blk)); }
  return y;
}
const iir1 = (x, c) => { const y = F64(x.length); let s = 0; for (let i = 0; i < x.length; i++) { s = x[i] + c * s; y[i] = s; } return y; };
function einpol(x, an, ru) {
  const au = Math.exp(-1 / (an * SR)), rr = Math.exp(-1 / (ru * SR)), y = F64(x.length);
  let s = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; s = v + (s - v) * (v > s ? au : rr); y[i] = s; }
  return y;
}
function gleitmittel(x, r) {
  const n = x.length, c = F64(n + 1), y = F64(n);
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + x[i];
  const o = ((r - 1) >> 1) + 1;
  for (let i = 0; i < n; i++) y[i] = (c[clip(i + o, 0, n)] - c[clip(i + o - r, 0, n)]) / r;
  return y;
}
const rms = (...xs) => { let s = 0, n = 0; for (const x of xs) { for (let i = 0; i < x.length; i++) s += x[i] * x[i]; n += x.length; } return Math.sqrt(s / n); };
const absmax = (...xs) => { let m = 0; for (const x of xs) for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m; };
const lin = (n, a, b) => { const y = F64(n), st = (b - a) / (n - 1); for (let i = 0; i < n; i++) y[i] = i * st + a; if (n > 1) y[n - 1] = b; else if (n) y[0] = a; return y; };   // wie np.linspace
/** np.interp */
function interp(t, xp, fp) {
  const y = F64(t.length);
  let j = 0;
  for (let i = 0; i < t.length; i++) {
    const v = t[i];
    if (v <= xp[0]) { y[i] = fp[0]; continue; }
    if (v >= xp[xp.length - 1]) { y[i] = fp[fp.length - 1]; continue; }
    while (xp[j + 1] < v) j++;
    while (j > 0 && xp[j] > v) j--;
    y[i] = fp[j] + (fp[j + 1] - fp[j]) * (v - xp[j]) / (xp[j + 1] - xp[j]);
  }
  return y;
}
const nextpow2 = (n) => { let m = 1; while (m < n) m <<= 1; return m; };
/** Faltung des reellen x mit zwei Impulsantworten zugleich (ir0 + i·ir1 als komplexe Antwort): Zustand und Blockschritt (Overlap-Add). */
function faltStart(x, ir, n) {
  const li = Math.max(ir[0].length, ir[1].length), M = nextpow2(Math.max(4096, 2 * li)), hr = F64(M), hi = F64(M);
  hr.set(ir[0].subarray(0, Math.min(ir[0].length, M))); hi.set(ir[1].subarray(0, Math.min(ir[1].length, M)));
  fft(hr, hi, false);
  return { x, n, M, L: M - li + 1, hr, hi, re: F64(M), im: F64(M), y: [F64(n), F64(n)], a: 0, ende: Math.min(x.length, n) };
}
function faltSchritt(s) {
  const { x, n, M, L, hr, hi, re, im, y, a } = s;
  re.fill(0); im.fill(0);
  re.set(x.subarray(a, Math.min(x.length, a + L)));
  fft(re, im, false);
  for (let k = 0; k < M; k++) { const r = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = r; }
  fft(re, im, true);
  for (let i = 0; i < M && a + i < n; i++) { y[0][a + i] += re[i] / M; y[1][a + i] += im[i] / M; }
  s.a += L;
}
/** [x*ir0, x*ir1], die ersten n Proben. */
function faltung2(x, ir, n = x.length) { const s = faltStart(x, ir, n); while (s.a < s.ende) faltSchritt(s); return s.y; }
/** Dasselbe mit Rückgabe an den Browser je 10 Blöcke (Ladebalken). */
async function faltung2A(x, ir, n, m = () => {}) {
  const s = faltStart(x, ir, n);
  for (let q = 1; s.a < s.ende; q++) { faltSchritt(s); if (q % 10 === 0) { m(s.a / n); await PZ(); } }
  return s.y;
}
/** Faltung x * ir, die ersten n Proben (Overlap-Add mit FFT). */
function faltung(x, ir, n = x.length) {
  const M = nextpow2(Math.max(4096, 2 * ir.length)), L = M - ir.length + 1, hr = F64(M), hi = F64(M), y = F64(n);
  hr.set(ir.subarray(0, Math.min(ir.length, M)));
  fft(hr, hi, false);
  const re = F64(M), im = F64(M);
  for (let a = 0; a < Math.min(x.length, n); a += L) {
    re.fill(0); im.fill(0);
    re.set(x.subarray(a, Math.min(x.length, a + L)));
    fft(re, im, false);
    for (let k = 0; k < M; k++) { const r = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = r; }
    fft(re, im, true);
    for (let i = 0; i < M && a + i < n; i++) y[a + i] += re[i] / M;
  }
  return y;
}
/** Stereo-Impulsantwort wie quellton_dsp.raum_ir */
function raumIr(saat, laenge, rtT, rtM, rtH, fruehe, vorMs) {
  const n = Math.floor(laenge * SR), vor = Math.floor(vorMs * SR / 1000), ir = [F64(n + vor), F64(n + vor)];
  for (let k = 0; k < 2; k++) {
    const r = gauss(saat * 2 + k, n), lo = filt(r, lp4(400)), hi = filt(r, hp4(4000)), y = F64(n);
    for (let i = 0; i < n; i++) {
      const t = i / SR, mi = r[i] - lo[i] - hi[i];
      y[i] = (lo[i] * Math.exp(-6.907755 * t / rtT) + mi * Math.exp(-6.907755 * t / rtM) + hi[i] * Math.exp(-6.907755 * t / rtH)) * Math.min(1, t / 0.012);
    }
    const u = zufall(saat * 7 + k), q = rms(y), uu = [];
    for (let j = 0; j < 3 * Math.max(fruehe, 1); j++) uu.push(u());
    for (let j = 0; j < fruehe; j++) y[Math.floor((0.004 + 0.056 * uu[3 * j]) * SR)] += (0.3 + 0.4 * uu[3 * j + 1]) * (uu[3 * j + 2] < 0.5 ? 1 : -1) * q * 40;
    ir[k].set(y, vor);
  }
  let s = 0;
  for (const c of ir) for (let i = 0; i < c.length; i++) s += c[i] * c[i];
  const g = 1 / Math.sqrt(s / 2);
  for (const c of ir) for (let i = 0; i < c.length; i++) c[i] *= g;
  return ir;
}
function pan(x, p) {
  const L = F64(x.length), R = F64(x.length);
  for (let i = 0; i < x.length; i++) { const w = (clip(typeof p === 'number' ? p : p[i], -1, 1) + 1) * PI / 4; L[i] = x[i] * Math.cos(w); R[i] = x[i] * Math.sin(w); }
  return [L, R];
}
/** Begrenzer wie klangkette.limiter: Vorschau-Minimum (Deque), sofortiger Angriff, Release; liefert den Verstärkungsverlauf. */
function begrenzer(L, R, deckeDb = -1, vorMs = 5, relMs = 150) {
  const decke = 10 ** (deckeDb / 20), vor = Math.max(1, Math.floor(vorMs * SR / 1000)), n = L.length, bed = F64(n + vor).fill(1), g = F64(n);
  for (let i = 0; i < n; i++) bed[i] = Math.min(1, decke / Math.max(Math.abs(L[i]), Math.abs(R[i]), 1e-12));
  const dq = new Int32Array(n + vor + 1), rel = Math.exp(-1 / (relMs * SR / 1000));
  let h = 0, t = 0, s = 1;
  for (let j = 0; j < Math.min(vor, n + vor); j++) { while (t > h && bed[dq[t - 1]] >= bed[j]) t--; dq[t++] = j; }
  for (let i = 0; i < n; i++) {
    const j = i + vor;
    while (t > h && bed[dq[t - 1]] >= bed[j]) t--;
    dq[t++] = j;
    while (dq[h] < i) h++;
    const v = bed[dq[h]];
    s = v < s ? v : v + (s - v) * rel;
    g[i] = s;
  }
  return g;
}
/** Integrierte Lautheit (BS.1770) über Stereo [a..n) */
function lufs(L, R) {
  let f0 = 1681.974450955533, q = 0.7071752369554196, k = Math.tan(PI * f0 / SR);
  const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / q + k * k;
  const s1 = [(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0];
  f0 = 38.13547087602444; q = 0.5003270373238773; k = Math.tan(PI * f0 / SR); a0 = 1 + k / q + k * k;
  const s2 = [1, -2, 1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0], blk = 0.4 * SR, hop = 0.1 * SR;
  const ys = [L, R].map((x) => filt(x, [s1, s2])), n = L.length, nb = 1 + Math.floor((n - blk) / hop), z = F64(nb);
  for (const y of ys) { const c = F64(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + y[i] * y[i]; for (let b = 0; b < nb; b++) z[b] += (c[b * hop + blk] - c[b * hop]) / blk; }
  const l = (v) => -0.691 + 10 * Math.log10(Math.max(v, 1e-30)), mit = (f) => { let s = 0, c = 0; for (const v of z) if (f(v)) { s += v; c++; } return c ? s / c : 0; };
  const rel = l(mit((v) => l(v) > -70)) - 10;
  return l(mit((v) => l(v) > -70 && l(v) > rel));
}

// -- Daten ---------------------------------------------------------------------------------------------------------------------
function lies(b) {
  let p = 0;
  const vi = () => { let n = 0, s = 0, x; do { x = b[p++]; n += (x & 127) * 2 ** s; s += 7; } while (x & 128); return n; };
  return { vi, zz: () => { const v = vi(); return v & 1 ? -(v + 1) / 2 : v / 2; }, u8: () => b[p++], s8: () => { const v = b[p++]; return v > 127 ? v - 256 : v; } };
}
const FAM = ['zeichen', 'bit', 'glitzern', 'scan', 'morph', 'einrasten', 'pruef', 'logo', 'verwerfen', 'fallen'];
const KART = [[500, 4500, 1.4, -9], [400, 3800, 1.2, -9.5], [700, 7000, 1, -6], [350, 5000, 1.6, -10], [300, 2800, 1.3, -11]];
const KNAMEN = ['g_fin', 'g_atm0', 'g_atm1', 'g_atm2', 'g_atm3', 'k_mu', 'k_m1', 'g_beat', 'g_riser', 'k_spitze', 'g_schicht', 'k_stimme', 'l_ref', 'k_final', 'kal_fx'];

export function dekodieren(blob) {
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength), ab = [];
  for (let o = 4; o < blob.length;) { const n = dv.getUint32(o, true); ab.push(blob.subarray(o + 4, o + 4 + n)); o += 4 + n; }
  const d = { konst: {} }, kd = new DataView(ab[0].buffer, ab[0].byteOffset, ab[0].byteLength);
  KNAMEN.forEach((k, i) => { d.konst[k] = kd.getFloat32(4 * i, true); });
  let r = lies(ab[1]);
  for (const nm of ['hart', 'weich']) { const l = []; let v = 0; for (let i = r.vi(); i--;) { v += r.vi(); l.push([v / 1000, (v + r.vi()) / 1000]); } d[nm] = l; }
  r = lies(ab[2]);
  d.saetze = []; for (let i = r.vi(); i--;) d.saetze.push([r.vi(), r.vi(), r.vi() / 10]);
  r = lies(ab[3]);
  const aS = r.vi() / 1000, nt = r.u8(), nb = r.u8(), nob = r.u8(), typen = [];
  for (let j = 0; j < nt; j++) {
    const form = [], tau = [];
    for (let b = 0; b < nb; b++) form.push(r.u8() - 64);
    for (let b = 0; b < nb; b++) tau.push(2 ** (r.u8() / 8) * 0.001);
    let kick = null;
    if (r.u8()) kick = { f0: 2 ** (r.u8() / 12), f1: 2 ** (r.u8() / 12), tf: r.vi() / 1000, ta: r.vi() / 1000, a: 10 ** (r.zz() / 20) };
    typen.push({ form, tau, kick });
  }
  const ns = r.vi(), sch = [];
  let v = Math.round(aS * 1000);
  for (let i = 0; i < ns; i++) { v += r.vi(); sch.push({ t: v / 1000 }); }
  for (const s of sch) s.typ = r.u8();
  v = 0; for (const s of sch) { v += r.zz(); s.g = 10 ** (v / 20); }
  const ob = []; for (let i = 0; i < nob - 1; i++) ob.push(r.u8() / 200);
  const nr = r.vi(), halb = F64(nr), db = F64(nr);
  let vh = 0, vd = 0; for (let i = 0; i < nr; i++) { vh += r.zz(); vd += r.zz(); halb[i] = vh; db[i] = vd; }
  d.beat = { aS, typen, sch, linie: { halb, db, ob } };
  r = lies(ab[4]);
  d.ev = [];
  v = 0;
  for (let i = r.vi(); i--;) {
    const fam = FAM[r.u8()], einzel = r.vi() / 1000 || null, dbe = r.s8(), ms = (v += r.zz()), dauer = r.vi() / 1000;
    const e = { fam: [fam, einzel, dbe], start: ms / 1000, dauer, pan: r.u8() / 100 - 1, int: r.u8() / 100 }, wb = r.u8();
    e.g = 10 ** (r.s8() / 40); e.dunkel = r.u8() === 1;
    const w = {}; if (wb !== 255) w.wahl = [wb >> 6, wb & 63];
    const zs = []; let vz = ms; for (let k = r.vi(); k--;) { vz += r.zz(); zs.push(vz / 1000); }
    if (zs.length) { e.einzeldauer = r.vi() / 1000; w.stempel = zs.map(() => { const va = r.s8() / 2, b = r.u8(); return [va, b >> 6, b & 63]; }); }
    e.zs = zs;
    const pk = []; let vp = 0; for (let k = r.vi(); k--;) { vp += r.vi(); const b = r.u8(); pk.push([vp * 48, b >> 6, 32, 0.3 + (b & 63) / 63 * 0.7]); }
    if (pk.length) w.pings = pk;
    e.w = w; d.ev.push(e);
  }
  r = lies(ab[5]);
  d.kam = []; v = 0;
  for (let i = r.vi(); i--;) {
    const art = r.u8(), ms = (v += r.zz()), dauer = r.vi() / 1000, vv = [];
    for (let k = 0; k < 5; k++) vv.push(r.u8() / 100);
    d.kam.push({ art, start: ms / 1000, dauer, v: vv, tempo: r.u8() / 20, ri: r.u8(), p0: r.u8() / 100 - 1, p1: r.u8() / 100 - 1, takt: r.u8(), int: r.u8() / 100, g: 10 ** (r.s8() / 40) });
  }
  r = lies(ab[6]);
  d.fx = []; v = 0;
  for (let i = r.vi(); i--;) {
    const ms = (v += r.zz()), n = r.vi() * 48, K = r.u8(), p = r.s8() / 64, br = r.u8() / 32, g = 10 ** ((r.u8() - 128) / 40), dbs = [];
    for (let b = 0; b < 12; b++) { const c = F64(K); let x = 0; for (let k = 0; k < K; k++) { x += r.zz(); c[k] = 2 * x; } dbs.push(c); }
    const sp = [];
    for (let k = r.vi(); k--;) {
      const r0 = r.vi(), L = r.vi(), idx = []; for (let j = 0; j < L; j += 4) idx.push(j); if (idx[idx.length - 1] !== L - 1) idx.push(L - 1);
      const fq = [], aq = []; let vf = 0, va = 0; for (const _ of idx) { vf += r.zz(); va += r.zz(); fq.push(vf); aq.push(va); }
      sp.push({ r0, L, idx, fq, aq });
    }
    const t = F64(K); for (let k = 0; k < K; k++) t[k] = (n / SR) * (k / (K - 1)) ** 2;
    d.fx.push({ start: ms / 1000, mo: { n, t, db: dbs, sp, pan: p, br, g } });
  }
  r = lies(ab[7]);
  const ph = []; for (let i = 0; i < 11; i++) ph.push(r.u8() * 2 * PI / 256);
  const kn = []; v = 0; for (let i = r.vi(); i--;) { v += r.vi(); kn.push([v * 48, 40 + 2 * r.u8(), r.u8() / 100, r.u8() / 100 - 1]); }
  d.atmos = { ph, kn };
  return d;
}

// -- Ereignis-Effekte (wie quellton_fx) ----------------------------------------------------------------------------------------
const AKK = { Am: [57, [0, 3, 7]], F: [53, [0, 4, 7]], C: [48, [0, 4, 7]], G: [55, [0, 4, 7]], Dm: [50, [0, 3, 7]], E: [52, [0, 4, 7]], A: [57, [0, 4, 7]] };
const ZYK = ['Am', 'Am', 'F', 'F', 'C', 'C', 'G', 'G'], TAKTE = 42, TAKT_S = 3.333333;
const akkName = (ti) => { const f = []; for (let i = 0; i < TAKTE - 4; i++) f.push(ZYK[i % 8]); f.push('Dm', 'E', 'A', 'A'); return f[clip(ti, 0, f.length - 1)]; };
const akkTone = (zeit) => { const [g, iv] = AKK[akkName(Math.floor(zeit / TAKT_S))]; return iv.map((i) => g + i); };
const huelle = (n, a, d, k = 4) => { const y = F64(n); for (let i = 0; i < n; i++) { const t = i / SR; y[i] = Math.min(1, t / Math.max(a, 1e-4)) * Math.exp(-k * Math.max(0, t - a) / Math.max(d, 1e-4)); } return y; };
const mul = (x, y) => { for (let i = 0; i < x.length; i++) x[i] *= typeof y === 'number' ? y : y[i]; return x; };
const addTo = (x, y, s = 1, o = 0) => { for (let i = 0; i < y.length && o + i < x.length; i++) if (o + i >= 0) x[o + i] += s * y[i]; return x; };
function ping(f, n, d, z, ob = [1, 2.76, 5.4], br = 0) {
  const y = F64(n);
  ob.forEach((o, k) => {
    const ff = f * o * (1 + br * z.gl(-1, 1)), ph = z.gl(0, 6.28);
    if (ff < SR * 0.45) for (let i = 0; i < n; i++) { const t = i / SR; y[i] += Math.sin(2 * PI * ff * t + ph) * 0.6 ** k * Math.exp(-t * (3 + 2 * k) / d); }
  });
  return y;
}
const rband = (n, lo, hi, z) => filt(z.ga(n), band(lo, hi));
const sinPot = (n, p) => { const y = lin(n, 0, PI); for (let i = 0; i < n; i++) y[i] = Math.sin(y[i]) ** p; return y; };
const cumsin = (f, s = 1) => { const y = F64(f.length); let p = 0; for (let i = 0; i < f.length; i++) { p += f[i]; y[i] = Math.sin(2 * PI * p * s / SR); } return y; };
const DET64 = (i) => -0.15 + 0.3 * i / 63;

function klang(fam, dauer, akk, int, z, wahl = null, pings = null) {
  const n = Math.max(Math.floor(dauer * SR), 64);
  let ton = akk[Math.floor(z.u() * akk.length) % akk.length], det = 2 ** (z.gl(-0.15, 0.15) / 12);
  if (wahl) { ton = akk[wahl[0] % akk.length]; det = 2 ** (DET64(wahl[1]) / 12); }
  const i = clip(int, 0.05, 1);
  let y;
  if (fam === 'glitzern' && pings) {
    y = F64(n);
    for (const [t0, ti, di, amp] of pings) addTo(y, klang('bit', 0.1, akk, i, z, [ti, di]), amp, t0);
    mul(y, sinPot(n, 0.5));
    return mul(y, i / (absmax(y) + 1e-9));
  }
  if (fam === 'zeichen') {
    const m = Math.min(n, Math.floor(0.09 * SR)), p = ping(hz(ton + 36) * det, m, 0.05, z), r = mul(rband(m, 3000, 9000, z), huelle(m, 0.0005, 0.006));
    y = mul(addTo(mul(p, 0.6), r, 0.5), huelle(m, 0.001, 0.04));
  } else if (fam === 'bit') {
    const m = Math.min(n, Math.floor(0.12 * SR));
    y = mul(ping(hz(ton + 48) * det, m, 0.08, z, [1, 2, 3.01], 0.002), huelle(m, 0.0008, 0.06));
  } else if (fam === 'glitzern') {
    y = F64(n);
    for (let k = Math.floor(dauer * 18 * i) + 1; k--;) { const t0 = Math.floor(z.u() * Math.max(1, n - 0.1 * SR)), s = klang('bit', 0.1, akk, i, z); addTo(y, s.subarray(0, n - t0), z.gl(0.3, 1), t0); }
    mul(y, sinPot(n, 0.5));
  } else if (fam === 'scan') {
    const fc = lin(n, 0, 1).map((t) => 800 * 8 ** t), r = zeitvar(z.ga(n), (a) => band(fc[a] * 0.85, fc[a] * 1.18), 512), m = absmax(r) + 1e-9, sp = sinPot(n, 0.7), f = hz(akk[0] + 12);
    y = F64(n); for (let k = 0; k < n; k++) y[k] = (r[k] / m + Math.sin(2 * PI * f * k / SR) * 0.25) * sp[k];
  } else if (fam === 'morph') {
    const f0 = hz(ton + 24) * det, gl = sinPot(n, 1).map((s) => f0 * (1 + 0.5 * s)), r = rband(n, 1500, 7000, z), sp = sinPot(n, 1.2);
    y = F64(n); let p = 0; for (let k = 0; k < n; k++) { p += gl[k]; const ph = 2 * PI * p / SR; y[k] = (0.4 * Math.sin(ph) + 0.3 * Math.sin(2.01 * ph) + 0.3 * r[k]) * sp[k]; }
  } else if (fam === 'einrasten') {
    const m = Math.min(n, Math.floor(0.35 * SR)), kl = mul(rband(m, 2500, 12000, z), huelle(m, 0.0003, 0.004)), h = huelle(m, 0.002, 0.08), f = hz(akk[0]);
    y = F64(m); for (let k = 0; k < m; k++) y[k] = 0.8 * kl[k] + 0.9 * Math.sin(2 * PI * f * k / SR) * h[k];
    addTo(y, ping(hz(ton + 24) * det, m, 0.12, z), 0.3);
  } else if (fam === 'pruef') {
    y = F64(n);
    [...akk].sort((a, b) => a - b).forEach((tt, k) => addTo(y, ping(hz(tt + 24 + (k === 0 ? 12 : 0)) * det, n, 0.9, z, [1, 2, 2.76, 4.07]), 0.5));
    mul(y, huelle(n, 0.003, 0.6, 2.5));
  } else if (fam === 'logo') {
    const t = lin(n, 0, 1);
    y = F64(n);
    for (const tt of [...akk, akk[0] + 12]) { const ph = z.gl(0, 6), f = hz(tt + 12); for (let k = 0; k < n; k++) y[k] += Math.sin(2 * PI * f * k / SR + ph) * 0.3; }
    const r = rband(n, 2000, 10000, z);
    for (let k = 0; k < n; k++) y[k] = (y[k] + r[k] * 0.25 * t[k]) * t[k] ** 1.5 * Math.min(1, (1 - t[k]) * 8);
  } else if (fam === 'verwerfen') {
    const m = Math.min(n, Math.floor(0.25 * SR)), f = F64(m); for (let k = 0; k < m; k++) f[k] = hz(ton + 12) * Math.exp(-k / SR * 3);
    y = mul(cumsin(f), huelle(m, 0.001, 0.08)); addTo(y, mul(rband(m, 400, 2500, z), huelle(m, 0.001, 0.02)), 0.2);
  } else {
    const t = lin(n, 0, 1), r = rband(n, 600, 6000, z), f = t.map((v) => hz(ton + 24) * (1 - 0.6 * v)), s = cumsin(f);
    y = F64(n); for (let k = 0; k < n; k++) y[k] = r[k] * (1 - t[k]) ** 1.5 + 0.4 * s[k] * (1 - t[k]);
  }
  const out = F64(n); out.set(y.subarray(0, n));
  return mul(out, i / (absmax(out) + 1e-9));
}

function ereignis(e, saat) {
  const [fam, einzel, db] = e.fam, n = Math.round(e.dauer * SR), z = Zf(saat), Y = [F64(n), F64(n)], w = e.w;
  if (e.zs.length) {
    const ed = Math.min(e.einzeldauer || einzel || 0.12, einzel || 0.4);
    e.zs.forEach((t, k) => {
      let va = z.gl(-3, 3), wahl = null;
      if (w.stempel) { va = w.stempel[k][0]; wahl = w.stempel[k].slice(1); }
      const s = klang(fam, ed, akkTone(t), e.int * 10 ** (va / 20), z, wahl), i = Math.round((t - e.start) * SR);
      if (i >= n) return;
      const [l, r] = pan(s.subarray(0, n - i), e.pan + z.gl(-0.15, 0.15));
      addTo(Y[0], l, 1, i); addTo(Y[1], r, 1, i);
    });
  } else {
    const s = klang(fam, e.dauer, akkTone(e.start), e.int, z, w.wahl || null, w.pings || null), x = F64(n);
    x.set(s.subarray(0, n));
    const [l, r] = pan(x, e.pan); Y[0] = l; Y[1] = r;
  }
  const na = Math.min(n, Math.floor(Math.min(0.3, 0.3 * e.dauer) * SR));
  if (na) { const c = lin(na, 0, PI / 2); for (const y of Y) for (let k = 0; k < na; k++) y[n - na + k] *= Math.cos(c[k]) ** 2; }
  const ziel = 10 ** ((db - 1) / 20) * clip(e.int / 0.6, 0.3, 1.2), g = Math.min(ziel, 10 ** (-1 / 20)) / Math.max(absmax(...Y), 1e-12);
  for (const y of Y) mul(y, g);
  if (e.dunkel) { const D = Y.map((y) => hinrueck(y, lp4(1500))), f = rms(...Y) / (rms(...D) + 1e-12) * 0.8; return D.map((y) => mul(y, f)); }
  return Y;
}

// -- Kamera-Effekte (wie kamera_whoosh.py) -------------------------------------------------------------------------------------
function pchip(y, n) {
  const k = y.length, h = 1 / (k - 1), m = [], d = new Array(k).fill(0);
  for (let j = 0; j < k - 1; j++) m.push((y[j + 1] - y[j]) / h);
  for (let j = 1; j < k - 1; j++) if (m[j - 1] * m[j] > 0) d[j] = 2 / (1 / m[j - 1] + 1 / m[j]);
  for (const [j, m0, m1] of [[0, m[0], m[1]], [k - 1, m[k - 2], m[k - 3]]]) {
    let v = (3 * m0 - m1) / 2;
    if (Math.sign(v) !== Math.sign(m0)) v = 0; else if (Math.sign(m0) !== Math.sign(m1) && Math.abs(v) > 3 * Math.abs(m0)) v = 3 * m0;
    d[j] = v;
  }
  const out = F64(n);
  for (let s = 0; s < n; s++) {
    const x = n > 1 ? (s === n - 1 ? 1 : s * (1 / (n - 1))) : 0, i = Math.min(Math.floor(x / h), k - 2), t = (x - i * h) / h;
    out[s] = clip((2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * h * d[i] + (-2 * t ** 3 + 3 * t ** 2) * y[i + 1] + (t ** 3 - t ** 2) * h * d[i + 1], 0, 1);
  }
  return out;
}
const bpZv = (x, fc, q) => zeitvar(x, (a) => { const f = clip(fc[a], 60, SR * 0.45), bw = f / q; return band(Math.max(30, f - bw / 2), Math.min(SR * 0.49, f + bw / 2)); }, 256);
function exciter(m, ab, an, anteil) {
  const b = hinrueck(m, hp4(ab)), s = rms(b) + 1e-12, t = b.map((v) => Math.tanh(an * v / (3 * s)) * s), neu = hinrueck(t, hp4(Math.min(ab * 2, SR * 0.45)));
  const g = anteil * rms(m) / (rms(neu) + 1e-12), y = F64(m.length);
  for (let i = 0; i < m.length; i++) y[i] = m[i] + g * neu[i];
  return y;
}
function kamera(c, saat) {
  const n = Math.round(c.dauer * SR), z = Zf(saat), [fmin, fmax, q, pegel] = KART[c.art], v = pchip(c.v, n), t = lin(n, 0, 1), fc = F64(n);
  const ri = c.ri, art = c.art;
  for (let i = 0; i < n; i++) fc[i] = fmin * (fmax / fmin) ** clip(0.35 + 0.65 * v[i] + 0.35 * (t[i] - 0.5) * (ri === 1 ? 1 : ri === 2 ? -1 : 0) + 0.08 * Math.log1p(c.tempo), 0, 1.3);
  if (art === 2) { let im = 0; for (let i = 1; i < n; i++) if (v[i] > v[im]) im = i; const mi = im / Math.max(1, n - 1); for (let i = 0; i < n; i++) fc[i] *= 1 + 0.35 * Math.tanh((mi - t[i]) / 0.08); }
  const g0 = z.ga(n), r0 = iir1(g0, 0.97), r = F64(n);
  for (let i = 0; i < n; i++) r[i] = r0[i] * 0.1 + g0[i] * 0.6;
  const luft = bpZv(r, fc, q), l2 = bpZv(umk(r), fc.map((f) => f * 2.1), q * 1.5), hl = v.map((x) => x ** 1.3);
  const ein = Math.floor(Math.min(0.15, 0.25 * c.dauer) * SR), aus = Math.floor(Math.min(0.4, 0.35 * c.dauer) * SR), ce = lin(ein, 0, PI / 2), ca = lin(aus, 0, PI / 2);
  for (let i = 0; i < ein; i++) hl[i] *= Math.sin(ce[i]) ** 2;
  for (let i = 0; i < aus; i++) hl[n - aus + i] *= Math.cos(ca[i]) ** 2;
  for (let i = 0; i < n; i++) luft[i] = (luft[i] + 0.35 * l2[i]) * hl[i];
  const [gr, iv] = AKK[akkName(c.takt - 1)], ton = F64(n);
  for (const m of [...iv.map((x) => gr + 24 + x), gr + 36 + iv[0]]) { const f = hz(m); addTo(ton, filt(r, band(f * 0.985, f * 1.015))); }
  const rt = rms(ton); mul(ton, hl); mul(ton, 0.45 * rms(luft) / (rt + 1e-12));
  let mono = exciter(luft.map((x, i) => x + ton[i]), 1500, 2.5, 0.12);
  const A = 10 ** (3 / 40);
  mono = hinrueck(filt(mono, [bq('hs', 6000, 1 / Math.sqrt((A + 1 / A) * (1 / 0.7 - 1) + 2), 3)]), hp4(90));
  let p0 = c.p0, p1 = c.p1;
  if (art === 1) [p0, p1] = p1 >= p0 ? [-0.9, 0.9] : [0.9, -0.9];
  let sv = 0; for (let i = 0; i < n; i++) sv += v[i];
  const pn = F64(n); let cs = 0; for (let i = 0; i < n; i++) { cs += v[i]; pn[i] = p0 + (p1 - p0) * cs / Math.max(sv, 1e-9); }
  const Y = pan(mono, pn);
  for (const y of Y) for (let i = 0; i < aus; i++) y[n - aus + i] *= Math.cos(ca[i]) ** 2;
  const g = 10 ** ((pegel - 5 * (1 - c.int)) / 20) / Math.max(absmax(...Y), 1e-12);
  return Y.map((y) => mul(y, g));
}

// -- c-Effekte (wie quellton_fxmodell) -----------------------------------------------------------------------------------------
function melM(nb, nfft, lo, hi) {
  const mel = (h) => 2595 * Math.log10(1 + h / 700), a = mel(lo), b = mel(hi), k = [], M = [];
  for (let i = 0; i < nb + 2; i++) k.push(700 * (10 ** ((a + (b - a) * i / (nb + 1)) / 2595) - 1));
  for (let j = 0; j < nb; j++) { const r = F64(nfft / 2 + 1); for (let i = 0; i <= nfft / 2; i++) { const f = i * SR / nfft; r[i] = Math.max(0, Math.min((f - k[j]) / (k[j + 1] - k[j]), (k[j + 2] - f) / (k[j + 2] - k[j + 1]))); } M.push(r); }
  return M;
}
function wnorm(M) { const nb = M.length, nn = M[0].length, s = F64(nn); for (const r of M) for (let i = 0; i < nn; i++) s[i] += r[i]; return M.map((r) => r.map((v, i) => v / (s[i] + 1e-12))); }
const rsum = (M) => M.map((r) => r.reduce((a, b) => a + b, 0));
const hannW = (n) => { const w = F64(n); for (let i = 0; i < n; i++) w[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * PI * i / n)); return w; };
/** Ein Rahmen geformtes Rauschen: Leistung je Bin p, Phasen aus u (irfft wie numpy). */
function rahmen(p, u, nf, w, y, o) {
  const re = F64(nf), im = F64(nf), nh = nf / 2;
  for (let j = 0; j <= nh; j++) { const m = Math.sqrt(p[j]), ph = 2 * PI * u(); re[j] = m * Math.cos(ph); im[j] = j === 0 || j === nh ? 0 : m * Math.sin(ph); }
  for (let j = 1; j < nh; j++) { re[nf - j] = re[j]; im[nf - j] = -im[j]; }
  fft(re, im, true);
  for (let i = 0; i < nf; i++) y[o + i] += re[i] / nf * w[i];
}
let FXM = null;
function fxRausch(t, db, n, saat, kal) {
  if (!FXM) { const M = melM(12, 1024, 40, 16000); FXM = { W: wnorm(M), B: rsum(M), w: hannW(1024) }; }
  const r = Math.ceil(n / 256), y = F64(n + 2048), u = zufall(saat), p = F64(513);
  const g = db.map((c) => interp(Float64Array.from({ length: r }, (_, k) => k * 256 / SR), t, c));
  for (let k = 0; k < r; k++) {
    p.fill(0);
    for (let b = 0; b < 12; b++) { const e = 10 ** (g[b][k] / 10) / FXM.B[b], wb = FXM.W[b]; for (let j = 0; j <= 512; j++) p[j] += e * wb[j]; }
    rahmen(p, u, 1024, FXM.w, y, k * 256);
  }
  return mul(y.slice(512, 512 + n), kal);
}
function fxTon(sp, n, saat) {
  const y = F64(n), u = zufall(saat), uu = sp.map(() => u());
  sp.forEach((s, k) => {
    const tk = s.idx.map((i) => (s.r0 + i) * 480), f = s.fq.map((q) => 20 * 2 ** (q / 96)), a = s.aq.map((q) => 10 ** (q * 2 / 20));
    const t0 = s.r0 * 480 - 480, t1 = (s.r0 + s.L) * 480, a0 = Math.max(0, t0), a1 = Math.min(n, t1);
    if (a1 <= a0) return;
    const tt = Float64Array.from({ length: a1 - a0 }, (_, i) => a0 + i), fi = interp(tt, tk, f), ai = interp(tt, [t0, ...tk, t1], [0, ...a, 0]);
    let p = 0;
    for (let i = 0; i < tt.length; i++) { p += fi[i]; y[a0 + i] += ai[i] * Math.sin(2 * PI * p / SR + 2 * PI * uu[k]); }
  });
  return y;
}
function fxSynth(mo, saat, kal) {
  const mid = fxTon(mo.sp, mo.n, saat), r1 = fxRausch(mo.t, mo.db, mo.n, saat + 1, kal), side = fxRausch(mo.t, mo.db, mo.n, saat + 2, kal), L = F64(mo.n), R = F64(mo.n);
  for (let i = 0; i < mo.n; i++) { const m = mid[i] + r1[i], s = side[i] * mo.br; L[i] = (m * (1 - mo.pan) + s) * mo.g; R[i] = (m * (1 + mo.pan) - s) * mo.g; }
  return [L, R];
}

// -- Beat (wie quellton_beat) --------------------------------------------------------------------------------------------------
let BTM = null;
function schablone(typ, saat, kick) {
  if (!BTM) BTM = { W: wnorm(melM(24, 512, 30, 16000)), B: rsum(melM(24, 1024, 30, 16000)), w: hannW(512) };
  const n = Math.floor(0.6 * SR), ra = Math.floor(n / 128), y = F64(n + 512), u = zufall(saat), p = F64(257);
  const form = typ.form.map((f, b) => (kick && b < 1 ? 0 : 10 ** (f / 10)));
  for (let r = 0; r < ra; r++) {
    const t = r * 128 / SR, sk = Math.min(1, (t + 128 / SR) / 0.002);
    p.fill(0);
    for (let b = 0; b < 24; b++) { const e = form[b] * Math.exp(-2 * t / typ.tau[b]) * sk / BTM.B[b], wb = BTM.W[b]; for (let j = 0; j <= 256; j++) p[j] += e * wb[j]; }
    rahmen(p, u, 512, BTM.w, y, r * 128);
  }
  const out = y.slice(256, 256 + n);
  if (kick) { let ph = 0; for (let i = 0; i < n; i++) { const tt = i / SR; ph += kick.f1 + (kick.f0 - kick.f1) * Math.exp(-tt / kick.tf); out[i] += kick.a * Math.sin(2 * PI * ph / SR) * Math.exp(-tt / kick.ta) * Math.min(1, tt / 0.001); } }
  return out;
}
async function beatSynth(bt, n, m = () => {}) {
  const y = F64(n + Math.floor(0.6 * SR)), cache = new Map(), zz = new Array(bt.typen.length).fill(0);
  for (const [q, h] of bt.sch.entries()) {
    if (q % 120 === 0) { m(0.6 * q / bt.sch.length); await PZ(); }
    const j = h.typ, v = zz[j]++ % 4, key = j * 4 + v;
    if (!cache.has(key)) cache.set(key, schablone(bt.typen[j], 1000 * j + v, bt.typen[j].kick));
    const i = Math.round(h.t * SR) - 256;
    if (i >= 0) addTo(y, cache.get(key), h.g, i);
  }
  const a = Math.round(bt.aS * SR), li = bt.linie, nr = li.halb.length, mm = Math.min(n - a, nr * 960);
  const tm = Float64Array.from({ length: nr }, (_, r) => (r + 0.5) * 960), tt = Float64Array.from({ length: mm }, (_, i) => i);
  const f = interp(tt, tm, li.halb.map((h) => 27.5 * 2 ** (h / 96))), am = interp(tt, tm, li.db.map((d) => 10 ** (d / 20)));
  let ph = 0;
  for (let i = 0; i < mm; i++) {
    if (i % 480000 === 0) { m(0.6 + 0.4 * i / mm); await PZ(); }
    ph += f[i];
    const p = 2 * PI * ph / SR;
    const s1 = Math.sin(p), c2 = 2 * Math.cos(p);   // sin(j·p) über die Rekursion s_j = 2 cos p · s_(j−1) − s_(j−2)
    let s = s1, a1 = s1, a0 = 0;
    for (let j = 0; j < li.ob.length; j++) { const a2 = c2 * a1 - a0; s += li.ob[j] * a2; a0 = a1; a1 = a2; }
    y[a + i] += s * (am[i] < 1e-4 ? 0 : am[i]);
  }
  return y.subarray(0, n);
}

// -- Finale-Ebene und Raumbett (wie quellton_finale) ---------------------------------------------------------------------------
async function hall(x, z, rt, anteil, laenge) {
  const ir = raumIr(Math.floor(z.u() * 1e9), laenge || rt * 1.6, rt * 1.1, rt, rt * 0.7, 4, 25), m = Array.isArray(x) ? x[0].map((v, i) => (v + x[1][i]) / 2) : x;
  const L = m.length + ir[0].length - 1, nass = await faltung2A(m, ir, L), tr = Array.isArray(x) ? x : [m, m];
  const T = tr.map((c) => { const y = F64(L); y.set(c); return y; }), g = rms(...T) / (rms(...nass) + 1e-12);
  return T.map((c, k) => c.map((v, i) => (1 - anteil) * v + anteil * nass[k][i] * g));
}
const saett = (x, a) => { const s = rms(x) + 1e-12; return x.map((v) => Math.tanh(a * v / (3 * s)) * 3 * s / a); };
const norm = (x) => mul(Float64Array.from(x), 1 / (absmax(x) + 1e-9));
function stab(m, k) { const v = F64(k); for (const d of [-0.08, 0, 0.08]) { const f = hz(m + d); for (let i = 0; i < k; i++) v[i] += 2 * ((i * f / SR) % 1) - 1; } return mul(filt(v, lp2(1200)), 1 / 3); }
const sl = (X2, a, b) => X2.map((c) => c.slice(a, b));
async function finale(n, m = () => {}, imp = 135, sog = 130.5, takt = 3.333333) {
  const z = Zf(4242), E = [F64(n + 10 * SR), F64(n + 10 * SR)], ii = Math.round(imp * SR), rl = imp - sog;
  const akk = F64(4 * SR); for (const m of [57, 61, 64]) addTo(akk, stab(m, 4 * SR), 0.4);
  const sn = Math.floor(rl * SR);
  let sw = sl((await hall(akk, z, 3.5, 0.85)), 0, sn); const rl2 = lin(sw[0].length, 0, 1);
  sw = sw.map((c) => { const r = umk(c); return r.map((v, i) => v * rl2[i] ** 2); });
  const t = lin(sn, 0, 1), fc = t.map((v) => 300 * 30 ** v), sweep = zeitvar(z.ga(sn), (a) => band(fc[a] * 0.7, fc[a] * 1.4), 512).map((v, i) => v * t[i] ** 2.2);
  const swS = sl((await hall(sweep, z, 1.5, 0.3)), 0, sn), puls = F64(sn), k = Math.floor(0.06 * SR);
  for (let tz = 0; tz < rl - 0.05;) {
    const rest = rl - tz, st = rest > 4 ? takt / 4 : rest > 2 ? takt / 8 : rest > 0.8 ? takt / 16 : takt / 32, i = Math.floor(tz * SR), b = filt(z.ga(k), band(1500, 9000));
    for (let j = 0; j < k; j++) b[j] = b[j] * Math.exp(-j / (0.012 * SR)) + 0.6 * Math.sin(2 * PI * 180 * j / SR) * Math.exp(-j / (0.02 * SR));
    addTo(puls, b.subarray(0, sn - i), 0.3 + 0.7 * tz / rl, i);
    tz += st;
  }
  m(0.25); await PZ();
  const puS = sl((await hall(saett(puls, 1.6), z, 1.2, 0.25)), 0, sn);
  const g1 = 0.7 / (absmax(...sw) + 1e-9), g2 = 0.5 / (absmax(...swS) + 1e-9), g3 = 0.35 / (absmax(...puS) + 1e-9);
  for (let c = 0; c < 2; c++) for (let i = 0; i < sn; i++) E[c][ii - sn + i] += sw[c][i] * g1 + swS[c][i] * g2 + puS[c][i] * g3;
  m(0.4); await PZ();
  const li = 6 * SR, tt = Float64Array.from({ length: li }, (_, i) => i / SR), f33 = hz(33);
  const sub = saett(cumsin(tt.map((x) => f33 * (0.75 + 0.25 * Math.exp(-x / 0.6)))).map((v, i) => v * Math.exp(-tt[i] / 1.8)), 1.8);
  const boom = filt(z.ga(li), lp4(180)).map((v, i) => v * Math.exp(-tt[i] / 0.35)), crack = filt(z.ga(li), hp4(2500)).map((v, i) => v * Math.exp(-tt[i] / 0.05));
  const schlag = filt(z.ga(li), lp2(3000)).map((v, i) => v * Math.exp(-tt[i] / 0.15) + 1.5 * Math.sin(2 * PI * 70 * tt[i]) * Math.exp(-tt[i] / 0.12));
  let st = F64(li);
  for (const m of [45, 57, 61, 64, 69]) for (const v of [-0.08, 0, 0.08]) { const f = hz(m + v), a = m < 60 ? 0.5 : 0.35; for (let i = 0; i < li; i++) st[i] += (2 * ((i * f / SR) % 1) - 1) * a; }
  st = filt(filt(st, lp2(5000)).map((v, i) => v * Math.exp(-i / (0.7 * SR))), lp2(1800));
  m(0.55); await PZ();
  const chord = (await hall(norm(st), z, 2, 0.35, 6)), im = F64(li), nsu = norm(sub), nbo = norm(boom), ncr = norm(crack), nsc = norm(schlag);
  for (let i = 0; i < li; i++) im[i] = 0.9 * nsu[i] + 0.6 * nbo[i] + 0.35 * ncr[i] + 0.6 * nsc[i];
  m(0.7); await PZ();
  const ih = sl((await hall(im, z, 2, 0.3)), 0, li), gi = 1 / (absmax(...ih) + 1e-9), gc = 0.9 / (absmax(...sl(chord, 0, li)) + 1e-9);
  for (let c = 0; c < 2; c++) for (let i = 0; i < li && ii + i < E[c].length; i++) E[c][ii + i] += ih[c][i] * gi + chord[c][i] * gc;
  const kt = Math.floor(4.5 * SR), tf = F64(kt);
  for (let i = 0; i < kt; i++) { const x = i / SR; tf[i] = (Math.sin(2 * PI * hz(33) * x) + 0.6 * Math.sin(2 * PI * hz(45) * x) + 0.35 * Math.sin(2 * PI * hz(40) * x)) * Math.exp(-x / 1.6) * Math.min(1, x / 0.05); }
  m(0.85); await PZ();
  const th = sl((await hall(filt(tf, lp2(400)), z, 3, 0.4)), 0, kt), gt = 0.35 / (absmax(...th) + 1e-9);
  for (let c = 0; c < 2; c++) addTo(E[c], th[c], gt, ii);
  m(0.93); await PZ();
  const Y = E.map((c) => c.slice(0, n)), e = Math.floor(1.5 * SR), ce = lin(e, 0, PI / 2);
  for (const y of Y) for (let i = 0; i < e; i++) y[n - e + i] *= Math.cos(ce[i]) ** 2;
  const g = 10 ** (-1.5 / 20) / (absmax(...Y) + 1e-12), id = ii + Math.floor(0.12 * SR);
  for (const [c, y] of Y.entries()) { m(0.95 + 0.025 * c); await PZ(); mul(y, g); const tl = hinrueck(y.slice(id), lp4(3000)); for (let i = id; i < n; i++) y[i] -= 0.85 * (y[i] - tl[i - id]); }
  return Y;
}
async function atmos(zw, g, m = () => {}) {
  const z = Zf(2911), n = Math.round((Math.round(X * SR) + 5 * SR)), ph = zw.ph.slice(5);
  let pi = 0;
  const lfo = (f, tiefe = 1) => { const p = ph[pi++], y = F64(n); for (let i = 0; i < n; i++) y[i] = tiefe * Math.sin(2 * PI * f * i / SR + p); return y; };
  let dr = F64(n);
  [[55, 1], [55.18, 0.8], [82.41, 0.5], [82.2, 0.4], [110, 0.2]].forEach(([f, a], j) => { for (let i = 0; i < n; i++) dr[i] += a * Math.sin(2 * PI * f * i / SR + zw.ph[j]); });
  const l1 = lfo(0.05); for (let i = 0; i < n; i++) dr[i] *= 0.75 + 0.25 * l1[i];
  dr = filt(dr, lp2(180));
  m(0.15); await PZ();
  const drS = pan(dr, mul(lfo(0.02), 0.15)), mi = lfo(0.03, 1.2).map((v) => 600 * 2 ** v);
  m(0.25); await PZ();
  const luft = zeitvar(z.ga(n), (a) => band(mi[a] * 0.5, Math.min(mi[a] * 1.8, SR * 0.45)), 1024), l7 = lfo(0.07), l13 = lfo(0.013);
  for (let i = 0; i < n; i++) luft[i] *= 0.55 + 0.45 * (0.5 + 0.5 * l7[i]) * (0.5 + 0.5 * l13[i]);
  m(0.45); await PZ();
  const ir = raumIr(Math.floor(z.u() * 1e9), 6, 5.5, 5, 3, 0, 40), l4 = lfo(0.04), lS = (await faltung2A(luft, ir, n, (q) => m(0.45 + 0.3 * q))).map((c) => c.map((v, i) => v * (1 + 0.25 * l4[i])));
  m(0.75); await PZ();
  const kn = [F64(n), F64(n)];
  for (const [i, k, a, p] of zw.kn) { const c = filt(z.ga(k), band(3000, 12000)); for (let j = 0; j < k; j++) c[j] *= Math.exp(-j / (k / 4)) * a; const [l, r] = pan(c, p); addTo(kn[0], l, 1, i); addTo(kn[1], r, 1, i); }
  const pu = F64(n), kk = Math.floor(0.4 * SR);
  for (let j = 0, tz = 1; tz < n / SR; tz = 1 + ++j * (2 * 60 / 72)) { const i = Math.floor(tz * SR); for (let j = 0; j < kk && i + j < n; j++) pu[i + j] += Math.sin(2 * PI * 45 * j / SR) * Math.exp(-j / (0.09 * SR)); }
  m(0.9); await PZ();
  const puS = pan(pu, 0), ne = 3 * SR, i0 = Math.round(X * SR), out = [F64(n), F64(n)], c2 = lin(n - (i0 - ne / 2), 0, PI / 2), e2 = lin(2 * SR, 0, 1);
  for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) {
    let h = 1; if (i < 2 * SR) h = e2[i] ** 2; if (i >= i0 - ne / 2) h = Math.cos(c2[i - (i0 - ne / 2)]) ** 2;
    out[c][i] = (drS[c][i] * g[0] + lS[c][i] * g[1] + kn[c][i] * g[2] + puS[c][i] * g[3]) * h;
  }
  return out;
}

// -- Mischung (wie quellton_mix) -----------------------------------------------------------------------------------------------
// Speicher: lange Spuren als Float32Array, Zwischenrechnung in Float64 je Kanal in Hilfsfunktionen (Zwischenspeicher werden danach frei).
const F32 = (n) => new Float32Array(n);
function stufen(n, ber) { const r = F64(n); for (const [a, b] of ber) r.fill(1, Math.floor(a * SR), Math.min(n, Math.floor(b * SR))); return r; }
function mischen1(S, k, hart, weich) {
  const n = N140, dh = einpol(stufen(n, hart), 0.025, 0.35), dw = einpol(stufen(n, weich), 0.08, 0.5), gb = 10 ** (-4 / 20) - 1;
  const i0 = 121 * SR, i1 = 130.5 * SR, r = 0.5 * SR, gr = 10 ** (-6 / 20);
  const ruhe = (i) => (i >= i0 && i < i1 ? gr : i >= i0 - r && i < i0 ? 1 + (gr - 1) * (i - i0 + r) / (r - 1) : i >= i1 && i < i1 + r ? gr + (1 - gr) * (i - i1) / (r - 1) : 1);
  const kanal = (c) => {
    const mu = S.bett[c], bd = hinrueck(mu, band(2000, 8000)), y = F32(n), fx = S.fx[c], ka = S.kam[c], ev = S.ev[c], fi = S.fin[c];
    for (let i = 0; i < n; i++) {
      const m = (mu[i] + bd[i] * gb * Math.max(dw[i], dh[i])) * 10 ** (-4 * dh[i] / 20);
      y[i] = (m + (fx[i] * 10 ** (-6 / 20) + ka[i] * 10 ** (-8 / 20) + ev[i] * 10 ** (-4 / 20)) * ruhe(i) + fi[i] * 10 ** (2.5 / 20)) * k.k_m1;
    }
    return y;
  };
  return kanal;
}
const BT_ = { ie: Math.round(67.61 * SR), ia: Math.round(132.61 * SR), tn: Math.round(4 * 60 / 144 * SR), r: Math.floor(0.08 * SR), ii: Math.round(135 * SR), ra: Math.floor(0.25 * SR) };
BT_.iu = BT_.ie - Math.round(3.333 * SR); BT_.ma = BT_.ie - BT_.iu;
function beatSpur(beat, k) {
  const { ie, ia, iu, tn, r, ii, ra, ma } = BT_, n = N140, kk = Math.min(tn, n - ii), s = F64(n);
  s.set(beat.subarray(0, n)); s.fill(0, 0, iu);
  const tk = s.slice(ia - tn, ia - tn + kk);
  for (let i = 0; i < r; i++) s[ia + i] *= 1 - i / (r - 1);
  s.fill(0, ia + r);
  for (let i = 0; i < ra; i++) tk[kk - ra + i] *= 1 - i / (ra - 1);
  addTo(s, tk, 1, ii);
  stufe(s, hp2(28), nullz(hp2(28)));
  const hh = hinrueck(s, hp2(7000)), gh = 10 ** (-3 / 20) - 1;
  for (let i = 0; i < n; i++) s[i] += hh[i] * gh;
  const au = zeitvar(s.subarray(iu, ie), (s0) => lp2(120 * (2000 / 120) ** ((s0 / ma) ** 2)), 1024), hk = lin(ma, 0.15, 0.8);
  for (let i = 0; i < ma; i++) s[iu + i] = au[i] * hk[i] ** 1.5;
  return mul(s, k.g_beat);
}
function pumpe(sp) {
  const { ie, ia } = BT_, kick = filt(sp, band(40, 120));
  for (let i = 0; i < kick.length; i++) kick[i] = Math.abs(kick[i]);
  const ak = Math.exp(-1 / (0.005 * SR)), rk = Math.exp(-1 / (0.18 * SR)), e1 = filt(kick, [[1 - rk, 0, 0, -rk, 0]]);
  stufe(kick, [[1 - ak, 0, 0, -ak, 0]], [[0, 0]]);
  for (let i = 0; i < e1.length; i++) e1[i] = Math.max(e1[i], kick[i]);
  const so = e1.slice(ie, ia).sort(), pq = so.length - 1, pz = 0.99 * pq, p99 = so[Math.floor(pz)] + (so[Math.min(pq, Math.floor(pz) + 1)] - so[Math.floor(pz)]) * (pz - Math.floor(pz));
  const g = F32(e1.length);
  for (let i = 0; i < e1.length; i++) g[i] = 10 ** (-2.5 * clip(e1[i] / (p99 + 1e-12), 0, 1) / 20);
  return g;
}
async function mischBeat(x, beat, k, m = () => {}) {
  const { ie, ia, iu, r, ma } = BT_, n = N140, sp = beatSpur(beat, k);
  m(0.3); await PZ();
  const gp = pumpe(sp), rm = Math.floor(0.6 * SR), gb = 10 ** (-9 / 20) - 1;
  const rz = [gauss(2913, ma), gauss(2914, ma)].map((g) => zeitvar(g, (s0) => hp2(300 * (6000 / 300) ** (s0 / ma)), 1024)), rt = lin(ma, 0, 1);
  for (const c of rz) for (let i = 0; i < ma; i++) c[i] *= rt[i] ** 3 * k.g_riser;
  const wm = (i) => (i >= iu && i < ie ? (1 - Math.cos(PI * (i - iu) / (ma - 1))) / 2 : i >= ie && i < ia ? 1 : i >= ia && i < ia + rm ? (1 + Math.cos(PI * (i - ia) / (rm - 1))) / 2 : 0);
  const w = (i) => (i >= iu && i < ie ? (i - iu) / (ma - 1) : i >= ie && i < ia ? 1 : i >= ia && i < ia + r ? 1 - (i - ia) / (r - 1) : 0);
  const kanal = (c) => {
    const y = F64(n), xc = x[c];
    for (let i = 0; i < n; i++) y[i] = xc[i] * gp[i] * 10 ** (-5 * wm(i) / 20);
    const tm = hinrueck(y, lp4(120)), o = F32(n);
    for (let i = 0; i < n; i++) o[i] = (y[i] + tm[i] * gb * w(i) + sp[i] + (i >= iu && i < ie ? rz[c][i - iu] : 0)) * k.k_spitze;
    return o;
  };
  m(0.5); await PZ();
  const o0 = kanal(0);
  m(0.75); await PZ();
  return [o0, kanal(1)];
}
function schicht(mu, k) {
  const per = 4 * 60 / 72 * 5, ab = 7, L = X - ab + 1, a = Math.floor((per - L) * SR), n = Math.floor(per * SR) - a, out = [F64(Math.round(X * SR)), F64(Math.round(X * SR))], s0 = Math.round((ab - 1) * SR);
  return out.map((o, c) => {
    const st = F64(n); for (let i = 0; i < n; i++) st[i] = mu[c][a + i] / k.k_mu;
    const au = zeitvar(st, (q) => lp2(900 * (6000 / 900) ** ((q / n) ** 2)), 2048);
    for (let i = 0; i < n && s0 + i < o.length; i++) o[s0 + i] = au[i] * clip((i / SR - 1) / (X - ab), 0, 1) ** 1.7 * k.g_schicht;
    return o;
  });
}
function bettEnd(b140, sch, n, i0) {
  const ne = 3 * SR, bett = [F32(n), F32(n)];
  for (let c = 0; c < 2; c++) { bett[c].set(b140[c], i0); for (let i = 0; i < sch[c].length; i++) bett[c][i] += sch[c][i]; }
  const anf = F64(ne); for (let i = 0; i < ne; i++) anf[i] = (b140[0][i] + b140[1][i]) / 2;
  const ir = raumIr(57, 3.5, 3.2, 3.0, 1.8, 4, 20), sw = faltung2(anf, ir, ne).map(umk), e = lin(ne, 0, 1);
  for (const c of sw) for (let i = 0; i < ne; i++) c[i] *= e[i] ** 2;
  const gs = rms(...b140.map((c) => c.subarray(0, ne))) / (rms(...sw) + 1e-12) * 0.8, ein = Math.floor(0.25 * SR);
  for (let c = 0; c < 2; c++) { for (let i = 0; i < ne; i++) bett[c][i0 - ne + i] += gs * sw[c][i]; for (let i = 0; i < ein; i++) bett[c][i0 + i] *= 0.6 + 0.4 * i / (ein - 1); }
  return bett;
}
function duckHuelle(st, k, n) {
  let hu = F64(n); const fr = F64(n);
  for (const [a, b, ru] of k.saetze) {
    const a_ = Math.floor(a * SR / 1000), b_ = Math.floor(b * SR / 1000); hu.fill(1, a_, b_);
    if (ru > 0) { const R = Math.min(Math.floor(ru * SR), n - b_), cr = lin(R, 0, PI / 2); for (let i = 0; i < R; i++) fr[b_ + i] = Math.max(fr[b_ + i], Math.cos(cr[i]) ** 2); }
  }
  hu = gleitmittel(hu, SR);
  const sp = F64(n); for (let i = 0; i < n; i++) { const v = (st[0][i] + st[1][i]) / 2 / k.k_stimme; sp[i] = v * v; }
  const rm = gleitmittel(sp, 0.05 * SR);
  for (let i = 0; i < n; i++) rm[i] = clip((20 * Math.log10(Math.sqrt(Math.max(0, rm[i])) + 1e-9) + 50) / 25, 0, 1);
  const dyn = gleitmittel(rm, 0.4 * SR);
  for (let i = 0; i < n; i++) hu[i] = Math.max(hu[i], fr[i]) * (0.6 + 0.4 * dyn[i]);
  return hu;
}
function glueGain(bd, at, st, k, n) {
  const ges = F64(n), na = at[0].length;
  for (let i = 0; i < n; i++) { const v = (bd[0][i] + (i < na ? at[0][i] + at[1][i] : 0) + (st[0][i] + st[1][i]) / k.k_stimme + bd[1][i]) / 2; ges[i] = v * v; }
  const lev = gleitmittel(ges, 0.03 * SR), sch2 = k.l_ref + 15 - 20 + 5;
  for (let i = 0; i < n; i++) lev[i] = Math.max(0, 10 * Math.log10(Math.max(0, lev[i]) + 1e-12) - sch2) * (1 - 1 / 1.6);
  const ag = Math.exp(-1 / (0.02 * SR)), rg = Math.exp(-1 / (0.25 * SR)), ga = filt(lev, [[1 - rg, 0, 0, -rg, 0]]);
  stufe(lev, [[1 - ag, 0, 0, -ag, 0]], [[0, 0]]);
  for (let i = 0; i < n; i++) ga[i] = 10 ** (-Math.max(ga[i], lev[i]) / 20);
  return ga;
}
function lufsMix(ins, st, s, i0, n) {
  const m = n - i0, a = F64(m), b = F64(m);
  for (let i = 0; i < m; i++) { a[i] = ins[0][i0 + i] * s + st[0][i0 + i]; b[i] = ins[1][i0 + i] * s + st[1][i0 + i]; }
  return lufs(a, b);
}
async function sprache(b140, sch, at, st, k, m = () => {}) {
  const i0 = Math.round(X * SR), n = i0 + N140, bett = bettEnd(b140, sch, n, i0);
  m(0.1); await PZ();
  const hu = duckHuelle(st, k, n), gb = 10 ** (-4.5 / 20) - 1;
  m(0.25); await PZ();
  for (let c = 0; c < 2; c++) {
    if (c) { m(0.4); await PZ(); }
    const x = bett[c], bd = hinrueck(x, band(1000, 4000));
    for (let i = 0; i < n; i++) x[i] = (x[i] + bd[i] * gb * hu[i]) * 10 ** (-3 * hu[i] / 20);
  }
  m(0.55); await PZ();
  const G = glueGain(bett, at, st, k, n), na = at[0].length;
  m(0.7); await PZ();
  for (let c = 0; c < 2; c++) { const x = bett[c]; for (let i = 0; i < n; i++) x[i] = (x[i] + (i < na ? at[c][i] : 0)) * G[i]; }
  let s = k.k_final;
  for (let it = 0; it < 2; it++) { s *= 10 ** ((-15 - lufsMix(bett, st, s, i0, n)) / 20); m(0.8 + 0.07 * it); await PZ(); }
  for (let c = 0; c < 2; c++) { const x = bett[c]; for (let i = 0; i < n; i++) x[i] = x[i] * s + st[c][i]; }
  const g = begrenzer(bett[0], bett[1]), d = 10 ** (-1 / 20);
  for (let c = 0; c < 2; c++) { const x = bett[c]; for (let i = 0; i < n; i++) x[i] = clip(x[i] * g[i], -d, d); }
  return { voll: bett, s, gmin: g.reduce((a, b) => Math.min(a, b), 1) };
}

/** Alle Spuren aus den Daten (alte Achse) und das Raumbett; `bett` = [L, R] aus dem USS2-Synth. Fortschritt: mB (Beat), mE (Effekte), je 0..1. */
export async function quellSpuren(d, bett, mB = () => {}, mE = () => {}) {
  const S = { bett }, bus = () => [F32(N140), F32(N140)], ne = d.ev.length, nk = d.kam.length, nf = d.fx.length;
  const auf = (B, Y, t, g = 1) => { const i = Math.round(t * SR); for (let c = 0; c < 2; c++) addTo(B[c], Y[c].subarray(0, N140 - i), g, i); };
  const raum = async (B, s, L, a, b, c, f, v, an, mm) => {
    const ir = raumIr(s, L, a, b, c, f, v), m = F64(N140); for (let i = 0; i < N140; i++) m[i] = (B[0][i] + B[1][i]) / 2;
    const w2 = await faltung2A(m, ir, N140, mm);
    for (let k = 0; k < 2; k++) { const w = w2[k], x = B[k]; for (let i = 0; i < N140; i++) x[i] = (1 - an) * x[i] + an * w[i]; }
    return B;
  };
  const b = Float32Array.from(await beatSynth(d.beat, N140, mB)); S.beat = [b, b]; mB(1); await PZ();
  // Effekte: Anteile nach gemessener Rechenzeit (Ereignisse 0,30, Raum 0,06, Kamera 0,16, Raum 0,06, c-Effekte 0,17, Finale 0,17, Raumbett 0,08)
  S.ev = bus(); for (const [k, e] of d.ev.entries()) { auf(S.ev, ereignis(e, 1000 + k), e.start, e.g); if (k % 6 === 0) { mE(0.30 * k / ne); await PZ(); } }
  mE(0.30); await PZ(); await raum(S.ev, 31, 1.0, 0.8, 0.9, 0.6, 3, 10, 0.18, (q) => mE(0.30 + 0.06 * q)); mE(0.36); await PZ();
  S.kam = bus(); for (const [k, c] of d.kam.entries()) { auf(S.kam, kamera(c, 2000 + k), c.start, c.g); if (k % 3 === 0) { mE(0.36 + 0.16 * k / nk); await PZ(); } }
  mE(0.52); await PZ(); await raum(S.kam, 32, 1.2, 0.9, 0.8, 0.5, 4, 12, 0.2, (q) => mE(0.52 + 0.06 * q)); mE(0.58); await PZ();
  S.fx = bus(); for (const [k, f] of d.fx.entries()) { auf(S.fx, fxSynth(f.mo, 100 + 3 * k, d.konst.kal_fx), f.start); if (k % 4 === 0) { mE(0.58 + 0.17 * k / nf); await PZ(); } }
  mE(0.75); await PZ();
  const fi = await finale(N140, (x) => mE(0.75 + 0.17 * x)), gf = d.konst.g_fin; S.fin = [];
  for (const c of fi) { const o = F32(c.length); for (let i = 0; i < c.length; i++) o[i] = c[i] * gf; S.fin.push(o); mE(0.918 + 0.002 * S.fin.length); await PZ(); }
  const k = d.konst; S.atmos = await atmos(d.atmos, [k.g_atm0, k.g_atm1, k.g_atm2, k.g_atm3], (x) => mE(0.92 + 0.08 * x)); mE(1); await PZ();
  return S;
}
/** Mischung nach den final11-Pegeln mit der Stimme st = [L, R] (Endachse), abschnittsweise; Fortschritt m 0..1. */
export async function quellMischen(d, S, st, m = () => {}) {
  const k = { ...d.konst, saetze: d.saetze }, kanal = mischen1(S, k, d.hart, d.weich);
  m(0.05); await PZ();
  const m0 = kanal(0); m(0.12); await PZ();
  let m1 = [m0, kanal(1)]; S.fx = S.kam = S.ev = S.fin = null; m(0.2); await PZ();
  const yb = await mischBeat(m1, S.beat[0], k, (x) => m(0.2 + 0.25 * x)); m1 = null; S.beat = null; m(0.45); await PZ();
  const sch = schicht(S.bett, k); S.bett = null;
  const r = await sprache(yb, sch, S.atmos, st, k, (x) => m(0.47 + 0.53 * x));
  m(1);
  return r;
}
export const QT = { ereignis, kamera, fxSynth, beatSynth, schablone, finale, atmos, raumIr, faltung, lufs, begrenzer, mischen1, mischBeat, schicht, sprache, dekodieren, pchip, klang, zufall };

// -- InfernoHarvest TD (29.11.2026): dieselben Bausteine des Zenith-Synths für Spielklänge und Spielmusik freigeben (unverändert, nur Export) --
export const DSP = { SR, bq, lp4, hp4, lp2, hp2, band, filt, hinrueck, zeitvar, einpol, raumIr, faltung, faltung2, faltung2A, begrenzer, pan, ping, klang, schablone,
  stab, huelle, mul, addTo, rms, absmax, lin, hz, zufall, Zf, sinPot, cumsin, rband, saett, norm, hall, lufs, PZ };
