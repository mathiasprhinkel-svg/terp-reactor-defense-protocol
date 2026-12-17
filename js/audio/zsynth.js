/* InfernoHarvest TD -- Klänge und Musik aus dem Zenith-Synth (Bausteine aus quellton.js: Biquads, Raum-Impulsantwort, FFT-Faltung, Begrenzer,
   Klangfamilien zeichen/bit/scan/einrasten/pruef/logo/verwerfen, Schlagzeug-Schablonen mit Kick-Oszillator). Alles wird beim Laden im Browser
   gerechnet (keine Audiodateien), deterministisch über feste Saaten (mulberry32). Musik: drei Stimmungen (Ruhe, Kampf, Boss) je als zwei Spuren
   (Harmonie, Schlagzeug) gleicher Länge und gleichen Tempos -- der Spieler startet alle Spuren zugleich und blendet nur Pegel, so bleibt alles im Takt. */
import { DSP } from "./quellton.js";

const { SR, bq, band, filt, lp2, lp4, hp2, hp4, raumIr, faltung2, begrenzer, ping, klang, schablone, huelle, mul, addTo, absmax, hz, zufall, Zf, cumsin, rband, saett, zeitvar, PZ } = DSP;
const F64 = (n) => new Float64Array(n);
const PI = Math.PI;

// -- Schlagzeug-Typen für schablone(): Form (dB) und Abklingzeit (s) je Mel-Band (24 Bänder, 30 Hz .. 16 kHz) ---------------------------------------------
const MEL_MITTEN = (() => { const mel = (h) => 2595 * Math.log10(1 + h / 700), a = mel(30), b = mel(16000), k = []; for (let i = 1; i <= 24; i++) k.push(700 * (10 ** ((a + (b - a) * i / 25) / 2595) - 1)); return k; })();
function trommel(formFn, tauFn) { return { form: MEL_MITTEN.map(formFn), tau: MEL_MITTEN.map(tauFn) }; }
const TYP = {
  kick: trommel((f) => f < 120 ? 0 : f < 400 ? -10 : f < 3000 ? -24 : -34, (f) => f < 150 ? .12 : .03),
  snare: trommel((f) => f < 150 ? -30 : f < 400 ? -8 : f < 6000 ? -4 : -10, (f) => f < 400 ? .08 : f < 4000 ? .14 : .1),
  hat: trommel((f) => f < 5000 ? -40 : -2, (f) => .035),
  ohat: trommel((f) => f < 4000 ? -40 : -4, (f) => .16),
  clap: trommel((f) => f < 700 ? -30 : f < 5000 ? -3 : -12, (f) => .09),
  tom: trommel((f) => f < 90 ? -14 : f < 500 ? 0 : -26, (f) => .18)
};
const KICK = { f0: 170, f1: 46, tf: .045, ta: .32, a: 1.1 };
const TOMK = { f0: 220, f1: 95, tf: .06, ta: .22, a: .7 };

const n_ = (s) => Math.max(64, Math.floor(s * SR));
const stereo = (m, breite = 0) => { if (!breite) return [m, Float64Array.from(m)]; const z = zufall(77), L = F64(m.length), R = F64(m.length); const d = Math.floor(breite * SR); for (let i = 0; i < m.length; i++) { L[i] = m[i]; R[i] = i >= d ? m[i - d] : 0; } return [L, R]; };
const norm = (x, ziel = .9) => mul(x, ziel / (absmax(x) + 1e-9));
const sinus = (f, n, ph = 0) => { const y = F64(n); for (let i = 0; i < n; i++) y[i] = Math.sin(2 * PI * f * i / SR + ph); return y; };
/** Gleitender Ton: Frequenzverlauf fn(t) -> Hz. */
const gleit = (fn, n) => { const f = F64(n); for (let i = 0; i < n; i++) f[i] = fn(i / SR); return cumsin(f); };
const saege = (f, n, verstimm = [0]) => { const y = F64(n); for (const d of verstimm) { const ff = f * 2 ** (d / 12), ph = Math.random(); for (let i = 0; i < n; i++) y[i] += 2 * ((ph + i * ff / SR) % 1) - 1; } return mul(y, 1 / verstimm.length); };
const rausch = (n, saat) => Zf(saat).ga(n);

// -- Klänge ---------------------------------------------------------------------------------------------------------------------------------------------
// Jeder Eintrag: () => mono Float64Array (die Raumtiefe kommt im Spieler über den Hall-Weg dazu)
// -- Klänge (Neufassung 29.11.2026 21:3x, Owner: 'richtige Effekt Sounds … kein Pfeifen, Klingeln, Mono-MIDI') --------------------------------------------
// Geräuschsynthese statt Tonhöhen: Rauschen durch wandernde Filter, Druckimpulse, Körnung (Trümmer, Knistern), Resonatoren (Holz, Metall),
// Tiefbass-Schlag. Jeder Eintrag liefert mono; Stereo-Breite und Raum kommen in veredeln().
const grains = (n, anzahl, saat, { lo = 800, hi = 6000, len = .006, start = 0, ende = 1, abfall = 2, pegel = 1 } = {}) => {
  const z = zufall(saat), y = F64(n);
  for (let k = 0; k < anzahl; k++) {
    const q = Math.pow(z(), abfall), t0 = Math.floor((start + (ende - start) * q) * n), m = Math.max(16, Math.floor(len * (.4 + z() * 1.2) * SR));
    const g = mul(filt(rausch(m, Math.floor(z() * 1e9)), [...band(lo * (.7 + z() * .6), hi), bq("lp", hi * .8)]), huelle(m, .0025, len * .8, 3));
    addTo(y, g, pegel * (.3 + .7 * z()) * (1 - q * .7), t0);
  }
  return y;
};
const sweepRausch = (n, saat, f0, f1, q = 1.2, kurve = 1) => {
  const r = rausch(n, saat);
  return zeitvar(r, (a) => { const t = Math.pow(a / n, kurve), f = f0 * Math.pow(f1 / f0, t); return band(f / (1 + .5 / q), f * (1 + .5 / q)); }, 256);
};
const tiefSchlag = (n, f0, f1, tau, abkl) => { const y = gleit((t) => f1 + (f0 - f1) * Math.exp(-t / tau), n); for (let i = 0; i < n; i++) y[i] *= Math.exp(-i / SR / abkl) * Math.min(1, i / (.0015 * SR)); return y; };
const resonanz = (n, saat, freqs, abkl) => { const imp = mul(rausch(n, saat), huelle(n, .0002, .004, 6)); const y = F64(n); for (const f of freqs) { const r = filt(imp, [bq("bp", f, 18)]); addTo(y, mul(r, huelle(n, .0005, abkl, 3)), 1 / freqs.length); } return y; };
const kamm = (x, ms, fb) => { const d = Math.max(1, Math.floor(ms * SR / 1000)), y = Float64Array.from(x); for (let i = d; i < y.length; i++) y[i] += y[i - d] * fb; return y; };
function explosion(laenge, saat, groesse = 1) {
  const n = n_(laenge), y = F64(n);
  addTo(y, mul(filt(rausch(n_(.06), saat), [bq("hp", 400), bq("lp", 3500)]), huelle(n_(.06), .004, .025, 3)), .55);    // Knall (weich)
  const koerper = zeitvar(rausch(n, saat + 1), (a) => lp4(200 + 3800 * Math.exp(-a / n * 5 / groesse)), 256);
  addTo(y, mul(koerper, huelle(n, .002, .45 * groesse, 3)), 1);                                                 // Druckwelle
  addTo(y, tiefSchlag(n, 70, 32, .08, .45 * groesse), .9 * groesse);                                            // Tiefbass
  addTo(y, grains(n, Math.floor(14 * groesse), saat + 2, { lo: 250, hi: 2200, len: .045, start: .04, ende: .7, abfall: 1.6, pegel: .35 }), 1);  // Trümmer (dumpf, lang)
  addTo(y, mul(filt(rausch(n, saat + 3), lp4(160)), huelle(n, .05, .9 * groesse, 2)), .5);                     // Nachgrollen
  return saett(y, 1.1);
}
const KLANG = {
  click: () => { const n = n_(.04); return mul(filt(rausch(n, 11), [...band(1500, 5000), bq("lp", 5000)]), huelle(n, .0025, .012, 4)); },
  denied: () => { const n = n_(.2), y = mul(filt(rausch(n, 12), lp4(500)), huelle(n, .002, .07, 3)); addTo(y, mul(filt(rausch(n, 13), band(180, 600)), huelle(n, .01, .12, 3)), .6); return y; },
  build: () => { const n = n_(.9), y = F64(n);
    for (let k = 0; k < 7; k++) addTo(y, mul(filt(rausch(n_(.03), 30 + k), [...band(1800, 6000), bq("lp", 6000)]), huelle(n_(.03), .002, .008, 4)), .45, Math.floor(k * .055 * SR));   // Ratsche
    addTo(y, filt(resonanz(n_(.5), 40, [260, 610, 1130], .07), lp2(1800)), .45, Math.floor(.42 * SR));                                        // Metall-Klonk
    addTo(y, tiefSchlag(n_(.3), 110, 50, .04, .12), .7, Math.floor(.42 * SR)); return y; },
  upgrade: () => { const n = n_(1.0), y = mul(sweepRausch(n, 14, 300, 5000, 2, .8), huelle(n, .6, .25, 3)); addTo(y, explosion(.5, 15, .35), .5, Math.floor(.62 * SR)); addTo(y, filt(resonanz(n_(.5), 16, [300, 720, 1400], .08), lp2(2000)), .3, Math.floor(.62 * SR)); return y; },
  sell: () => { const n = n_(.6), y = grains(n, 12, 17, { lo: 500, hi: 3000, len: .03, ende: .7, abfall: 1.2, pegel: .6 }); addTo(y, filt(resonanz(n_(.3), 18, [400, 950], .05), lp2(1800)), .25); return y; },
  wave: () => { const n = n_(1.6), y = mul(filt(rausch(n, 19), lp4(260)), huelle(n, .5, .9, 2)); addTo(y, explosion(1.0, 20, .8), .7, Math.floor(.55 * SR)); return y; },
  chapter: () => { const n = n_(2.2), y = mul(sweepRausch(n, 21, 200, 3000, 1.5, .6), huelle(n, 1.0, .4, 3)); addTo(y, explosion(1.2, 22, 1.1), .9, Math.floor(1.05 * SR)); return y; },
  victory: () => { const n = n_(2.6), y = mul(sweepRausch(n, 23, 150, 6000, 1.2, .5), huelle(n, 1.1, .5, 3)); addTo(y, explosion(1.5, 24, 1.3), 1, Math.floor(1.15 * SR)); return y; },
  root: () => { const n = n_(.45), y = mul(filt(rausch(n, 25), [...band(120, 900), bq("lp", 900)]), huelle(n, .004, .07, 3));   /* holziger Schlag (vorher Metallresonatoren) */ addTo(y, grains(n, 14, 26, { lo: 300, hi: 2500, len: .015, ende: .6, pegel: .6 }), .8); addTo(y, tiefSchlag(n_(.25), 90, 45, .03, .1), .6); return y; },
  flame: () => { const n = n_(.45), y = mul(sweepRausch(n, 27, 500, 2600, .9, .7), huelle(n, .025, .22, 3)); addTo(y, grains(n, 30, 28, { lo: 1500, hi: 8000, len: .004, ende: .9, pegel: .35 }), 1); addTo(y, mul(filt(rausch(n, 29), lp4(300)), huelle(n, .01, .2, 3)), .5); return y; },
  flamehit: () => { const y = explosion(.7, 30, .45); const n = y.length; addTo(y, mul(sweepRausch(n, 31, 2500, 600, .8, .6), huelle(n, .01, .25, 3)), .35); return y; },
  spore: () => { const n = n_(.3), y = mul(filt(rausch(n, 32), lp4(900)), huelle(n, .004, .07, 3)); addTo(y, mul(sweepRausch(n, 33, 900, 300, 3), huelle(n, .01, .12, 3)), .6); return y; },
  pulse: () => { const n = n_(.22), y = mul(sweepRausch(n, 34, 4200, 600, 4, .5), huelle(n, .003, .08, 3)); addTo(y, mul(filt(rausch(n, 35), [bq("hp", 3000), bq("lp", 9000)]), huelle(n, .002, .025, 4)), .4); return saett(y, 1.4); },
  pulsecrit: () => { const y = KLANG.pulse(); const n = y.length, z2 = F64(n + n_(.25)); addTo(z2, y, 1); addTo(z2, explosion(.3, 36, .25), .6); return z2; },
  arc: () => { const n = n_(.45), z2 = zufall(37), r = filt(rausch(n, 38), band(1200, 10000)), y = F64(n); let g = 1;
    let ziel = 1;
    for (let i = 0; i < n; i++) { if (i % 160 === 0) ziel = z2() < .45 ? 1 : .15; g += (ziel - g) * .02; y[i] = r[i] * g * (1 + .5 * Math.tanh(3 * Math.sin(2 * PI * 100 * i / SR))); }
    mul(y, huelle(n, .001, .2, 3)); addTo(y, mul(filt(rausch(n_(.02), 39), hp4(3000)), huelle(n_(.02), .0002, .006, 5)), 1.2); return saett(y, 2); },
  mortar: () => { const n = n_(.6), y = tiefSchlag(n, 120, 40, .03, .16); addTo(y, mul(filt(rausch(n, 40), lp4(1200)), huelle(n, .004, .09, 3)), .8); addTo(y, mul(filt(rausch(n_(.3), 41), lp4(450)), huelle(n_(.3), .004, .12, 3)), .6); return saett(y, 1.15); },
  explode: () => explosion(1.6, 42, 1),
  death: () => { const n = n_(.35), y = mul(sweepRausch(n, 43, 1800, 400, 1.5, .7), huelle(n, .004, .09, 3)); addTo(y, mul(filt(rausch(n, 44), lp4(700)), huelle(n, .006, .12, 3)), .6); addTo(y, tiefSchlag(n_(.15), 120, 60, .02, .06), .35); return y; },
  deathbig: () => { const n = n_(.6), y = F64(n); addTo(y, KLANG.death(), 1); addTo(y, explosion(.6, 45, .4), .6); return y; },
  bossdeath: () => { const y = explosion(3.2, 46, 2.2); addTo(y, explosion(2, 47, 1.4), .6, Math.floor(.35 * SR)); return y; },
  breach: () => { const n = n_(1.0), y = explosion(1.0, 48, .7); addTo(y, mul(filt(rausch(n, 49), band(200, 900)), huelle(n, .01, .3, 2)).map((v, i) => v * (1 + .5 * Math.tanh(3 * Math.sin(2 * PI * 55 * i / SR)))), .5); return saett(y, 1.3); },
  summon: () => { const n = n_(.8), y = mul(sweepRausch(n, 50, 200, 900, 3, 1.2), huelle(n, .15, .4, 2)); addTo(y, grains(n, 18, 51, { lo: 150, hi: 900, len: .03, pegel: .5 }), 1); return y; },
  boss: () => { const n = n_(2.6), r = filt(rausch(n, 52), lp4(180)), am = F64(n); for (let i = 0; i < n; i++) am[i] = .6 + .4 * Math.sin(2 * PI * 6 * i / SR); const y = mul(mul(r, am), huelle(n, .8, 1.4, 2)); addTo(y, explosion(1.5, 53, 1), .6, Math.floor(1.0 * SR)); return saett(y, 1.6); },
  nova: () => { const n = n_(2.0), y = mul(sweepRausch(n, 54, 150, 4000, 1.5, .5), huelle(n, .6, .1, 4)); addTo(y, explosion(1.4, 55, 1.2), 1, Math.floor(.62 * SR)); return y; },
  freeze: () => { const n = n_(1.4), y = grains(n, 50, 56, { lo: 2000, hi: 7000, len: .02, ende: 1, abfall: .8, pegel: .35 }); addTo(y, mul(sweepRausch(n, 57, 6000, 1500, 1, .8), huelle(n, .05, .8, 3)), .4); return y; },
  gameover: () => { const y = explosion(3.5, 58, 2); const n = y.length; addTo(y, mul(filt(rausch(n, 59), lp4(90)), huelle(n, .2, 2.5, 2)), .8); return y; },
  coin: () => { const n = n_(.1); return mul(filt(rausch(n, 60), [...band(2000, 6000), bq("lp", 6000)]), huelle(n, .003, .025, 4)); },
  // Gegnergeräusche (Owner 30.11.2026: 'gegner sfx fehlt'): nur Geräusch
  summen: () => { const n = n_(1.1), r = filt(rausch(n, 71), [...band(180, 2400), bq("lp", 2400)]), y = F64(n), z2 = zufall(72), fw = 150 + z2() * 60;
    for (let i = 0; i < n; i++) { const t = i / SR, am = .55 + .45 * Math.sin(2 * PI * (fw + 25 * Math.sin(t * 3)) * t); y[i] = r[i] * am * am * Math.sin(PI * i / n) ** 1.5; } return y; },
  krabbeln: () => { const n = n_(.7), y = grains(n, 22, 73, { lo: 200, hi: 1100, len: .035, abfall: 1, pegel: .8 }); return mul(filt(y, lp4(1300)), huelle(n, .08, .3, 2)); },
  biss: () => { const n = n_(.38), y = mul(filt(rausch(n, 74), [...band(500, 3200), bq("lp", 3200)]), huelle(n, .01, .12, 3)); addTo(y, grains(n, 9, 75, { lo: 300, hi: 1800, len: .03, abfall: 1, pegel: .7 }), 1); addTo(y, mul(filt(rausch(n, 76), lp4(400)), huelle(n, .006, .06, 3)), .5); return y; },
  treffer: () => { const n = n_(.16), y = mul(filt(rausch(n, 77), lp4(700)), huelle(n, .002, .05, 3)); addTo(y, tiefSchlag(n, 110, 55, .02, .06), .6); return y; },
  portal: () => { const n = n_(.9), y = mul(sweepRausch(n, 78, 160, 1400, 1.4, .7), huelle(n, .25, .4, 2)); addTo(y, mul(filt(rausch(n, 79), lp4(160)), huelle(n, .2, .5, 2)), .5); return y; },
  // Baugeräusche (Owner 30.11. abends): nur Geräusch, weiche Ansätze
  hammer: () => { const n = n_(.3), y = tiefSchlag(n, 150, 75, .01, .05); addTo(y, mul(filt(rausch(n_(.02), 81), [...band(1800, 6000), bq("lp", 6000)]), huelle(n_(.02), .0015, .008, 4)), .45);
    addTo(y, mul(filt(rausch(n, 82), band(260, 1300)), huelle(n, .002, .045, 3)), .8); return y; },
  ratsche: () => { const n = n_(.4), y = F64(n); for (let k = 0; k < 6; k++) addTo(y, mul(filt(rausch(n_(.025), 83 + k), [...band(1500, 5500), bq("lp", 5500)]), huelle(n_(.025), .0015, .007, 4)), .5 + k * .05, Math.floor(k * .045 * SR)); return y; },
  bohren: () => { const n = n_(.8), y = mul(sweepRausch(n, 90, 700, 1500, 2, 1), huelle(n, .06, .25, 2));
    for (let i = 0; i < n; i++) { const m = .6 + .4 * Math.sin(2 * PI * 41 * i / SR); y[i] *= m * m; } addTo(y, mul(filt(rausch(n, 91), lp4(260)), huelle(n, .06, .25, 2)), .35); return y; },
  schweissen: () => { const n = n_(.7), y = filt(grains(n, 55, 92, { lo: 2200, hi: 7000, len: .012, ende: 1, abfall: .9, pegel: .5 }), lp2(6500)); addTo(y, mul(filt(rausch(n, 93), band(1500, 7000)), huelle(n, .03, .3, 2)), .12); return y; },
  // Betriebsgeräusche je Turm (gelegentlich, leise; Owner: 'die türme müssen auch iwie geräusche machen')
  b_root: () => { const n = n_(.9), r = filt(rausch(n, 94), [...band(180, 900), bq("lp", 900)]), y = F64(n); for (let i = 0; i < n; i++) { const t = i / SR, k = Math.max(0, Math.sin(2 * PI * (14 + 6 * t) * t)) ** 4; y[i] = r[i] * k * Math.sin(PI * i / n); } return y; },
  b_flame: () => { const n = n_(1.2), y = mul(filt(rausch(n, 95), [...band(250, 2600), bq("lp", 2600)]), huelle(n, .15, .5, 2)); const r = rausch(n, 96); let f = 0; for (let i = 0; i < n; i++) { f += (r[i] - f) * .002; y[i] *= .7 + 3 * Math.abs(f); } addTo(y, mul(filt(rausch(n, 97), lp4(160)), huelle(n, .15, .5, 2)), .6); return y; },
  b_spore: () => { const n = n_(.9), y = F64(n), z2 = zufall(98); for (let k = 0; k < 9; k++) { const kk = n_(.05 + z2() * .05); addTo(y, mul(filt(rausch(kk, 99 + k), band(180 + z2() * 250, 700)), huelle(kk, .006, .03, 3)), .5 + z2() * .5, Math.floor(z2() * (n - kk))); } return y; },
  b_pulse: () => { const n = n_(1.0), r = filt(rausch(n, 110), [...band(300, 2200), bq("lp", 2200)]), y = F64(n); for (let i = 0; i < n; i++) { const am = .5 + .5 * Math.sin(2 * PI * 100 * i / SR); y[i] = r[i] * am * am * Math.sin(PI * i / n) ** 1.2; } return y; },
  b_mortar: () => { const n = n_(.7), y = grains(n, 7, 111, { lo: 400, hi: 2200, len: .02, ende: .8, abfall: 1, pegel: .7 }); addTo(y, tiefSchlag(n_(.15), 120, 70, .015, .05), .35, Math.floor(.4 * SR)); return y; },
  b_arc: () => { const n = n_(.6), y = filt(grains(n, 22, 112, { lo: 2000, hi: 7000, len: .012, ende: 1, abfall: 1, pegel: .6 }), lp2(6500)); addTo(y, mul(filt(rausch(n, 113), hp4(4000)), huelle(n, .02, .2, 2)), .08); return y; },
  teleport: () => { const n = n_(.7), y = mul(sweepRausch(n, 61, 4000, 200, 2, .7), huelle(n, .02, .3, 3)); addTo(y, tiefSchlag(n_(.2), 90, 40, .03, .08), .7, Math.floor(.3 * SR)); return y; }
};

export const KLANG_NAMEN = Object.keys(KLANG);

/** Alle Klänge rechnen: {name: Float32Array mono, normiert}. melde(anteil) für den Ladebalken. */
export async function klaengeRechnen(melde = () => {}) {
  const aus = {};
  const namen = Object.keys(KLANG);
  const raum = raumIr(5151, 1.0, .85, .8, .7, 8, 6);   // kürzer, Höhen bleiben (vorher dunkle Fahne)
  for (let i = 0; i < namen.length; i++) {
    const y = KLANG[namen[i]]();
    const ein = Math.floor(.0015 * SR);
    for (let k = 0; k < ein && k < y.length; k++) y[k] *= k / ein;
    const aus_ = Math.floor(.01 * SR);
    for (let k = 0; k < aus_; k++) y[y.length - 1 - k] *= k / aus_;
    aus[namen[i]] = veredeln(namen[i], norm(y, .9), raum, i);
    melde((i + 1) / namen.length);
    if (i % 2 === 1) await PZ();
  }
  return aus;
}

// -- Veredelung (Owner 29.11.2026 21:1x: 'klingen teilweise stumpf monolog ohne atmosphäre') -------------------------------------------------------------
// Je Klang: Schichten (Tiefbass-Schlag und Luft) nach Art, Stereo-Breite über zwei verschieden verzögerte und gefilterte Kopien (Haas 0,3-1,1 ms,
// leichte Verstimmung über Neuabtastung), eingerechneter Raum aus der Stereo-Impulsantwort des Zenith-Synths. Ergebnis [L, R] Float32.
const ART = {
  wucht: ["explode", "bossdeath", "boss", "mortar", "breach", "gameover", "nova", "deathbig", "build"],
  luft: ["pulse", "arc", "freeze"],
  raum: { explode: .32, bossdeath: .45, boss: .4, nova: .4, freeze: .45, victory: .4, chapter: .42, upgrade: .3, wave: .32, breach: .25, gameover: .5,
    mortar: .14, flamehit: .14, death: .1, deathbig: .16, root: .1, spore: .12, pulse: .1, pulsecrit: .14, arc: .12, flame: .1, build: .22, sell: .2, summon: .35, teleport: .4, summen: .15, krabbeln: .1, biss: .15, treffer: .1, portal: .35, hammer: .12, ratsche: .1, bohren: .1, schweissen: .08, b_root: .1, b_flame: .1, b_spore: .1, b_pulse: .08, b_mortar: .1, b_arc: .08, denied: .1, click: .08, coin: .2 }
};
function verstimmt(x, faktor) { const n = Math.floor(x.length / faktor), y = F64(n); for (let i = 0; i < n; i++) { const t = i * faktor, k = Math.floor(t), f = t - k; y[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; } return y; }
function veredeln(name, y, raum, saat) {
  const n0 = y.length;
  let m = Float64Array.from(y);
  if (ART.wucht.includes(name)) {
    const k = Math.min(n0, n_(.35)), sub = gleit((t) => 52 + 40 * Math.exp(-t / .05), k);
    for (let i = 0; i < k; i++) sub[i] *= Math.exp(-i / SR / .12) * Math.min(1, i / (.002 * SR));
    m = saett(addTo(m, sub, .55), 1.3);
  }
  if (ART.luft.includes(name)) {
    const luft = mul(filt(rausch(n0, 900 + saat), hp4(7000)), huelle(n0, .002, Math.min(.25, n0 / SR * .6), 3));
    addTo(m, luft, .12);
  }
  // Stereo: links/rechts unterschiedlich verzögert, leicht verstimmt, Höhen verschieden gedämpft
  // ohne Kurzverzögerung/Verstimmung (die ergab Kammfilter = blechern, Owner 30.11. abends): trocken mittig, Breite über späte, gedämpfte Kopien und Raum
  const d1 = Math.floor((.013 + (saat % 5) * .0011) * SR), d2 = Math.floor((.021 + (saat % 3) * .0013) * SR);
  const nn = n0 + Math.floor(.4 * SR);
  const L = F64(nn), R = F64(nn);
  for (let i = 0; i < n0; i++) { L[i] += m[i] * .9; R[i] += m[i] * .9; }
  const weich = filt(m, lp2(11000));
  addTo(L, weich, .12, d1); addTo(R, weich, .12, d2);
  // Raum
  const nass = ART.raum[name] ?? .15;
  if (nass > 0) {
    const mono = F64(nn); for (let i = 0; i < nn; i++) mono[i] = (L[i] + R[i]) * .5;
    const lang = nn + raum[0].length;
    const [rl, rr] = faltung2(mono, raum, lang);
    const LL = F64(lang), RR = F64(lang);
    LL.set(L); RR.set(R);
    const g = nass * .9 / (absmax(rl, rr) + 1e-9) * absmax(L, R);
    for (let i = 0; i < lang; i++) { LL[i] += rl[i] * g; RR[i] += rr[i] * g; }
    // Ende kürzen, wo der Hall unter -60 dB fällt
    let ende = lang; const schw = absmax(LL, RR) * .001;
    while (ende > nn && Math.abs(LL[ende - 1]) < schw && Math.abs(RR[ende - 1]) < schw) ende--;
    const pk = .92 / (absmax(LL.subarray(0, ende), RR.subarray(0, ende)) + 1e-9);
    return [Float32Array.from(LL.subarray(0, ende), (v) => v * pk), Float32Array.from(RR.subarray(0, ende), (v) => v * pk)];
  }
  const pk = .92 / (absmax(L, R) + 1e-9);
  return [Float32Array.from(L, (v) => v * pk), Float32Array.from(R, (v) => v * pk)];
}

// -- Atmosphäre je Kapitelthema (Stereo-Schleife 24 s, nahtlos) -----------------------------------------------------------------------------------------
export const ATMO_S = 24;
export async function atmosphaereRechnen(themaVoll, melde = () => {}) {
  const [thema, wetter] = String(themaVoll).split(":");
  const n = ATMO_S * SR, z = zufall(themaVoll.length * 977 + thema.charCodeAt(0));
  const L = F64(n + 4 * SR), R = F64(n + 4 * SR);
  const lfo = (f, ph) => { const y = F64(n); for (let i = 0; i < n; i++) y[i] = .5 + .5 * Math.sin(2 * PI * f * i / SR + ph); return y; };
  // Wind: zwei unabhängige gefilterte Rauschbänder, langsam moduliert (Stereo)
  const wind = (lo, hi, pegel) => {
    for (const [K, s] of [[L, 1], [R, 2]]) {
      const w = filt(rausch(n, 40 + s + thema.length), band(lo, hi)), m = lfo(.05 + s * .013, s * 2.1), m2 = lfo(.11, s);
      for (let i = 0; i < n; i++) K[i] += w[i] * pegel * (.35 + .65 * m[i] * m2[i]);
    }
  };
  const ereignisse = (anzahl, bauen) => { for (let k = 0; k < anzahl; k++) { const t0 = Math.floor(z() * n), [x, pan] = bauen(k); const lp = Math.cos((pan + 1) * PI / 4), rp = Math.sin((pan + 1) * PI / 4); addTo(L, x, lp, t0); addTo(R, x, rp, t0); } };
  const zirpen = (anzahl, f0, pegel) => ereignisse(anzahl, () => { const k = n_(.5 + z() * .6), y = F64(k), f = f0 * (1 + z() * .5), rate = 18 + z() * 20; for (let i = 0; i < k; i++) { const t = i / SR; y[i] = Math.sin(2 * PI * f * t) * Math.max(0, Math.sin(2 * PI * rate * t)) ** 6 * Math.sin(PI * i / k) * pegel; } return [y, z() * 2 - 1]; });
  const voegel = (anzahl, pegel) => ereignisse(anzahl, () => { const k = n_(.35), f0 = 2200 + z() * 1800; const y = gleit((t) => f0 * (1 + .25 * Math.sin(t * 40)) * (1 - t * .6), k); mul(y, huelle(k, .02, .25, 3)); return [mul(y, pegel), z() * 1.6 - .8]; });
  const blubbern = (anzahl, f0, pegel) => ereignisse(anzahl, () => { const k = n_(.12 + z() * .1), f = f0 * (1 + z()); const y = gleit((t) => f * (1 + t * 6), k); mul(y, huelle(k, .005, .08, 3)); return [mul(y, pegel), z() * 2 - 1]; });
  const klingen = (anzahl, pegel) => ereignisse(anzahl, () => { const k = n_(1.8); return [mul(ping(hz(72 + Math.floor(z() * 12)), k, 1.2, Zf(Math.floor(z() * 1e6)), [1, 2.76, 5.4]), pegel), z() * 2 - 1]; });
  const brummen = (f, pegel) => { for (const [K, d] of [[L, -.07], [R, .07]]) { const y = saege(f * 2 ** (d / 12), n, [0, .1]), g = filt(y, lp4(220)), m = lfo(.07, d * 9); for (let i = 0; i < n; i++) K[i] += g[i] * pegel * (.6 + .4 * m[i]); } };
  // nur Geräusche (Owner 29.11.2026 21:2x: kein Vogelgezwitscher, kein Pfeifen, kein Klingeln)
  const rascheln = (anzahl, pegel) => ereignisse(anzahl, () => { const k = n_(.8 + z() * 1.2); return [mul(mul(filt(rausch(k, Math.floor(z() * 1e9)), [...band(1200, 5000), bq("lp", 5000)]), huelle(k, .3, .5, 2)), pegel * 1.4), z() * 2 - 1]; });
  const grollen = (pegel) => { for (const [K, s2] of [[L, 3], [R, 4]]) { const g = filt(rausch(n, 70 + s2), lp4(120)), m = lfo(.03 + s2 * .007, s2); for (let i = 0; i < n; i++) K[i] += g[i] * pegel * (.5 + .5 * m[i]); } };
  const wasserlauf = (pegel) => { for (const [K, s2] of [[L, 5], [R, 6]]) { const g = filt(rausch(n, 80 + s2), [...band(220, 1300), bq("lp", 1300)]), m = lfo(.7 + s2 * .13, s2), m2 = lfo(2.3, s2 * 3); for (let i = 0; i < n; i++) K[i] += g[i] * pegel * 1.3 * (.4 + .4 * m[i] + .2 * m2[i]); } };   // Wasserlauf leiser, dumpfer (Owner 30.11.: Rauschen zu dominant)
  const blasen = (anzahl, pegel) => ereignisse(anzahl, () => { const k = n_(.15 + z() * .2); return [mul(mul(filt(rausch(k, Math.floor(z() * 1e9)), lp4(350 + z() * 300)), huelle(k, .01, .08, 3)), pegel), z() * 2 - 1]; });
  const T = thema;
  // Regen (Owner 30.11.2026: Wetter): breites Rauschen, weiche Tropfen (Anstieg >= 4 ms, kein Knacksen); Gewitter zusätzlich tiefes Donnergrollen
  if (wetter === "regen" || wetter === "gewitter") {
    for (const [K, s2] of [[L, 11], [R, 12]]) { const g = filt(rausch(n, 120 + s2), [...band(700, 8000), bq("lp", 8000)]), m = lfo(.13 + s2 * .01, s2); for (let i = 0; i < n; i++) K[i] += g[i] * (wetter === "gewitter" ? .11 : .075) * (.8 + .2 * m[i]); await PZ(); }
    await PZ();
    ereignisse(900, () => { const k = n_(.03 + z() * .03); return [mul(mul(filt(rausch(k, Math.floor(z() * 1e9)), band(1800, 6500)), huelle(k, .004, .02, 3)), .05 + z() * .05), z() * 2 - 1]; });
    if (wetter === "gewitter") { grollen(.09); ereignisse(3, () => { const k = n_(5 + z() * 3); return [mul(mul(filt(rausch(k, Math.floor(z() * 1e9)), lp4(110 + z() * 60)), huelle(k, .25, 4, 2)), .5), z() * 2 - 1]; }); }
  }
  await PZ();
  // Wind ganz zart, kräftig nur bei Sturm (Owner 30.11. 17:40); Wasser im Bett leise, der Wasserfall hat eine eigene Quelle
  const wf = wetter === "gewitter" || wetter === "staub" || wetter === "sturm" ? 1.6 : .22, rf = wf > 1 ? 1 : .45;   // rf: Rascheln (Böen-Wusch) ebenso leise
  if (["chlorophyll", "umbra", "apex", "neon"].includes(T)) { wind(200, 1800, .042 * wf); rascheln(26, .05 * rf); grollen(.02); if (T !== "apex") wasserlauf(.006); }
  else if (["ember", "char", "molten"].includes(T)) { wind(70, 700, .05 * wf); grollen(.07); blasen(70, .07); rascheln(14, .035 * rf); }
  else if (["glass", "singularity"].includes(T)) { wind(300, 3500, .032 * wf); wasserlauf(.008); grollen(.03); }
  else { wind(120, 1400, .042 * wf); grollen(.05); rascheln(12, .03 * rf); }
  melde(.5); await PZ();
  await PZ();
  const raum = raumIr(777, 3.2, 3, 2.4, 1.4, 6, 30);
  const mono = F64(n); for (let i = 0; i < n; i++) mono[i] = (L[i] + R[i]) * .5;
  await PZ();
  const [rl, rr] = faltung2(mono, raum, n + raum[0].length);
  await PZ();
  for (let i = 0; i < rl.length && i < L.length; i++) { L[i] += rl[i] * .25; R[i] += rr[i] * .25; }
  // nahtlos: die ersten 2 s mit dem Stück nach dem Schleifenende überblenden (Sprung an der Naht wie bei fortlaufendem Signal)
  const X = 2 * SR, ueber = (c) => { const o = c.slice(0, n); for (let i = 0; i < X; i++) { const w = Math.sin(PI / 2 * i / X); o[i] = c[i] * w + c[n + i] * Math.cos(PI / 2 * i / X); } return o; };
  const aus = [ueber(L), ueber(R)];
  const spitze = absmax(...aus), pk = Math.min(ATMO_G, .5 / (spitze + 1e-9));   // fester Pegel, nur gegen Übersteuern begrenzt
  melde(1);
  const erg = aus.map((c) => Float32Array.from(c, (v) => v * pk));
  erg.spitze = spitze;
  return erg;
}
export const ATMO_G = 5;

// -- Wasserfall (Owner 30.11.2026: 'der wasserfall ist zu leise'): Stereo-Schleife 12 s -- breites Tosen, tiefes Rumpeln, dichte weiche Spritzer --------------
export async function wasserfallRechnen() {
  const S_ = 12, n = S_ * SR, z = zufall(4711), L = F64(n + 2 * SR), R = F64(n + 2 * SR), m = n + 2 * SR;
  const lfo = (f, ph) => { const y = F64(m); for (let i = 0; i < m; i++) y[i] = .5 + .5 * Math.sin(2 * PI * f * i / SR + ph); return y; };
  for (const [K, s] of [[L, 1], [R, 2]]) {
    const tosen = filt(rausch(m, 300 + s), [...band(180, 6500), bq("lp", 6500)]), tief = filt(rausch(m, 310 + s), lp4(160));
    const a = lfo(.37 + s * .05, s), b = lfo(1.9 + s * .3, s * 2), c = lfo(.11, s * 3);
    for (let i = 0; i < m; i++) K[i] += tosen[i] * .5 * (.75 + .15 * a[i] + .1 * b[i]) + tief[i] * .9 * (.8 + .2 * c[i]);
    await PZ();
  }
  for (let k = 0; k < 2600; k++) {   // Spritzer: weich angesetzt (>= 4 ms), kein Knacksen
    const kk = n_(.02 + z() * .05), t0 = Math.floor(z() * n), pan = z() * 2 - 1;
    const x = mul(filt(rausch(kk, Math.floor(z() * 1e9)), band(1500 + z() * 2500, 8000)), huelle(kk, .004, .03, 3));
    addTo(L, x, (.03 + z() * .04) * Math.cos((pan + 1) * PI / 4), t0); addTo(R, x, (.03 + z() * .04) * Math.sin((pan + 1) * PI / 4), t0);
  }
  await PZ();
  const X = 2 * SR, ueber = (c) => { const o = c.slice(0, n); for (let i = 0; i < X; i++) o[i] = c[i] * Math.sin(PI / 2 * i / X) + c[n + i] * Math.cos(PI / 2 * i / X); return o; };
  const aus = [ueber(L), ueber(R)], pk = .5 / (absmax(...aus) + 1e-9);
  return aus.map((c) => Float32Array.from(c, (v) => v * pk));
}

// -- Musik ---------------------------------------------------------------------------------------------------------------------------------------------
export const BPM = 112;
const SCHLAG = 60 / BPM, TAKT = 4 * SCHLAG, TAKTE = 8;
export const LOOP_S = TAKT * TAKTE;
// Akkorde (MIDI-Grundton, Intervalle)
const AK = { Am: [57, [0, 3, 7]], F: [53, [0, 4, 7]], C: [48, [0, 4, 7, 12]], G: [55, [0, 4, 7]], Dm: [50, [0, 3, 7]], E: [52, [0, 4, 7]], Em: [52, [0, 3, 7]], Bb: [58, [0, 4, 7]] };
const STIMMUNG = {
  ruhe:  { folge: ["Am", "Am", "F", "F", "C", "C", "G", "E"], pad: .55, arp: .35, bass: .45, hell: 1600 },
  kampf: { folge: ["Am", "Am", "F", "G", "Am", "Am", "Dm", "E"], pad: .4, arp: .45, bass: .8, hell: 2400 },
  boss:  { folge: ["Dm", "Dm", "Bb", "Bb", "Am", "Am", "E", "E"], pad: .5, arp: .3, bass: 1.0, hell: 1300 }
};

function padSpur(st, n, saat) {
  const y = F64(n), z = zufall(saat);
  for (let t = 0; t < TAKTE; t++) {
    const [g, iv] = AK[st.folge[t]], a = Math.floor(t * TAKT * SR), m = Math.floor(TAKT * SR) + Math.floor(.4 * SR);
    const blk = F64(m);
    for (const i of iv) for (const d of [-.11, 0, .09]) {
      const f = hz(g + i - 12) * 2 ** (d / 12), ph = z();
      for (let k = 0; k < m; k++) blk[k] += 2 * ((ph + k * f / SR) % 1) - 1;
    }
    for (let k = 0; k < m; k++) { const tt = k / SR; blk[k] *= Math.min(1, tt / .35) * Math.min(1, (m - k) / SR / .4); }
    addTo(y, filt(blk, lp4(st.hell)), 1 / (iv.length * 3), a);
  }
  // Ende in den Anfang falten (nahtlose Schleife)
  return schleife(y, n);
}
function schleife(y, n) { const o = F64(n); for (let i = 0; i < y.length; i++) o[i % n] += y[i]; return o; }

function arpSpur(st, n, saat, sechzehntel) {
  const y = F64(n + SR), z = Zf(saat), schritt = SCHLAG / (sechzehntel ? 4 : 2);
  const muster = [0, 1, 2, 1, 3, 2, 1, 2];
  let j = 0;
  for (let tz = 0; tz < LOOP_S - 1e-6; tz += schritt, j++) {
    const t = Math.floor(tz / TAKT), [g, iv] = AK[st.folge[t]];
    const ton = g + iv[muster[j % muster.length] % iv.length] + (j % 16 >= 8 ? 12 : 0);
    const k = n_(.32), p = ping(hz(ton), k, .22, z, [1, 2, 3.01, 4.2], .001);
    addTo(y, mul(p, huelle(k, .001, .2)), j % 4 === 0 ? 1 : .7, Math.floor(tz * SR));
  }
  return schleife(y, n);
}

function bassSpur(st, n, art) {
  const y = F64(n + SR);
  // 808: Sinus mit Tonhöhenfall und Sättigung; Muster je Stimmung (Achtelraster)
  const muster = art === "ruhe" ? [1, 0, 0, 0, 0, 0, 1, 0] : art === "kampf" ? [1, 0, 0, 1, 0, 0, 1, 0] : [1, 0, 1, 0, 0, 1, 1, 0];
  for (let t = 0; t < TAKTE; t++) {
    const [g] = AK[st.folge[t]];
    for (let s = 0; s < 8; s++) {
      if (!muster[s]) continue;
      const tz = t * TAKT + s * SCHLAG / 2, lang = art === "ruhe" ? SCHLAG * 1.5 : SCHLAG * .9, k = n_(lang);
      const f0 = hz(g - 24), b = gleit((x) => f0 * (1 + 1.2 * Math.exp(-x / .025)), k);
      for (let i = 0; i < k; i++) b[i] *= Math.min(1, i / (.004 * SR)) * Math.exp(-i / SR / (lang * .55));
      addTo(y, saett(b, art === "boss" ? 2.6 : 1.8), 1, Math.floor(tz * SR));
    }
  }
  return filt(schleife(y, n), lp2(art === "boss" ? 900 : 600));
}

function trommelSpur(art, n) {
  const y = F64(n + SR);
  const cache = {};
  const hol = (typ, v, kick) => (cache[typ + v] ||= schablone(TYP[typ], 500 + v * 7 + typ.length, kick));
  const setz = (typ, tz, g, v = 0, kick = null) => addTo(y, hol(typ, v, kick), g, Math.floor(tz * SR));   // schablone() ist schon ohne Vorlauf (out = y.slice(256)); -256 schnitt den ersten Kick der Schleife an (Naht)
  for (let t = 0; t < TAKTE; t++) {
    for (let s = 0; s < 16; s++) {
      const tz = t * TAKT + s * SCHLAG / 4, v = s % 4;
      if (art === "ruhe") {
        if (s === 0 || s === 10) setz("kick", tz, .7, 0, KICK);
        if (s % 4 === 2) setz("hat", tz, .18, v);
        if (s === 12) setz("clap", tz, .25, 1);
      } else {
        if (s % 4 === 0 || (art === "boss" && s === 14)) setz("kick", tz, 1, 0, KICK);
        if (s === 4 || s === 12) setz("snare", tz, .75, t % 2);
        if (art === "kampf" ? s % 2 === 1 : true) setz("hat", tz, s % 4 === 2 ? .35 : .2, v);
        if (s === 14 && t % 2 === 1) setz("ohat", tz, .3, 0);
        if (art === "boss" && t % 4 === 3 && s >= 12) setz("tom", tz, .55, s, TOMK);
        if (t === TAKTE - 1 && s >= 12 && art === "kampf") setz("snare", tz, .4 + (s - 12) * .1, s);
      }
    }
  }
  return schleife(y, n);
}

/** Musik rechnen: {ruhe: {harmonie: [L,R], trommeln: [L,R]}, kampf: …, boss: …} als Float32. */
export async function musikRechnen(melde = () => {}) {
  const n = Math.round(LOOP_S * SR);
  const ir = raumIr(9001, 2.6, 2.4, 2.0, 1.2, 6, 20);
  const aus = {};
  const arten = Object.keys(STIMMUNG);
  let schritt = 0;
  const gesamt = arten.length * 5;
  const m = async () => { schritt++; melde(schritt / gesamt); await PZ(); };
  for (const art of arten) {
    const st = STIMMUNG[art];
    const pad = padSpur(st, n, 100 + art.length); await m();
    const arp = arpSpur(st, n, 200 + art.length, art !== "ruhe"); await m();
    const bass = bassSpur(st, n, art); await m();
    // Harmonie: Pad und Arp in den Raum (Faltung, Schleife: Hallfahne in den Anfang gefaltet), Bass trocken in der Mitte
    const nassIn = F64(n);
    addTo(nassIn, pad, st.pad * .8); addTo(nassIn, arp, st.arp);
    const nass = faltung2(nassIn, ir, n + ir[0].length).map((c) => schleife(c, n));
    const L = F64(n), R = F64(n);
    for (let i = 0; i < n; i++) {
      const p = pad[i] * st.pad, a = arp[i] * st.arp, b = bass[i] * st.bass;
      const pan = Math.sin(2 * PI * i / n * 4) * .25;
      L[i] = p * .8 + a * (.7 - pan) + b + nass[0][i] * .35;
      R[i] = p * .8 + a * (.7 + pan) + b + nass[1][i] * .35;
    }
    await m();
    const tr = trommelSpur(art, n);
    const trN = faltung2(Float64Array.from(tr, (v) => v * .2), ir, n + ir[0].length).map((c) => schleife(c, n));
    const TL = F64(n), TR = F64(n);
    for (let i = 0; i < n; i++) { TL[i] = tr[i] + trN[0][i]; TR[i] = tr[i] + trN[1][i]; }
    // Pegel: Summe beider Spuren unter -1 dBFS (Begrenzer des Zenith-Synths), dann gemeinsam skaliert
    const SL = F64(n), SR_ = F64(n);
    for (let i = 0; i < n; i++) { SL[i] = L[i] + TL[i]; SR_[i] = R[i] + TR[i]; }
    const pk = Math.max(absmax(SL, SR_), 1e-9), g0 = .8 / pk;
    const gl = begrenzer(SL.map((v) => v * g0), SR_.map((v) => v * g0), -1.5, 5, 120);
    const f32 = (x) => Float32Array.from(x, (v, i) => v * g0 * gl[i]);
    aus[art] = { harmonie: [f32(L), f32(R)], trommeln: [f32(TL), f32(TR)] };
    await m();
  }
  return aus;
}
