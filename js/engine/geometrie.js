/* Zenith Web3D -- Geometrien. Browser-Seite von `zenith.engine.geometrie` (Python-Referenz): gleiche Namen, gleiche Ausdrücke, gleiche Reihenfolge.
   Eine Geometrie ist {punkte, normalen, uv, dreiecke} aus flachen Feldern; Dreiecke gegen den Uhrzeigersinn von außen (Kamerakonvention 2). */
import * as R from './raum.js';

export class GeometrieFehler extends Error {
  constructor(text) { super(text); this.name = 'GeometrieFehler'; }
}

const MAX_ECKEN = 4000000;
const MAX_SEGMENTE = 4096;
const MAX_UMRISS = 20000;
const PI = Math.PI;
const fehler = (text) => { throw new GeometrieFehler(text); };

function zahl(x, was, lo = -Infinity, hi = Infinity, offenLo = false) {
  if (typeof x !== 'number' || !Number.isFinite(x) || x < lo || x > hi || (offenLo && x === lo)) fehler(`${was}: Zahl ${offenLo ? '>' : '>='} ${lo} und <= ${hi} erwartet`);
  return x;
}
function ganz(x, was, lo, hi = MAX_SEGMENTE) {
  if (!Number.isInteger(x) || x < lo || x > hi) fehler(`${was}: ganze Zahl ${lo}..${hi} erwartet`);
  return x;
}

export const leer = () => ({ punkte: [], normalen: [], uv: [], dreiecke: [] });

function ecke(g, p, n, uv) {
  const i = g.punkte.length / 3;
  if (i >= MAX_ECKEN) fehler(`höchstens ${MAX_ECKEN} Ecken`);
  g.punkte.push(p[0], p[1], p[2]);
  g.normalen.push(n[0], n[1], n[2]);
  g.uv.push(uv[0], uv[1]);
  return i;
}

function gitter(g, start, zeilen, spalten, obenSpitz = false, untenSpitz = false) {
  for (let i = 0; i < zeilen; i += 1) {
    for (let j = 0; j < spalten; j += 1) {
      const a = start + i * (spalten + 1) + j;
      const b = a + 1, c = a + spalten + 1;
      const d = c + 1;
      if (!(obenSpitz && i === 0)) g.dreiecke.push(a, c, b);
      if (!(untenSpitz && i === zeilen - 1)) g.dreiecke.push(c, d, b);
    }
  }
}

// -- Grundkörper ---------------------------------------------------------------------------------------------------------
export function ebene(breite = 1.0, hoehe = 1.0, sb = 1, sh = 1) {
  const b = zahl(breite, 'breite', 0.0, Infinity, true), h = zahl(hoehe, 'hoehe', 0.0, Infinity, true);
  ganz(sb, 'sb', 1); ganz(sh, 'sh', 1);
  const g = leer();
  for (let i = 0; i <= sh; i += 1) {
    const v = i / sh;
    for (let j = 0; j <= sb; j += 1) {
      const u = j / sb;
      ecke(g, [(u - 0.5) * b, (0.5 - v) * h, 0.0], [0.0, 0.0, 1.0], [u, v]);
    }
  }
  gitter(g, 0, sh, sb);
  return g;
}

export function kasten(breite = 1.0, hoehe = 1.0, tiefe = 1.0, sb = 1, sh = 1, st = 1) {
  const b = zahl(breite, 'breite', 0.0, Infinity, true), h = zahl(hoehe, 'hoehe', 0.0, Infinity, true), t = zahl(tiefe, 'tiefe', 0.0, Infinity, true);
  ganz(sb, 'sb', 1); ganz(sh, 'sh', 1); ganz(st, 'st', 1);
  const g = leer();
  const seiten = [[[1, 0, 0], [0, 0, -1], [0, 1, 0], t, h, b, st, sh], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], t, h, b, st, sh],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], b, t, h, sb, st], [[0, -1, 0], [1, 0, 0], [0, 0, 1], b, t, h, sb, st],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], b, h, t, sb, sh], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], b, h, t, sb, sh]];
  for (const [n, r, o, wr, wo, wn, nr, no] of seiten) {
    const start = g.punkte.length / 3;
    for (let i = 0; i <= no; i += 1) {
      const v = i / no;
      for (let j = 0; j <= nr; j += 1) {
        const u = j / nr;
        const x = (u - 0.5) * wr, y = (0.5 - v) * wo, z = 0.5 * wn;
        ecke(g, [0, 1, 2].map((k) => r[k] * x + o[k] * y + n[k] * z), [n[0], n[1], n[2]], [u, v]);
      }
    }
    gitter(g, start, no, nr);
  }
  return g;
}

function dreh(g, profil, normalen, vs, segmente, start, winkel, obenSpitz = false, untenSpitz = false) {
  const anfang = g.punkte.length / 3;
  for (let i = 0; i < profil.length; i += 1) {
    const p = profil[i], n = normalen[i];
    for (let j = 0; j <= segmente; j += 1) {
      const u = j / segmente;
      const phi = start + u * winkel;
      const s = Math.sin(phi), c = Math.cos(phi);
      ecke(g, [-p[0] * s, p[1], -p[0] * c], [-n[0] * s, n[1], -n[0] * c], [u, vs[i]]);
    }
  }
  gitter(g, anfang, profil.length - 1, segmente, obenSpitz, untenSpitz);
}

export function kugel(radius = 1.0, segmente = 32, ringe = 16, phi_start = 0.0, phi = 2.0 * PI, theta_start = 0.0, theta = PI) {
  const r = zahl(radius, 'radius', 0.0, Infinity, true);
  ganz(segmente, 'segmente', 3); ganz(ringe, 'ringe', 2);
  const ps = zahl(phi_start, 'phi_start'), pw = zahl(phi, 'phi', 0.0, 2.0 * PI, true);
  const ts = zahl(theta_start, 'theta_start', 0.0, PI), tw = zahl(theta, 'theta', 0.0, PI, true);
  if (ts + tw > PI + 1e-12) fehler('theta_start + theta <= pi');
  const profil = [], normalen = [], vs = [];
  for (let i = 0; i <= ringe; i += 1) {
    const v = i / ringe;
    const t = ts + v * tw;
    const s = Math.sin(t), c = Math.cos(t);
    profil.push([r * s, r * c]);
    normalen.push([s, c]);
    vs.push(v);
  }
  const g = leer();
  dreh(g, profil, normalen, vs, segmente, ps, pw, ts === 0.0, ts + tw >= PI);
  return g;
}

function deckel(g, radius, y, oben, segmente, start, winkel) {
  const mitte = ecke(g, [0.0, y, 0.0], [0.0, oben ? 1.0 : -1.0, 0.0], [0.5, 0.5]);
  for (let j = 0; j <= segmente; j += 1) {
    const u = j / segmente;
    const phi = start + u * winkel;
    const s = Math.sin(phi), c = Math.cos(phi);
    ecke(g, [-radius * s, y, -radius * c], [0.0, oben ? 1.0 : -1.0, 0.0], [0.5 - 0.5 * s, 0.5 + (oben ? -0.5 : 0.5) * c]);
  }
  for (let j = 0; j < segmente; j += 1) {
    const a = mitte + 1 + j, b = mitte + 2 + j;
    if (oben) g.dreiecke.push(mitte, a, b); else g.dreiecke.push(mitte, b, a);
  }
}

export function zylinder(radius_oben = 1.0, radius_unten = 1.0, hoehe = 1.0, segmente = 32, ringe = 1, offen = false, start = 0.0, winkel = 2.0 * PI) {
  const ro = zahl(radius_oben, 'radius_oben', 0.0), ru = zahl(radius_unten, 'radius_unten', 0.0);
  const h = zahl(hoehe, 'hoehe', 0.0, Infinity, true);
  if (ro === 0.0 && ru === 0.0) fehler('zylinder: ein Radius muss größer 0 sein');
  ganz(segmente, 'segmente', 3); ganz(ringe, 'ringe', 1);
  const st = zahl(start, 'start'), w = zahl(winkel, 'winkel', 0.0, 2.0 * PI, true);
  const neigung = (ru - ro) / h;
  const nl = Math.sqrt(1.0 + neigung * neigung);
  const profil = [], normalen = [], vs = [];
  for (let i = 0; i <= ringe; i += 1) {
    const v = i / ringe;
    profil.push([ro + (ru - ro) * v, h * 0.5 - v * h]);
    normalen.push([1.0 / nl, neigung / nl]);
    vs.push(v);
  }
  const g = leer();
  dreh(g, profil, normalen, vs, segmente, st, w, ro === 0.0, ru === 0.0);
  if (!offen) {
    if (ro > 0.0) deckel(g, ro, h * 0.5, true, segmente, st, w);
    if (ru > 0.0) deckel(g, ru, -h * 0.5, false, segmente, st, w);
  }
  return g;
}

export const kegel = (radius = 1.0, hoehe = 1.0, segmente = 32, ringe = 1, offen = false, start = 0.0, winkel = 2.0 * PI) => zylinder(0.0, radius, hoehe, segmente, ringe, offen, start, winkel);

export function kapsel(radius = 0.5, laenge = 1.0, bogen = 8, segmente = 32) {
  const r = zahl(radius, 'radius', 0.0, Infinity, true), l = zahl(laenge, 'laenge', 0.0);
  ganz(bogen, 'bogen', 1); ganz(segmente, 'segmente', 3);
  const profil = [], normalen = [];
  for (let i = 0; i <= bogen; i += 1) {
    const t = (i / bogen) * (PI * 0.5);
    const s = Math.sin(t), c = Math.cos(t);
    profil.push([r * s, l * 0.5 + r * c]);
    normalen.push([s, c]);
  }
  for (let i = 0; i <= bogen; i += 1) {
    const t = PI * 0.5 + (i / bogen) * (PI * 0.5);
    const s = Math.sin(t), c = Math.cos(t);
    profil.push([r * s, -l * 0.5 + r * c]);
    normalen.push([s, c]);
  }
  const gesamt = l + 2.0 * r;
  const vs = profil.map((p) => (l * 0.5 + r - p[1]) / gesamt);
  const g = leer();
  dreh(g, profil, normalen, vs, segmente, 0.0, 2.0 * PI, true, true);
  return g;
}

export const kreis = (radius = 1.0, segmente = 32, start = 0.0, winkel = 2.0 * PI) => ring(0.0, radius, segmente, 1, start, winkel);

export function ring(innen = 0.5, aussen = 1.0, segmente = 32, ringe = 1, start = 0.0, winkel = 2.0 * PI) {
  const ri = zahl(innen, 'innen', 0.0), ra = zahl(aussen, 'aussen', 0.0, Infinity, true);
  if (!(ri < ra)) fehler('ring: innen < aussen');
  ganz(segmente, 'segmente', 3); ganz(ringe, 'ringe', 1);
  const st = zahl(start, 'start'), w = zahl(winkel, 'winkel', 0.0, 2.0 * PI, true);
  const g = leer();
  for (let i = 0; i <= ringe; i += 1) {
    const rr = ra + (ri - ra) * (i / ringe);
    for (let j = 0; j <= segmente; j += 1) {
      const phi = st + (j / segmente) * w;
      const c = Math.cos(phi), s = Math.sin(phi);
      const x = rr * c, y = rr * s;
      ecke(g, [x, y, 0.0], [0.0, 0.0, 1.0], [0.5 + x / (2.0 * ra), 0.5 - y / (2.0 * ra)]);
    }
  }
  for (let i = 0; i < ringe; i += 1) {
    for (let j = 0; j < segmente; j += 1) {
      const a = i * (segmente + 1) + j;
      const b = a + 1, c = a + segmente + 1, d = a + segmente + 2;
      g.dreiecke.push(a, b, d);
      if (!(ri === 0.0 && i === ringe - 1)) g.dreiecke.push(a, d, c);
    }
  }
  return g;
}

export function torus(radius = 1.0, rohr_ = 0.4, segmente = 48, rohrsegmente = 16, winkel = 2.0 * PI) {
  const R_ = zahl(radius, 'radius', 0.0, Infinity, true), r = zahl(rohr_, 'rohr', 0.0, Infinity, true);
  ganz(segmente, 'segmente', 3); ganz(rohrsegmente, 'rohrsegmente', 3);
  const w = zahl(winkel, 'winkel', 0.0, 2.0 * PI, true);
  const g = leer();
  for (let i = 0; i <= rohrsegmente; i += 1) {
    const v = i / rohrsegmente;
    const b = v * 2.0 * PI;
    const cb = Math.cos(b), sb = Math.sin(b);
    for (let j = 0; j <= segmente; j += 1) {
      const u = j / segmente;
      const a = u * w;
      const ca = Math.cos(a), sa = Math.sin(a);
      ecke(g, [(R_ + r * cb) * ca, (R_ + r * cb) * sa, r * sb], [cb * ca, cb * sa, sb], [u, v]);
    }
  }
  for (let i = 0; i < rohrsegmente; i += 1) {
    for (let j = 0; j < segmente; j += 1) {
      const a = i * (segmente + 1) + j;
      const b = a + 1, c = a + segmente + 1, d = a + segmente + 2;
      g.dreiecke.push(a, b, d, a, d, c);
    }
  }
  return g;
}

// -- Kurven ------------------------------------------------------------------------------------------------------------
function punkteListe(liste, dim, was, mindestens = 2) {
  if (!Array.isArray(liste) || liste.length < mindestens || liste.length > MAX_UMRISS) fehler(`${was}: ${mindestens}..${MAX_UMRISS} Punkte erwartet`);
  return liste.map((p) => {
    if (!Array.isArray(p) || p.length !== dim) fehler(`${was}: Punkte mit ${dim} Zahlen erwartet`);
    return p.map((v) => zahl(v, was));
  });
}

export function k_linie(a, b, n = 1) {
  ganz(n, 'n', 1, MAX_UMRISS);
  const aus = [];
  for (let i = 0; i <= n; i += 1) aus.push(a.map((_, k) => a[k] + (b[k] - a[k]) * (i / n)));
  return aus;
}
export function k_bezier2(a, s, b, n = 16) {
  ganz(n, 'n', 1, MAX_UMRISS);
  const aus = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const u = 1.0 - t;
    aus.push(a.map((_, k) => (u * u) * a[k] + (2.0 * u * t) * s[k] + (t * t) * b[k]));
  }
  return aus;
}
export function k_bezier3(a, s1, s2, b, n = 16) {
  ganz(n, 'n', 1, MAX_UMRISS);
  const aus = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const u = 1.0 - t;
    aus.push(a.map((_, k) => ((u * u * u) * a[k] + (3.0 * u * u * t) * s1[k]) + ((3.0 * u * t * t) * s2[k] + (t * t * t) * b[k])));
  }
  return aus;
}
export function k_catmull(punkte, n = 8, geschlossen = false) {
  const p = punkte.map((q) => q.map(Number));
  if (p.length < 2) fehler('catmull: mindestens 2 Punkte');
  ganz(n, 'n', 1, 1024);
  const m = p.length;
  const spannen = geschlossen ? m : m - 1;
  const punkt = (i) => {
    if (geschlossen) return p[((i % m) + m) % m];
    if (i < 0) return p[0].map((_, k) => 2.0 * p[0][k] - p[1][k]);
    if (i >= m) return p[0].map((_, k) => 2.0 * p[m - 1][k] - p[m - 2][k]);
    return p[i];
  };
  const aus = [];
  for (let s = 0; s < spannen; s += 1) {
    const p0 = punkt(s - 1), p1 = punkt(s), p2 = punkt(s + 1), p3 = punkt(s + 2);
    const anzahl = (geschlossen || s < spannen - 1) ? n : n + 1;
    for (let i = 0; i < anzahl; i += 1) {
      const t = i / n;
      const t2 = t * t;
      const t3 = t2 * t;
      aus.push(p0.map((_, k) => 0.5 * (((2.0 * p1[k] + (p2[k] - p0[k]) * t) + ((2.0 * p0[k] - 5.0 * p1[k]) + (4.0 * p2[k] - p3[k])) * t2)
        + ((3.0 * p1[k] - p0[k]) + (p3[k] - 3.0 * p2[k])) * t3)));
    }
  }
  return aus;
}
export function k_bogen(mx, my, rx, ry, start, ende, n = 32) {
  ganz(n, 'n', 1, MAX_UMRISS);
  const aus = [];
  for (let i = 0; i <= n; i += 1) aus.push([mx + rx * Math.cos(start + (ende - start) * (i / n)), my + ry * Math.sin(start + (ende - start) * (i / n))]);
  return aus;
}
export function k_laenge(punkte) {
  let s = 0.0;
  for (let i = 1; i < punkte.length; i += 1) {
    let d = 0.0;
    for (let k = 0; k < punkte[0].length; k += 1) {
      const e = punkte[i][k] - punkte[i - 1][k];
      d = d + e * e;
    }
    s = s + Math.sqrt(d);
  }
  return s;
}
export function k_gleichmaessig(punkte, n) {
  const p = punkteListe(punkte, punkte.length ? punkte[0].length : 2, 'kurve');
  ganz(n, 'n', 1, MAX_UMRISS);
  const laengen = [0.0];
  for (let i = 1; i < p.length; i += 1) laengen.push(laengen[laengen.length - 1] + k_laenge([p[i - 1], p[i]]));
  const gesamt = laengen[laengen.length - 1];
  if (!(gesamt > 0.0)) fehler('kurve: Länge 0');
  const aus = [];
  let j = 0;
  for (let i = 0; i <= n; i += 1) {
    const ziel = gesamt * (i / n);
    while (j < p.length - 2 && laengen[j + 1] < ziel) j += 1;
    const d = laengen[j + 1] - laengen[j];
    const u = d > 0.0 ? (ziel - laengen[j]) / d : 0.0;
    aus.push(p[0].map((_, k) => p[j][k] + (p[j + 1][k] - p[j][k]) * u));
  }
  return aus;
}

// -- Rohr, Drehkörper ----------------------------------------------------------------------------------------------------
export function rahmen(pfad, geschlossen = false) {
  const p = punkteListe(pfad, 3, 'pfad');
  const m = p.length;
  const t = [];
  for (let i = 0; i < m; i += 1) {
    const a = geschlossen ? p[(i - 1 + m) % m] : p[Math.max(i - 1, 0)];
    const b = geschlossen ? p[(i + 1) % m] : p[Math.min(i + 1, m - 1)];
    const d = R.v_normiert(R.v_minus(b, a));
    if (R.v_laenge(d) === 0.0) fehler('pfad: doppelte aufeinanderfolgende Punkte');
    t.push(d);
  }
  const a0 = t[0];
  const achse = (Math.abs(a0[0]) <= Math.abs(a0[1]) && Math.abs(a0[0]) <= Math.abs(a0[2])) ? [1.0, 0.0, 0.0] : (Math.abs(a0[1]) <= Math.abs(a0[2]) ? [0.0, 1.0, 0.0] : [0.0, 0.0, 1.0]);
  const n = [R.v_normiert(R.v_kreuz(R.v_kreuz(a0, achse), a0))];
  for (let i = 0; i < m - 1; i += 1) {
    const v1 = R.v_minus(p[i + 1], p[i]);
    const c1 = R.v_punkt(v1, v1);
    if (c1 === 0.0) fehler('pfad: doppelte aufeinanderfolgende Punkte');
    const rl = R.v_minus(n[i], R.v_skal(v1, 2.0 * R.v_punkt(v1, n[i]) / c1));
    const tl = R.v_minus(t[i], R.v_skal(v1, 2.0 * R.v_punkt(v1, t[i]) / c1));
    const v2 = R.v_minus(t[i + 1], tl);
    const c2 = R.v_punkt(v2, v2);
    n.push(R.v_normiert(c2 === 0.0 ? rl : R.v_minus(rl, R.v_skal(v2, 2.0 * R.v_punkt(v2, rl) / c2))));
  }
  const b = t.map((ti, i) => R.v_kreuz(ti, n[i]));
  if (geschlossen && m > 2) {
    const ende = R.v_normiert(R.v_minus(n[m - 1], R.v_skal(t[0], R.v_punkt(n[m - 1], t[0]))));
    const winkel = Math.atan2(R.v_punkt(R.v_kreuz(ende, n[0]), t[0]), R.v_punkt(ende, n[0]));
    for (let i = 0; i < m; i += 1) {
      const w = winkel * (i / m);
      const c = Math.cos(w), s = Math.sin(w);
      [n[i], b[i]] = [R.v_plus(R.v_skal(n[i], c), R.v_skal(b[i], s)), R.v_minus(R.v_skal(b[i], c), R.v_skal(n[i], s))];
    }
  }
  return [t, n, b];
}

export function rohr(pfad, radius = 0.1, rohrsegmente = 8, geschlossen = false) {
  const r = zahl(radius, 'radius', 0.0, Infinity, true);
  const rs = ganz(rohrsegmente, 'rohrsegmente', 3);
  const p = punkteListe(pfad, 3, 'pfad');
  const [, n, b] = rahmen(p, geschlossen);
  const m = p.length;
  const zeilen = geschlossen ? m : m - 1;
  const g = leer();
  for (let i = 0; i <= zeilen; i += 1) {
    const k = i % m;
    for (let j = 0; j <= rs; j += 1) {
      const w = (j / rs) * 2.0 * PI;
      const c = Math.cos(w), s = Math.sin(w);
      const nn = [0, 1, 2].map((q) => -c * n[k][q] + s * b[k][q]);
      ecke(g, [0, 1, 2].map((q) => p[k][q] + r * nn[q]), nn, [j / rs, i / zeilen]);
    }
  }
  for (let i = 0; i < zeilen; i += 1) {
    for (let j = 0; j < rs; j += 1) {
      const a = i * (rs + 1) + j;
      const b_ = a + 1, c_ = a + rs + 1, d = a + rs + 2;
      g.dreiecke.push(a, c_, b_, c_, d, b_);
    }
  }
  return g;
}

export function torusknoten(radius = 1.0, rohr_radius = 0.15, segmente = 128, rohrsegmente = 12, p = 2, q = 3) {
  const R_ = zahl(radius, 'radius', 0.0, Infinity, true);
  ganz(segmente, 'segmente', 8); ganz(p, 'p', 1, 64); ganz(q, 'q', 1, 64);
  const pfad = [];
  for (let i = 0; i < segmente; i += 1) {
    const t = (i / segmente) * 2.0 * PI;
    const w = R_ * (1.0 + 0.5 * Math.cos(q * t));
    pfad.push([w * Math.cos(p * t), w * Math.sin(p * t), 0.5 * R_ * Math.sin(q * t)]);
  }
  return rohr(pfad, rohr_radius, rohrsegmente, true);
}

export function drehkoerper(profil, segmente = 32, start = 0.0, winkel = 2.0 * PI) {
  const pr = punkteListe(profil, 2, 'profil');
  if (pr.some(([x]) => x < 0.0)) fehler('profil: Radius >= 0');
  ganz(segmente, 'segmente', 3);
  const st = zahl(start, 'start'), w = zahl(winkel, 'winkel', 0.0, 2.0 * PI, true);
  const m = pr.length;
  const normalen = [];
  for (let i = 0; i < m; i += 1) {
    const a = pr[Math.max(i - 1, 0)], b = pr[Math.min(i + 1, m - 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.sqrt(dx * dx + dy * dy);
    if (!(l > 0.0)) fehler('profil: doppelte Punkte');
    normalen.push([-dy / l, dx / l]);
  }
  const gesamt = k_laenge(pr);
  if (!(gesamt > 0.0)) fehler('profil: Länge 0');
  const vs = [0.0];
  let s = 0.0;
  for (let i = 1; i < m; i += 1) {
    s = s + k_laenge([pr[i - 1], pr[i]]);
    vs.push(s / gesamt);
  }
  const g = leer();
  dreh(g, pr, normalen, vs, segmente, st, w, pr[0][0] === 0.0, pr[m - 1][0] === 0.0);
  return g;
}

// -- Fläche mit Löchern und Extrusion -------------------------------------------------------------------------------------
export function flaeche2(u) {
  let s = 0.0;
  for (let i = 0; i < u.length; i += 1) {
    const a = u[i], b = u[(i + 1) % u.length];
    s = s + (a[0] * b[1] - b[0] * a[1]);
  }
  return 0.5 * s;
}
const kreuz2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const imDreieck = (p, a, b, c) => kreuz2(a, b, p) >= 0.0 && kreuz2(b, c, p) >= 0.0 && kreuz2(c, a, p) >= 0.0;
const kleiner = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

export function zerlegen(umriss, loecher = []) {
  let aussen = punkteListe(umriss, 2, 'umriss', 3);
  if (flaeche2(aussen) === 0.0) fehler('umriss: Fläche 0');
  if (flaeche2(aussen) < 0.0) aussen = aussen.slice().reverse();
  const alle = aussen.slice();
  let ring_ = aussen.map((_, i) => i);
  const innen = [];
  for (const loch of loecher) {
    let l = punkteListe(loch, 2, 'loch', 3);
    if (flaeche2(l) === 0.0) fehler('loch: Fläche 0');
    if (flaeche2(l) > 0.0) l = l.slice().reverse();
    const start = alle.length;
    alle.push(...l);
    innen.push(l.map((_, i) => start + i));
  }
  if (alle.length > MAX_UMRISS) fehler(`höchstens ${MAX_UMRISS} Umrisspunkte`);
  const rechts = (h) => Math.max(...h.map((i) => alle[i][0]));
  innen.sort((a, b) => rechts(b) - rechts(a));
  for (const h of innen) {
    let mi = h[0];
    for (const i of h) if (alle[i][0] > alle[mi][0] || (alle[i][0] === alle[mi][0] && -alle[i][1] > -alle[mi][1])) mi = i;
    const [mx, my] = alle[mi];
    let beste = null, bx = Infinity;
    for (let k = 0; k < ring_.length; k += 1) {
      const a = alle[ring_[k]], b = alle[ring_[(k + 1) % ring_.length]];
      if ((a[1] - my) * (b[1] - my) > 0.0 || a[1] === b[1]) continue;
      const x = a[0] + (my - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (x >= mx && x < bx) {
        bx = x;
        beste = a[0] > b[0] ? k : (k + 1) % ring_.length;
      }
    }
    if (beste === null) fehler('loch liegt nicht im Umriss');
    const p = alle[ring_[beste]];
    const dreieck = p[1] > my ? [[mx, my], [bx, my], p] : [[mx, my], p, [bx, my]];
    let besterWert = null;
    const besteAlt = beste;
    for (let k = 0; k < ring_.length; k += 1) {
      const q = alle[ring_[k]];
      if (q[0] < mx || ring_[k] === ring_[besteAlt]) continue;
      const vor = alle[ring_[(k - 1 + ring_.length) % ring_.length]], nach = alle[ring_[(k + 1) % ring_.length]];
      if (kreuz2(vor, q, nach) >= 0.0 || !imDreieck(q, ...dreieck)) continue;
      const dx = q[0] - mx, dy = q[1] - my;
      const wert = [(dx || dy) ? Math.abs(dy) / Math.sqrt(dx * dx + dy * dy) : 0.0, dx * dx + dy * dy];
      if (besterWert === null || kleiner(wert, besterWert)) {
        besterWert = wert;
        beste = k;
      }
    }
    const stelle = h.indexOf(mi);
    const einfuegen = [...h.slice(stelle), ...h.slice(0, stelle), mi, ring_[beste]];
    ring_ = [...ring_.slice(0, beste + 1), ...einfuegen, ...ring_.slice(beste + 1)];
  }
  const dreiecke = [];
  const rest = ring_.slice();
  let sicherung = 0;
  while (rest.length > 3) {
    sicherung += 1;
    if (sicherung > 4 * MAX_UMRISS * 4) fehler('umriss: Zerlegung bricht nicht ab');
    let gefunden = false;
    const n = rest.length;
    for (let k = 0; k < n; k += 1) {
      const ia = rest[(k - 1 + n) % n], ib = rest[k], ic = rest[(k + 1) % n];
      const a = alle[ia], b = alle[ib], c = alle[ic];
      if (kreuz2(a, b, c) <= 0.0) continue;
      let frei = true;
      for (let jj = 0; jj < n; jj += 1) {
        const j = rest[jj];
        if (j === ia || j === ib || j === ic) continue;
        const q = alle[j];
        if (kreuz2(alle[rest[(jj - 1 + n) % n]], q, alle[rest[(jj + 1) % n]]) > 0.0) continue;
        if ((q[0] === a[0] && q[1] === a[1]) || (q[0] === b[0] && q[1] === b[1]) || (q[0] === c[0] && q[1] === c[1])) continue;
        if (imDreieck(q, a, b, c)) { frei = false; break; }
      }
      if (frei) {
        dreiecke.push(ia, ib, ic);
        rest.splice(k, 1);
        gefunden = true;
        break;
      }
    }
    if (!gefunden) {
      for (let k = 0; k < n; k += 1) {
        if (kreuz2(alle[rest[(k - 1 + n) % n]], alle[rest[k]], alle[rest[(k + 1) % n]]) === 0.0) {
          rest.splice(k, 1);
          gefunden = true;
          break;
        }
      }
      if (!gefunden) fehler('umriss schneidet sich selbst oder Loch überlappt');
    }
  }
  if (rest.length === 3 && kreuz2(alle[rest[0]], alle[rest[1]], alle[rest[2]]) > 0.0) dreiecke.push(...rest);
  return [alle, dreiecke];
}

export function flaeche(umriss, loecher = []) {
  const [pkt, idx] = zerlegen(umriss, loecher);
  const g = leer();
  for (const [x, y] of pkt) ecke(g, [x, y, 0.0], [0.0, 0.0, 1.0], [x, -y]);
  g.dreiecke = idx;
  return g;
}

function versatz(u, d) {
  const m = u.length;
  const aus = [];
  for (let i = 0; i < m; i += 1) {
    const a = u[(i - 1 + m) % m], b = u[i], c = u[(i + 1) % m];
    const e1x = b[0] - a[0], e1y = b[1] - a[1];
    const e2x = c[0] - b[0], e2y = c[1] - b[1];
    const l1 = Math.sqrt(e1x * e1x + e1y * e1y), l2 = Math.sqrt(e2x * e2x + e2y * e2y);
    if (!(l1 > 0.0 && l2 > 0.0)) fehler('umriss: doppelte Punkte');
    const n1x = -e1y / l1, n1y = e1x / l1, n2x = -e2y / l2, n2y = e2x / l2;
    const hx = n1x + n2x, hy = n1y + n2y;
    const hl = hx * n1x + hy * n1y;
    const f = hl > 0.25 ? d / hl : 4.0 * d;
    const hn = Math.sqrt(hx * hx + hy * hy);
    if (hn > 0.0 && hl > 0.25) aus.push([b[0] + hx * f, b[1] + hy * f]);
    else aus.push([b[0] + n1x * d, b[1] + n1y * d]);
  }
  return aus;
}

export function extrusion(umriss, loecher = [], tiefe = 1.0, fase = 0.0, fase_stufen = 0) {
  const t = zahl(tiefe, 'tiefe', 0.0, Infinity, true);
  const f = zahl(fase, 'fase', 0.0);
  const fs = ganz(fase_stufen, 'fase_stufen', 0, 64);
  if (2.0 * f >= t && f > 0.0) fehler('fase: 2 * fase < tiefe');
  const [pkt, idx] = zerlegen(umriss, loecher);
  const aussen = punkteListe(umriss, 2, 'umriss', 3);
  const ringe = [flaeche2(aussen) < 0.0 ? aussen.slice().reverse() : aussen];
  for (const loch of loecher) {
    const l = punkteListe(loch, 2, 'loch', 3);
    ringe.push(flaeche2(l) > 0.0 ? l.slice().reverse() : l);
  }
  let stufen;
  if (f === 0.0) stufen = [[0.0, 0.0]];
  else if (fs === 0) stufen = [[f, 0.0], [0.0, f]];
  else {
    stufen = [];
    for (let k = 0; k <= fs; k += 1) stufen.push([f - f * Math.sin((k / fs) * PI * 0.5), f - f * Math.cos((k / fs) * PI * 0.5)]);
  }
  const lagen = [...stufen.map(([e, z]) => [e, z]), ...stufen.slice().reverse().map(([e, z]) => [e, t - z])];
  const g = leer();
  const einzug = ringe.map((r) => (f === 0.0 ? r : versatz(r, f)));
  const flach = einzug.flat();
  if (flach.length !== pkt.length) fehler('extrusion: Ringe und Zerlegung passen nicht');
  for (const vorn of [true, false]) {
    const start = g.punkte.length / 3;
    for (const [x, y] of flach) ecke(g, [x, y, vorn ? t : 0.0], [0.0, 0.0, vorn ? 1.0 : -1.0], [x, -y]);
    for (let k = 0; k < idx.length; k += 3) {
      const a = idx[k], b = idx[k + 1], c = idx[k + 2];
      if (vorn) g.dreiecke.push(start + a, start + b, start + c); else g.dreiecke.push(start + a, start + c, start + b);
    }
  }
  for (const r of ringe) {
    const m = r.length;
    const versetzt = new Map();
    for (const [e] of lagen) if (!versetzt.has(e)) versetzt.set(e, e === 0.0 ? r : versatz(r, e));
    for (let s = 0; s < lagen.length - 1; s += 1) {
      const [e0, z0] = lagen[s], [e1, z1] = lagen[s + 1];
      if (z0 === z1 && e0 === e1) continue;
      for (let i = 0; i < m; i += 1) {
        const p0 = versetzt.get(e0)[i], p1 = versetzt.get(e0)[(i + 1) % m];
        const q0 = versetzt.get(e1)[i], q1 = versetzt.get(e1)[(i + 1) % m];
        const ecken = [[p0[0], p0[1], z0], [p1[0], p1[1], z0], [q1[0], q1[1], z1], [q0[0], q0[1], z1]];
        let n = R.d_normale(ecken[0], ecken[1], ecken[2]);
        if (R.v_laenge(n) === 0.0) n = R.d_normale(ecken[0], ecken[2], ecken[3]);
        const lage = g.punkte.length / 3;
        ecken.forEach((e, j) => ecke(g, e, n, [(i + (j === 1 || j === 2 ? 1 : 0)) / m, e[2] / t]));
        g.dreiecke.push(lage, lage + 1, lage + 2, lage, lage + 2, lage + 3);
      }
    }
  }
  return g;
}

// -- Polyeder -------------------------------------------------------------------------------------------------------
const PHI = (1.0 + Math.sqrt(5.0)) / 2.0;
function polyederDaten(art) {
  if (art === 'tetraeder') return [[[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]], [[2, 1, 0], [0, 3, 2], [1, 3, 0], [2, 3, 1]]];
  if (art === 'oktaeder') {
    return [[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
      [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 3], [1, 3, 4], [1, 4, 2]]];
  }
  if (art === 'ikosaeder') {
    const t = PHI;
    return [[[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]],
      [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6],
        [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]];
  }
  if (art === 'dodekaeder') {
    const t = PHI, r = 1.0 / PHI;
    const p = [[-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1], [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1], [0, -r, -t], [0, -r, t], [0, r, -t], [0, r, t],
      [-r, -t, 0], [-r, t, 0], [r, -t, 0], [r, t, 0], [-t, 0, -r], [t, 0, -r], [-t, 0, r], [t, 0, r]];
    const fuenfecke = [[3, 11, 7, 15, 13], [7, 19, 17, 6, 15], [17, 4, 8, 10, 6], [8, 0, 16, 2, 10], [0, 12, 1, 18, 16], [6, 10, 2, 13, 15], [2, 16, 18, 3, 13],
      [18, 1, 9, 11, 3], [4, 14, 12, 0, 8], [11, 9, 5, 19, 7], [19, 5, 14, 4, 17], [1, 12, 14, 5, 9]];
    return [p, fuenfecke.flatMap((f) => [1, 2, 3].map((k) => [f[0], f[k], f[k + 1]]))];
  }
  return fehler('polyeder: tetraeder, oktaeder, dodekaeder oder ikosaeder');
}

export function polyeder(art = 'ikosaeder', radius = 1.0, unterteilung = 0) {
  const r = zahl(radius, 'radius', 0.0, Infinity, true);
  const n = ganz(unterteilung, 'unterteilung', 0, 64);
  const [p0, f] = polyederDaten(art);
  const p = p0.map((q) => R.v_normiert(q));
  const g = leer();
  for (const [a, b, c] of f) {
    let pa = p[a], pb = p[b], pc = p[c];
    if (R.v_punkt(R.v_kreuz(R.v_minus(pb, pa), R.v_minus(pc, pa)), R.v_plus(pa, R.v_plus(pb, pc))) < 0.0) [pb, pc] = [pc, pb];
    const zeilen = [];
    for (let i = 0; i < n + 2; i += 1) {
      const zeile = [];
      for (let j = 0; j < n + 2 - i; j += 1) {
        const u = j / (n + 1), v = i / (n + 1);
        const q = R.v_plus(R.v_plus(R.v_skal(pa, (1.0 - u) - v), R.v_skal(pb, u)), R.v_skal(pc, v));
        zeile.push(n ? R.v_normiert(q) : q);
      }
      zeilen.push(zeile);
    }
    for (let i = 0; i < n + 1; i += 1) {
      for (let j = 0; j < n + 1 - i; j += 1) {
        const ds = [[zeilen[i][j], zeilen[i][j + 1], zeilen[i + 1][j]]];
        if (j < n - i) ds.push([zeilen[i][j + 1], zeilen[i + 1][j + 1], zeilen[i + 1][j]]);
        for (const d of ds) {
          const fn = R.d_normale(d[0], d[1], d[2]);
          let us = d.map((q) => 0.5 + Math.atan2(q[0], q[2]) / (2.0 * PI));
          const hi = Math.max(...us);
          us = us.map((x) => (hi - x > 0.5 ? x + 1.0 : x));
          d.forEach((q, k) => {
            const rq = R.v_normiert(q);
            ecke(g, R.v_skal(rq, r), n ? rq : fn, [us[k], Math.acos(R.klemmen(rq[1], -1.0, 1.0)) / PI]);
          });
          const k = g.punkte.length / 3;
          g.dreiecke.push(k - 3, k - 2, k - 1);
        }
      }
    }
  }
  return g;
}

// -- Werkzeuge ---------------------------------------------------------------------------------------------------------
export function pruefen(g) {
  if (!g || !Array.isArray(g.punkte) || !Array.isArray(g.dreiecke)) fehler('geometrie: punkte und dreiecke (Listen) erwartet');
  const n = g.punkte.length;
  if (n % 3 || g.dreiecke.length % 3 || n / 3 > MAX_ECKEN) fehler('geometrie: punkte und dreiecke je Vielfache von 3');
  if (g.dreiecke.some((i) => !Number.isInteger(i) || i < 0 || i >= n / 3)) fehler('geometrie: Dreiecksindex außerhalb');
  for (const [s, k] of [['normalen', 3], ['uv', 2]]) if (s in g && g[s].length !== (n / 3) * k) fehler(`geometrie: ${s} passt nicht zu den Punkten`);
  return g;
}

const drei = (f, i) => [f[3 * i], f[3 * i + 1], f[3 * i + 2]];

export function normalen(g) {
  pruefen(g);
  const p = g.punkte, d = g.dreiecke;
  const acc = new Array(p.length).fill(0.0);
  for (let k = 0; k < d.length; k += 3) {
    const a = d[k], b = d[k + 1], c = d[k + 2];
    const pa = drei(p, a), pb = drei(p, b), pc = drei(p, c);
    const n = R.v_kreuz(R.v_minus(pb, pa), R.v_minus(pc, pa));
    for (const i of [a, b, c]) {
      acc[3 * i] = acc[3 * i] + n[0];
      acc[3 * i + 1] = acc[3 * i + 1] + n[1];
      acc[3 * i + 2] = acc[3 * i + 2] + n[2];
    }
  }
  const aus = { ...g };
  aus.normalen = [];
  for (let i = 0; i < acc.length; i += 3) aus.normalen.push(...R.v_normiert([acc[i], acc[i + 1], acc[i + 2]]));
  return aus;
}

export function ungeteilt(g) {
  pruefen(g);
  const aus = leer();
  const hatUv = g.uv && g.uv.length;
  for (let k = 0; k < g.dreiecke.length; k += 3) {
    const ids = g.dreiecke.slice(k, k + 3);
    const ps = ids.map((i) => drei(g.punkte, i));
    const n = R.d_normale(ps[0], ps[1], ps[2]);
    ids.forEach((i, j) => ecke(aus, ps[j], n, hatUv ? [g.uv[2 * i], g.uv[2 * i + 1]] : [0.0, 0.0]));
    const m = aus.punkte.length / 3;
    aus.dreiecke.push(m - 3, m - 2, m - 1);
  }
  return aus;
}

export function tangenten(g) {
  pruefen(g);
  if (!g.uv || !g.uv.length || !g.normalen || !g.normalen.length) fehler('tangenten: uv und normalen erforderlich');
  const p = g.punkte, uv = g.uv, nn = g.normalen, d = g.dreiecke;
  const tan = new Array(p.length).fill(0.0), bit = new Array(p.length).fill(0.0);
  for (let k = 0; k < d.length; k += 3) {
    const a = d[k], b = d[k + 1], c = d[k + 2];
    const e1 = R.v_minus(drei(p, b), drei(p, a)), e2 = R.v_minus(drei(p, c), drei(p, a));
    const du1 = uv[2 * b] - uv[2 * a], dv1 = uv[2 * b + 1] - uv[2 * a + 1];
    const du2 = uv[2 * c] - uv[2 * a], dv2 = uv[2 * c + 1] - uv[2 * a + 1];
    const det = du1 * dv2 - du2 * dv1;
    if (det === 0.0) continue;
    const r = 1.0 / det;
    const t = [0, 1, 2].map((q) => (e1[q] * dv2 - e2[q] * dv1) * r);
    const s = [0, 1, 2].map((q) => (e2[q] * du1 - e1[q] * du2) * r);
    for (const i of [a, b, c]) {
      for (let q = 0; q < 3; q += 1) {
        tan[3 * i + q] = tan[3 * i + q] + t[q];
        bit[3 * i + q] = bit[3 * i + q] + s[q];
      }
    }
  }
  const aus = [];
  for (let i = 0; i < p.length / 3; i += 1) {
    const n = drei(nn, i);
    let t = drei(tan, i);
    t = R.v_normiert(R.v_minus(t, R.v_skal(n, R.v_punkt(n, t))));
    const w = R.v_punkt(R.v_kreuz(n, t), drei(bit, i)) < 0.0 ? 1.0 : -1.0;
    aus.push(t[0], t[1], t[2], w);
  }
  return aus;
}

const schluessel = (werte, raster) => werte.map((v) => Math.floor(v / raster + 0.5)).join(',');

export function verschweissen(g, toleranz = 1e-6) {
  pruefen(g);
  const tol = zahl(toleranz, 'toleranz', 0.0, Infinity, true);
  const neu = new Map(), aus = leer(), karte = [];
  const hatN = !!(g.normalen && g.normalen.length), hatUv = !!(g.uv && g.uv.length);
  for (let i = 0; i < g.punkte.length / 3; i += 1) {
    const p = drei(g.punkte, i);
    const n = hatN ? drei(g.normalen, i) : [0.0, 0.0, 0.0];
    const u = hatUv ? [g.uv[2 * i], g.uv[2 * i + 1]] : [0.0, 0.0];
    const k = schluessel([...p, ...n, ...u], tol);
    if (!neu.has(k)) neu.set(k, ecke(aus, p, n, u));
    karte.push(neu.get(k));
  }
  aus.dreiecke = g.dreiecke.map((i) => karte[i]);
  if (!hatN) delete aus.normalen;
  if (!hatUv) delete aus.uv;
  return aus;
}

export function zusammenfuegen(geometrien) {
  const aus = leer();
  for (const g of geometrien) {
    pruefen(g);
    const start = aus.punkte.length / 3;
    const n = g.punkte.length / 3;
    aus.punkte.push(...g.punkte);
    aus.normalen.push(...(g.normalen && g.normalen.length ? g.normalen : new Array(3 * n).fill(0.0)));
    aus.uv.push(...(g.uv && g.uv.length ? g.uv : new Array(2 * n).fill(0.0)));
    aus.dreiecke.push(...g.dreiecke.map((i) => start + i));
  }
  return aus;
}

export function transformieren(g, m) {
  pruefen(g);
  const nm = R.m_normal3(m);
  const aus = { ...g };
  aus.punkte = [];
  for (let i = 0; i < g.punkte.length; i += 3) aus.punkte.push(...R.m_punkt(m, g.punkte.slice(i, i + 3)));
  if (g.normalen && g.normalen.length) {
    aus.normalen = [];
    for (let i = 0; i < g.normalen.length; i += 3) aus.normalen.push(...R.v_normiert(R.m3_mal(nm, g.normalen.slice(i, i + 3))));
  }
  if (R.m_determinante3(m) < 0.0) {
    const d = g.dreiecke;
    aus.dreiecke = [];
    for (let k = 0; k < d.length; k += 3) aus.dreiecke.push(d[k], d[k + 2], d[k + 1]);
  }
  return aus;
}

function schluesselListe(werte, raster) { return werte.map((v) => Math.floor(v / raster + 0.5)); }
function listeKleinerGleich(a, b) {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i];
  return true;
}

export function kanten(g, winkel_grad = 1.0) {
  pruefen(g);
  const grenze = Math.cos(R.grad_zu_bogen(zahl(winkel_grad, 'winkel_grad', 0.0, 180.0)));
  const p = g.punkte, d = g.dreiecke;
  const k_ = new Map();
  for (let k = 0; k < d.length; k += 3) {
    const ps = d.slice(k, k + 3).map((i) => drei(p, i));
    const n = R.d_normale(ps[0], ps[1], ps[2]);
    if (R.v_laenge(n) === 0.0) continue;
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const ka = schluesselListe(ps[a], 1e-4), kb = schluesselListe(ps[b], 1e-4);
      const schl = (listeKleinerGleich(ka, kb) ? [ka, kb] : [kb, ka]).join(';');
      if (k_.has(schl)) k_.get(schl)[2].push(n);
      else k_.set(schl, [ps[a], ps[b], [n]]);
    }
  }
  const aus = [];
  for (const [a, b, ns] of k_.values()) {
    if (ns.length === 1 || (ns.length === 2 && R.v_punkt(ns[0], ns[1]) <= grenze) || ns.length > 2) aus.push(...a, ...b);
  }
  return aus;
}

export function drahtgitter(g) {
  pruefen(g);
  const gesehen = new Set(), aus = [];
  const d = g.dreiecke, p = g.punkte;
  for (let k = 0; k < d.length; k += 3) {
    for (const [a, b] of [[d[k], d[k + 1]], [d[k + 1], d[k + 2]], [d[k + 2], d[k]]]) {
      const s = a < b ? `${a},${b}` : `${b},${a}`;
      if (!gesehen.has(s)) {
        gesehen.add(s);
        aus.push(...drei(p, a), ...drei(p, b));
      }
    }
  }
  return aus;
}

export function normalen_linien(g, laenge = 0.1) {
  pruefen(g);
  const aus = [];
  for (let i = 0; i < g.punkte.length; i += 3) {
    const q = g.punkte.slice(i, i + 3);
    aus.push(...q, ...R.v_plus(q, R.v_skal(g.normalen.slice(i, i + 3), laenge)));
  }
  return aus;
}

export const box = (g) => R.box_aus_feld(pruefen(g).punkte);

export function flaecheninhalt(g) {
  pruefen(g);
  let s = 0.0;
  const p = g.punkte, d = g.dreiecke;
  for (let k = 0; k < d.length; k += 3) s = s + R.d_flaeche(drei(p, d[k]), drei(p, d[k + 1]), drei(p, d[k + 2]));
  return s;
}

export function volumen(g) {
  pruefen(g);
  let s = 0.0;
  const p = g.punkte, d = g.dreiecke;
  for (let k = 0; k < d.length; k += 3) s = s + R.v_punkt(drei(p, d[k]), R.v_kreuz(drei(p, d[k + 1]), drei(p, d[k + 2])));
  return s / 6.0;
}

/** Netz der Szene in eine Geometrie (flache Felder); fehlende Normalen werden weich berechnet. */
export function aus_netz(netz) {
  const g = { punkte: netz.punkte.flat(), dreiecke: netz.dreiecke.flat() };
  if (netz.uv) g.uv = netz.uv.flat();
  if (netz.normalen) g.normalen = netz.normalen.flat();
  pruefen(g);
  return g.normalen ? g : normalen(g);
}

/** Netz der Szene (Listen von Tripeln; Normalen und uv als optionale Schlüssel) -- Gegenstück zu `geometrie.als_netz`. */
export function als_netz(g, farbe = null) {
  pruefen(g);
  const teile = (f, k) => { const aus = []; for (let i = 0; i < f.length; i += k) aus.push(f.slice(i, i + k)); return aus; };
  const netz = { punkte: teile(g.punkte, 3), dreiecke: teile(g.dreiecke, 3) };
  if (g.normalen && g.normalen.length) netz.normalen = teile(g.normalen, 3);
  if (g.uv && g.uv.length) netz.uv = teile(g.uv, 2);
  if (farbe !== null) netz.farbe = farbe.map(Number);
  return netz;
}
