/* Zenith Web3D -- Raumrechnung. Browser-Seite von `zenith.engine.raum` (Python-Referenz): dieselben Namen, dieselben Ausdrücke, dieselbe
   Reihenfolge. Geprüft in tests/test_engine_web_raum.py (bitgleich; mit 1e-13, wo sin/cos/tan/acos/asin/atan2/pow vorkommt).
   Matrizen zeilenweise, 16 Zahlen; Felder flach. Eigener Code, keine Fremdbibliothek. */

export class RaumFehler extends Error {
  constructor(text) { super(text); this.name = 'RaumFehler'; }
}

export const EULER_ORDNUNGEN = ['XYZ', 'YZX', 'ZXY', 'XZY', 'YXZ', 'ZYX'];
const PI = Math.PI;
const KIPP_GRENZE = 0.9999999;
const SLERP_GRENZE = 0.999999;
const fehler = (text) => { throw new RaumFehler(text); };

function zahlen(werte, n, was) {
  if (!werte || werte.length !== n) fehler(`${was}: ${n} endliche Zahlen erwartet`);
  const aus = new Array(n);
  for (let i = 0; i < n; i += 1) {
    aus[i] = Number(werte[i]);
    if (!Number.isFinite(aus[i])) fehler(`${was}: ${n} endliche Zahlen erwartet`);
  }
  return aus;
}

// -- Zahlen ---------------------------------------------------------------------------------------------------------
export const grad_zu_bogen = (g) => g * (PI / 180.0);
export const bogen_zu_grad = (b) => b * (180.0 / PI);
export const klemmen = (x, a, b) => (x < a ? a : (x > b ? b : x));
export const mischen = (a, b, u) => a + (b - a) * u;
export function glatte_stufe(a, b, x) {
  if (a === b) return x < a ? 0.0 : 1.0;
  const t = klemmen((x - a) / (b - a), 0.0, 1.0);
  return (t * t) * (3.0 - 2.0 * t);
}
export const rest = (a, n) => a - n * Math.floor(a / n);

// -- Vektoren -------------------------------------------------------------------------------------------------------
export const v_plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const v_minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const v_mal = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const v_skal = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const v_punkt = (a, b) => (a[0] * b[0] + a[1] * b[1]) + a[2] * b[2];
export const v_kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const v_laenge = (a) => Math.sqrt((a[0] * a[0] + a[1] * a[1]) + a[2] * a[2]);
export function v_normiert(a) {
  const n = v_laenge(a);
  if (!(n > 1e-300)) return [0.0, 0.0, 0.0];
  return [a[0] / n, a[1] / n, a[2] / n];
}
export const v_abstand = (a, b) => v_laenge(v_minus(a, b));
export const v_mischen = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
export const v_min = (a, b) => [0, 1, 2].map((i) => (b[i] < a[i] ? b[i] : a[i]));
export const v_max = (a, b) => [0, 1, 2].map((i) => (b[i] > a[i] ? b[i] : a[i]));
export function v_spiegeln(v, n) {
  const s = 2.0 * v_punkt(v, n);
  return [v[0] - s * n[0], v[1] - s * n[1], v[2] - s * n[2]];
}
export function v_projektion(a, b) {
  const q = v_punkt(b, b);
  if (!(q > 1e-300)) return [0.0, 0.0, 0.0];
  return v_skal(b, v_punkt(a, b) / q);
}
export function v_winkel(a, b) {
  const n = Math.sqrt(v_punkt(a, a) * v_punkt(b, b));
  if (!(n > 1e-300)) fehler('winkel: Nullvektor');
  return Math.acos(klemmen(v_punkt(a, b) / n, -1.0, 1.0));
}

// -- Quaternionen (x, y, z, w) -----------------------------------------------------------------------------------------
export function q_normiert(q) {
  const n = Math.sqrt(((q[0] * q[0] + q[1] * q[1]) + q[2] * q[2]) + q[3] * q[3]);
  if (!(n > 1e-12)) fehler('Quaternion der Länge 0');
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}
export function q_aus_achse(achse, winkel) {
  const a = v_normiert(zahlen(achse, 3, 'achse'));
  if (v_laenge(a) === 0.0) fehler('achse: Nullvektor');
  const h = winkel * 0.5;
  const s = Math.sin(h);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)];
}
export const q_mal = (a, b) => [
  ((a[3] * b[0] + a[0] * b[3]) + a[1] * b[2]) - a[2] * b[1],
  ((a[3] * b[1] - a[0] * b[2]) + a[1] * b[3]) + a[2] * b[0],
  ((a[3] * b[2] + a[0] * b[1]) - a[1] * b[0]) + a[2] * b[3],
  ((a[3] * b[3] - a[0] * b[0]) - a[1] * b[1]) - a[2] * b[2]];
export const q_konjugiert = (q) => [-q[0], -q[1], -q[2], q[3]];
export function q_anwenden(q, v) {
  const t = v_skal(v_kreuz(q, v), 2.0);
  const k = v_kreuz(q, t);
  return [(v[0] + q[3] * t[0]) + k[0], (v[1] + q[3] * t[1]) + k[1], (v[2] + q[3] * t[2]) + k[2]];
}
export function q_zwischen(von, nach) {
  const r = v_punkt(von, nach) + 1.0;
  if (r < 1e-12) {
    if (Math.abs(von[0]) > Math.abs(von[2])) return q_normiert([-von[1], von[0], 0.0, 0.0]);
    return q_normiert([0.0, -von[2], von[1], 0.0]);
  }
  const k = v_kreuz(von, nach);
  return q_normiert([k[0], k[1], k[2], r]);
}
export function q_slerp(a, b0, u) {
  let b = b0;
  let dot = ((a[0] * b[0] + a[1] * b[1]) + a[2] * b[2]) + a[3] * b[3];
  if (dot < 0.0) {
    b = [-b[0], -b[1], -b[2], -b[3]];
    dot = -dot;
  }
  if (dot > SLERP_GRENZE) {
    const v = 1.0 - u;
    return q_normiert([0, 1, 2, 3].map((i) => a[i] * v + b[i] * u));
  }
  const theta = Math.acos(dot);
  const s = Math.sin(theta);
  const wa = Math.sin((1.0 - u) * theta) / s;
  const wb = Math.sin(u * theta) / s;
  return q_normiert([0, 1, 2, 3].map((i) => a[i] * wa + b[i] * wb));
}
export function q_aus_matrix(m) {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const spur = (a + e) + i;
  if (spur > 0.0) {
    const s = Math.sqrt(spur + 1.0) * 2.0;
    return q_normiert([(h - f) / s, (c - g) / s, (d - b) / s, 0.25 * s]);
  }
  if (a > e && a > i) {
    const s = Math.sqrt(((1.0 + a) - e) - i) * 2.0;
    return q_normiert([0.25 * s, (b + d) / s, (c + g) / s, (h - f) / s]);
  }
  if (e > i) {
    const s = Math.sqrt(((1.0 + e) - a) - i) * 2.0;
    return q_normiert([(b + d) / s, 0.25 * s, (f + h) / s, (c - g) / s]);
  }
  const s = Math.sqrt(((1.0 + i) - a) - e) * 2.0;
  return q_normiert([(c + g) / s, (f + h) / s, 0.25 * s, (d - b) / s]);
}
function ordnungTeile(ordnung) {
  if (!EULER_ORDNUNGEN.includes(ordnung)) fehler(`Euler-Ordnung: eine von ${EULER_ORDNUNGEN.join(', ')}`);
  const [i, j, k] = [...ordnung].map((b) => 'XYZ'.indexOf(b));
  return [i, j, k, (j - i + 3) % 3 === 1 ? 1.0 : -1.0];
}
export function q_aus_euler(winkel, ordnung = 'XYZ') {
  const w = zahlen(winkel, 3, 'euler');
  ordnungTeile(ordnung);
  let q = [0.0, 0.0, 0.0, 1.0];
  for (const buchstabe of ordnung) {
    const i = 'XYZ'.indexOf(buchstabe);
    const achse = [0.0, 0.0, 0.0];
    achse[i] = 1.0;
    q = q_mal(q, q_aus_achse(achse, w[i]));
  }
  return q;
}
export function euler_aus_matrix(m, ordnung = 'XYZ') {
  const [i, j, k, e] = ordnungTeile(ordnung);
  const r = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]];
  const s = klemmen(e * r[i][k], -1.0, 1.0);
  const aus = [0.0, 0.0, 0.0];
  aus[j] = Math.asin(s);
  if (Math.abs(s) < KIPP_GRENZE) {
    aus[i] = Math.atan2(-e * r[j][k], r[k][k]);
    aus[k] = Math.atan2(-e * r[i][j], r[i][i]);
  } else {
    aus[i] = Math.atan2(e * r[k][j], r[j][j]);
  }
  return aus;
}

// -- Matrizen (zeilenweise) ---------------------------------------------------------------------------------------------
export const m_einheit = () => [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];
export function m_mal(a, b) {
  const o = new Array(16);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      let s = a[r * 4] * b[c];
      s = s + a[r * 4 + 1] * b[4 + c];
      s = s + a[r * 4 + 2] * b[8 + c];
      s = s + a[r * 4 + 3] * b[12 + c];
      o[r * 4 + c] = s;
    }
  }
  return o;
}
export function m_verschiebung(t) {
  const [x, y, z] = zahlen(t, 3, 'verschiebung');
  return [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, y, 0.0, 0.0, 1.0, z, 0.0, 0.0, 0.0, 1.0];
}
export function m_skalierung(s) {
  const [x, y, z] = zahlen(s, 3, 'skalierung');
  return [x, 0.0, 0.0, 0.0, 0.0, y, 0.0, 0.0, 0.0, 0.0, z, 0.0, 0.0, 0.0, 0.0, 1.0];
}
export function m_drehung(q) {
  const [x, y, z, w] = zahlen(q, 4, 'drehung');
  if (Math.abs(Math.sqrt(x * x + y * y + z * z + w * w) - 1.0) > 1e-6) fehler('drehung: Einheitsquaternion erwartet');
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0,
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0,
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0,
    0.0, 0.0, 0.0, 1.0];
}
export function m_trs(translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1]) {
  return m_mal(m_verschiebung(translation), m_mal(m_drehung(rotation), m_skalierung(scale)));
}
export function m_transponiert(m) {
  const aus = new Array(16);
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) aus[r * 4 + c] = m[c * 4 + r];
  return aus;
}
export const m_determinante3 = (m) => (m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8])) + m[2] * (m[4] * m[9] - m[5] * m[8]);
export function m_normal3(m) {
  const d = m_determinante3(m);
  if (!(Math.abs(d) > 1e-300)) fehler('normalenmatrix: Matrix ist singulär');
  return [(m[5] * m[10] - m[6] * m[9]) / d, (m[6] * m[8] - m[4] * m[10]) / d, (m[4] * m[9] - m[5] * m[8]) / d,
    (m[2] * m[9] - m[1] * m[10]) / d, (m[0] * m[10] - m[2] * m[8]) / d, (m[1] * m[8] - m[0] * m[9]) / d,
    (m[1] * m[6] - m[2] * m[5]) / d, (m[2] * m[4] - m[0] * m[6]) / d, (m[0] * m[5] - m[1] * m[4]) / d];
}
export function m_invers(m) {
  const a = zahlen(m, 16, 'matrix');
  const z = [];
  for (let r = 0; r < 4; r += 1) z.push([a[r * 4], a[r * 4 + 1], a[r * 4 + 2], a[r * 4 + 3], r === 0 ? 1.0 : 0.0, r === 1 ? 1.0 : 0.0, r === 2 ? 1.0 : 0.0, r === 3 ? 1.0 : 0.0]);
  for (let s = 0; s < 4; s += 1) {
    let piv = s;
    for (let r = s + 1; r < 4; r += 1) if (Math.abs(z[r][s]) > Math.abs(z[piv][s])) piv = r;
    if (!(Math.abs(z[piv][s]) > 1e-300)) fehler('invers: Matrix ist singulär');
    [z[s], z[piv]] = [z[piv], z[s]];
    const d = z[s][s];
    z[s] = z[s].map((v) => v / d);
    for (let r = 0; r < 4; r += 1) {
      if (r !== s && z[r][s] !== 0.0) {
        const f = z[r][s];
        z[r] = z[r].map((v, i) => v - f * z[s][i]);
      }
    }
  }
  const aus = [];
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) aus.push(z[r][4 + c]);
  if (aus.some((v) => !Number.isFinite(v))) fehler('invers: Ergebnis nicht endlich');
  return aus;
}
export const m_punkt = (m, p) => [((m[0] * p[0] + m[1] * p[1]) + m[2] * p[2]) + m[3], ((m[4] * p[0] + m[5] * p[1]) + m[6] * p[2]) + m[7],
  ((m[8] * p[0] + m[9] * p[1]) + m[10] * p[2]) + m[11]];
export const m_richtung = (m, v) => [(m[0] * v[0] + m[1] * v[1]) + m[2] * v[2], (m[4] * v[0] + m[5] * v[1]) + m[6] * v[2], (m[8] * v[0] + m[9] * v[1]) + m[10] * v[2]];
export const m3_mal = (m, v) => [(m[0] * v[0] + m[1] * v[1]) + m[2] * v[2], (m[3] * v[0] + m[4] * v[1]) + m[5] * v[2], (m[6] * v[0] + m[7] * v[1]) + m[8] * v[2]];
export function m_projizieren(m, p) {
  const w = ((m[12] * p[0] + m[13] * p[1]) + m[14] * p[2]) + m[15];
  if (w === 0.0) fehler('projizieren: w ist 0');
  const q = m_punkt(m, p);
  return [q[0] / w, q[1] / w, q[2] / w];
}
export function m_zerlegen(m) {
  let sx = Math.sqrt((m[0] * m[0] + m[4] * m[4]) + m[8] * m[8]);
  const sy = Math.sqrt((m[1] * m[1] + m[5] * m[5]) + m[9] * m[9]);
  const sz = Math.sqrt((m[2] * m[2] + m[6] * m[6]) + m[10] * m[10]);
  if (!(sx > 1e-300 && sy > 1e-300 && sz > 1e-300)) fehler('zerlegen: Skalierung 0');
  if (m_determinante3(m) < 0.0) sx = -sx;
  const r = [m[0] / sx, m[1] / sy, m[2] / sz, 0.0, m[4] / sx, m[5] / sy, m[6] / sz, 0.0, m[8] / sx, m[9] / sy, m[10] / sz, 0.0, 0.0, 0.0, 0.0, 1.0];
  return { translation: [m[3], m[7], m[11]], rotation: q_aus_matrix(r), scale: [sx, sy, sz] };
}

// -- Kamera -----------------------------------------------------------------------------------------------------------
export function perspektive(fov_y_grad, aspekt, nah, fern) {
  const [fov, a, n, f_] = zahlen([fov_y_grad, aspekt, nah, fern], 4, 'perspektive');
  if (!(fov >= 1.0 && fov <= 175.0) || !(a > 0) || n < 0.000001 || f_ <= n || f_ > 1e9) fehler('perspektive: fov 1..175 Grad, aspekt > 0, 1e-6 <= nah < fern <= 1e9');
  const h = (fov * (PI / 180.0)) * 0.5;
  const f = 1.0 / Math.tan(h);
  const m = new Array(16).fill(0.0);
  m[0] = f / a;
  m[5] = f;
  m[10] = -((f_ + n) / (f_ - n));
  m[11] = ((-2.0 * f_) * n) / (f_ - n);
  m[14] = -1.0;
  return m;
}
export function ortho(links, rechts, unten, oben, nah, fern) {
  const [l, r, u, o, n, f] = zahlen([links, rechts, unten, oben, nah, fern], 6, 'ortho');
  if (!(r > l && o > u && f > n)) fehler('ortho: links < rechts, unten < oben, nah < fern');
  const m = new Array(16).fill(0.0);
  m[0] = 2.0 / (r - l);
  m[3] = -(r + l) / (r - l);
  m[5] = 2.0 / (o - u);
  m[7] = -(o + u) / (o - u);
  m[10] = -(2.0 / (f - n));
  m[11] = -(f + n) / (f - n);
  m[15] = 1.0;
  if (m.some((v) => !Number.isFinite(v))) fehler('ortho: Werte außerhalb des Zahlenbereichs');
  return m;
}
function streng(v) {
  const n = v_laenge(v);
  if (!(n >= 1e-12)) fehler('blick_auf: Blickrichtung oder Hochachse entartet');
  return [v[0] / n, v[1] / n, v[2] / n];
}
export function blick_auf(auge, ziel, oben) {
  const e = zahlen(auge, 3, 'auge'), z = zahlen(ziel, 3, 'ziel'), o = zahlen(oben, 3, 'oben');
  const vorn = streng(v_minus(z, e));
  const rechts = streng(v_kreuz(vorn, o));
  const hoch = v_kreuz(rechts, vorn);
  const m = [rechts[0], rechts[1], rechts[2], -v_punkt(rechts, e), hoch[0], hoch[1], hoch[2], -v_punkt(hoch, e), -vorn[0], -vorn[1], -vorn[2], v_punkt(vorn, e), 0.0, 0.0, 0.0, 1.0];
  if (m.some((v) => !Number.isFinite(v))) fehler('blick_auf: Werte außerhalb des Zahlenbereichs');
  return m;
}
export function kamera_welt(auge, ziel, oben) {
  const e = zahlen(auge, 3, 'auge'), z = zahlen(ziel, 3, 'ziel'), o = zahlen(oben, 3, 'oben');
  const hinten = v_normiert(v_minus(e, z));
  const rechts = v_normiert(v_kreuz(o, hinten));
  if (v_laenge(hinten) === 0.0 || v_laenge(rechts) === 0.0 || !(v_laenge(v_kreuz(o, hinten)) >= 1e-12)) fehler('blick_auf: Blickrichtung oder Hochachse entartet');
  const hoch = v_kreuz(hinten, rechts);
  return [rechts[0], hoch[0], hinten[0], e[0], rechts[1], hoch[1], hinten[1], e[1], rechts[2], hoch[2], hinten[2], e[2], 0.0, 0.0, 0.0, 1.0];
}
export function strahl_durch_pixel(blick_projektion, px, py, breite, hoehe) {
  if (!(breite > 0 && hoehe > 0)) fehler('pixel: breite und hoehe größer 0');
  const x = (px / breite) * 2.0 - 1.0;
  const y = 1.0 - (py / hoehe) * 2.0;
  const inv = m_invers(blick_projektion);
  const nah = m_projizieren(inv, [x, y, -1.0]);
  const fern = m_projizieren(inv, [x, y, 1.0]);
  return { ursprung: nah, richtung: v_normiert(v_minus(fern, nah)) };
}

// -- Box und Kugel ------------------------------------------------------------------------------------------------------
export function box_aus_feld(feld) {
  const n = feld.length;
  if (n % 3) fehler('feld: Vielfaches von 3 erwartet');
  if (n === 0) return null;
  const lo = [feld[0], feld[1], feld[2]], hi = [feld[0], feld[1], feld[2]];
  for (let i = 3; i < n; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const x = feld[i + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  }
  return { min: lo, max: hi };
}
export function box_vereinigen(a, b) {
  if (a === null || b === null) return b === null ? a : b;
  return { min: v_min(a.min, b.min), max: v_max(a.max, b.max) };
}
export const box_mitte = (b) => v_skal(v_plus(b.min, b.max), 0.5);
export const box_groesse = (b) => v_minus(b.max, b.min);
export const box_enthaelt = (b, p) => [0, 1, 2].every((k) => b.min[k] <= p[k] && p[k] <= b.max[k]);
export const box_schneidet = (a, b) => [0, 1, 2].every((k) => a.min[k] <= b.max[k] && a.max[k] >= b.min[k]);
export function box_kugel(b, k) {
  let s = 0.0;
  for (let i = 0; i < 3; i += 1) {
    const d = k.mitte[i] - klemmen(k.mitte[i], b.min[i], b.max[i]);
    s = s + d * d;
  }
  return s <= k.radius * k.radius;
}
export function box_transformieren(b, m) {
  const lo = [m[3], m[7], m[11]], hi = [m[3], m[7], m[11]];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const x = m[r * 4 + c] * b.min[c];
      const y = m[r * 4 + c] * b.max[c];
      if (x < y) {
        lo[r] = lo[r] + x;
        hi[r] = hi[r] + y;
      } else {
        lo[r] = lo[r] + y;
        hi[r] = hi[r] + x;
      }
    }
  }
  return { min: lo, max: hi };
}
export function kugel_aus_feld(feld) {
  const b = box_aus_feld(feld);
  if (b === null) return null;
  const m = box_mitte(b);
  let groesst = 0.0;
  for (let i = 0; i < feld.length; i += 3) {
    const d = v_minus([feld[i], feld[i + 1], feld[i + 2]], m);
    const q = v_punkt(d, d);
    if (q > groesst) groesst = q;
  }
  return { mitte: m, radius: Math.sqrt(groesst) };
}
export function kugel_transformieren(k, m) {
  let q = 0.0;
  for (let c = 0; c < 3; c += 1) {
    const s = (m[c] * m[c] + m[4 + c] * m[4 + c]) + m[8 + c] * m[8 + c];
    if (s > q) q = s;
  }
  return { mitte: m_punkt(m, k.mitte), radius: k.radius * Math.sqrt(q) };
}
export function kugel_enthaelt(k, p) {
  const d = v_minus(p, k.mitte);
  return v_punkt(d, d) <= k.radius * k.radius;
}

// -- Ebene und Sichtkegel -------------------------------------------------------------------------------------------------
export function ebene_aus_punkten(a, b, c) {
  const n = v_normiert(v_kreuz(v_minus(b, a), v_minus(c, a)));
  if (v_laenge(n) === 0.0) fehler('ebene: Punkte liegen auf einer Geraden');
  return { normale: n, d: -v_punkt(n, a) };
}
export const ebene_abstand = (e, p) => v_punkt(e.normale, p) + e.d;
export function kegel_aus_matrix(m) {
  const aus = [];
  for (let zeile = 0; zeile < 3; zeile += 1) {
    for (const vz of [1.0, -1.0]) {
      const n = [m[12] + vz * m[zeile * 4], m[13] + vz * m[zeile * 4 + 1], m[14] + vz * m[zeile * 4 + 2]];
      const d = m[15] + vz * m[zeile * 4 + 3];
      const l = v_laenge(n);
      if (!(l > 1e-300)) fehler('sichtkegel: entartete Matrix');
      aus.push({ normale: [n[0] / l, n[1] / l, n[2] / l], d: d / l });
    }
  }
  return aus;
}
export const kegel_punkt = (kegel, p) => kegel.every((e) => ebene_abstand(e, p) >= 0.0);
export const kegel_kugel = (kegel, k) => kegel.every((e) => ebene_abstand(e, k.mitte) >= -k.radius);
export function kegel_box(kegel, b) {
  for (const e of kegel) {
    const n = e.normale;
    const ecke = [0, 1, 2].map((i) => (n[i] > 0.0 ? b.max[i] : b.min[i]));
    if (ebene_abstand(e, ecke) < 0.0) return false;
  }
  return true;
}

// -- Strahl ---------------------------------------------------------------------------------------------------------
export const strahl_punkt = (s, t) => v_plus(s.ursprung, v_skal(s.richtung, t));
export const strahl_transformieren = (s, m) => ({ ursprung: m_punkt(m, s.ursprung), richtung: m_richtung(m, s.richtung) });
export function strahl_box(s, b) {
  let lo = 0.0, hi = Infinity;
  for (let k = 0; k < 3; k += 1) {
    const o = s.ursprung[k], d = s.richtung[k];
    if (d === 0.0) {
      if (o < b.min[k] || o > b.max[k]) return null;
      continue;
    }
    let t0 = (b.min[k] - o) / d;
    let t1 = (b.max[k] - o) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > lo) lo = t0;
    if (t1 < hi) hi = t1;
    if (lo > hi) return null;
  }
  return lo;
}
export function strahl_kugel(s, k) {
  const o = v_minus(s.ursprung, k.mitte);
  const a = v_punkt(s.richtung, s.richtung);
  const b = v_punkt(o, s.richtung);
  const c = v_punkt(o, o) - k.radius * k.radius;
  if (!(a > 0.0)) return null;
  const q = b * b - a * c;
  if (q < 0.0) return null;
  const w = Math.sqrt(q);
  let t = (-b - w) / a;
  if (t >= 0.0) return t;
  t = (-b + w) / a;
  return t >= 0.0 ? t : null;
}
export function strahl_ebene(s, e) {
  const n = v_punkt(e.normale, s.richtung);
  if (n === 0.0) return null;
  const t = -ebene_abstand(e, s.ursprung) / n;
  return t >= 0.0 ? t : null;
}
export function strahl_dreieck(s, a, b, c, seite = 'beide') {
  if (seite !== 'vorn' && seite !== 'hinten' && seite !== 'beide') fehler('seite: vorn, hinten oder beide');
  const e1 = v_minus(b, a), e2 = v_minus(c, a);
  const p = v_kreuz(s.richtung, e2);
  const det = v_punkt(e1, p);
  if (det === 0.0 || (seite === 'vorn' && det < 0.0) || (seite === 'hinten' && det > 0.0)) return null;
  const o = v_minus(s.ursprung, a);
  const u = v_punkt(o, p) / det;
  if (u < 0.0 || u > 1.0) return null;
  const q = v_kreuz(o, e1);
  const v = v_punkt(s.richtung, q) / det;
  if (v < 0.0 || u + v > 1.0) return null;
  const t = v_punkt(e2, q) / det;
  return t >= 0.0 ? { t, u, v } : null;
}
export function strahl_strecke(s, a, b) {
  const d = s.richtung, e = v_minus(b, a);
  const r = v_minus(s.ursprung, a);
  const dd = v_punkt(d, d), ee = v_punkt(e, e), de = v_punkt(d, e);
  const dr = v_punkt(d, r), er = v_punkt(e, r);
  const nenner = dd * ee - de * de;
  let u;
  if (ee === 0.0) u = 0.0;
  else if (nenner > 1e-12 * (dd * ee)) u = klemmen((dd * er - de * dr) / nenner, 0.0, 1.0);
  else u = klemmen(er / ee, 0.0, 1.0);
  let t = dd > 0.0 ? (u * de - dr) / dd : 0.0;
  if (t < 0.0) {
    t = 0.0;
    u = ee > 0.0 ? klemmen(er / ee, 0.0, 1.0) : 0.0;
  }
  return { t, u, abstand: v_abstand(strahl_punkt(s, t), v_plus(a, v_skal(e, u))) };
}
export function strahl_naechster(s, p) {
  const dd = v_punkt(s.richtung, s.richtung);
  let t = dd > 0.0 ? v_punkt(v_minus(p, s.ursprung), s.richtung) / dd : 0.0;
  if (t < 0.0) t = 0.0;
  return { t, abstand: v_abstand(strahl_punkt(s, t), p) };
}

// -- Dreieck ---------------------------------------------------------------------------------------------------------
export const d_normale = (a, b, c) => v_normiert(v_kreuz(v_minus(b, a), v_minus(c, a)));
export const d_flaeche = (a, b, c) => 0.5 * v_laenge(v_kreuz(v_minus(b, a), v_minus(c, a)));
export function d_baryzentrisch(p, a, b, c) {
  const v0 = v_minus(b, a), v1 = v_minus(c, a), v2 = v_minus(p, a);
  const d00 = v_punkt(v0, v0), d01 = v_punkt(v0, v1), d11 = v_punkt(v1, v1), d20 = v_punkt(v2, v0), d21 = v_punkt(v2, v1);
  const n = d00 * d11 - d01 * d01;
  if (!(n > 0.0)) return null;
  const v = (d11 * d20 - d01 * d21) / n;
  const w = (d00 * d21 - d01 * d20) / n;
  return [(1.0 - v) - w, v, w];
}

// -- Farbe -----------------------------------------------------------------------------------------------------------
export const srgb_zu_linear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const linear_zu_srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1.0 / 2.4) - 0.055);
export function farbe_aus_hex(text) {
  let t = text[0] === '#' ? text.slice(1) : text;
  if (t.length === 3) t = t[0] + t[0] + t[1] + t[1] + t[2] + t[2];
  if (!/^[0-9a-fA-F]{6}$/.test(t)) fehler('farbe: #rrggbb oder #rgb erwartet');
  return [parseInt(t.slice(0, 2), 16) / 255.0, parseInt(t.slice(2, 4), 16) / 255.0, parseInt(t.slice(4, 6), 16) / 255.0];
}
export const farbe_zu_hex = (rgb) => '#' + [0, 1, 2].map((i) => Math.floor(klemmen(rgb[i], 0.0, 1.0) * 255.0 + 0.5).toString(16).padStart(2, '0')).join('');
export function hsl_zu_rgb(h0, s0, l0) {
  const h = rest(h0, 1.0), s = klemmen(s0, 0.0, 1.0), l = klemmen(l0, 0.0, 1.0);
  if (s === 0.0) return [l, l, l];
  const q = l <= 0.5 ? l * (1.0 + s) : (l + s) - l * s;
  const p = 2.0 * l - q;
  return [1.0 / 3.0, 0.0, -1.0 / 3.0].map((versatz) => {
    const t = rest(h + versatz, 1.0);
    if (t < 1.0 / 6.0) return p + ((q - p) * 6.0) * t;
    if (t < 0.5) return q;
    if (t < 2.0 / 3.0) return p + ((q - p) * 6.0) * (2.0 / 3.0 - t);
    return p;
  });
}
export function rgb_zu_hsl(rgb) {
  const [r, g, b] = rgb;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  const l = (hi + lo) / 2.0;
  const d = hi - lo;
  if (d === 0.0) return [0.0, 0.0, l];
  const s = l <= 0.5 ? d / (hi + lo) : d / ((2.0 - hi) - lo);
  let h;
  if (hi === r) h = (g - b) / d + (g < b ? 6.0 : 0.0);
  else if (hi === g) h = (b - r) / d + 2.0;
  else h = (r - g) / d + 4.0;
  return [h / 6.0, s, l];
}
