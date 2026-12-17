/* InfernoHarvest TD -- Wiedergabe: Klänge und Musik aus zsynth.js als AudioBuffer. Kette: Klänge -> Panorama (nach Kartenposition) -> SFX-Pegel
   + Hallweg (Faltung mit der Raum-Impulsantwort des Zenith-Synths) -> Summe -> Kompressor/Begrenzer -> Ausgang. Musik: sechs Schleifen
   (Ruhe/Kampf/Boss je Harmonie und Schlagzeug) laufen synchron, die Stimmung wechselt nur über Pegelrampen.
   Fehler 2.8.0: Töne über setTimeout, keine Stimmenbegrenzung (Übersteuerung bei vielen Treffern), Musik war ein Dauerbrummen aus drei Oszillatoren. */
import { S } from "../state.js";
import { klaengeRechnen, musikRechnen, atmosphaereRechnen, wasserfallRechnen } from "./zsynth.js";
import { DSP } from "./quellton.js";

const GRENZE = { hammer: 2, ratsche: 1, bohren: 1, schweissen: 1, b_root: 2, b_flame: 2, b_spore: 2, b_pulse: 2, b_mortar: 2, b_arc: 2, summen: 3, krabbeln: 3, biss: 3, treffer: 3, portal: 2, death: 6, root: 3, pulse: 4, pulsecrit: 3, flame: 3, flamehit: 3, spore: 3, arc: 3, mortar: 3, explode: 4, hit: 4, coin: 3, deathbig: 4, click: 2 };
const ABSTAND = { hammer: .14, ratsche: .3, bohren: .5, schweissen: .5, b_root: .5, b_flame: .5, b_spore: .5, b_pulse: .5, b_mortar: .5, b_arc: .5, summen: .35, krabbeln: .25, biss: .12, treffer: .06, portal: .3, death: .03, root: .05, pulse: .04, flame: .06, spore: .06, arc: .06, explode: .05, flamehit: .05, mortar: .08, deathbig: .05, pulsecrit: .05 };
const PEGEL = { hammer: .42, ratsche: .32, bohren: .3, schweissen: .26, b_root: .28, b_flame: .3, b_spore: .26, b_pulse: .22, b_mortar: .3, b_arc: .22, summen: .32, krabbeln: .3, biss: .45, treffer: .3, portal: .45, death: .5, deathbig: .65, root: .45, pulse: .38, pulsecrit: .5, flame: .5, flamehit: .5, spore: .45, arc: .5, mortar: .7, explode: .85, click: .5, coin: .35,
  denied: .6, build: .8, upgrade: .75, sell: .65, wave: .8, chapter: .85, victory: .9, bossdeath: 1, breach: .85, summon: .6, boss: .95, nova: 1, freeze: .8, gameover: .9 };
const HALL = { explode: .35, bossdeath: .5, boss: .45, chapter: .45, victory: .5, nova: .4, freeze: .5, gameover: .55, upgrade: .3, wave: .3, breach: .25 };

export const AudioBus = {
  ctx: null, master: null, sfxGain: null, musicGain: null, hallIn: null,
  puffer: {}, spielend: {}, zuletzt: {}, musik: null, stimmung: "ruhe", bereit: false, rechnet: false,

  /** Klänge und Musik rechnen (beim Laden, mit Fortschritt). Braucht keinen AudioContext. */
  async vorbereiten(melde = () => {}) {
    this.rechnet = true;
    this.roh = await klaengeRechnen((a) => melde(a * .3, "Kai-Synth: Klänge"));
    this.musikRoh = await musikRechnen((a) => melde(.3 + a * .7, "Kai-Synth: Musik"));
    this.irRoh = DSP.raumIr(4711, 1.8, 1.6, 1.3, .8, 6, 12);
    this.rechnet = false;
  },

  /** AudioContext erst nach einer Nutzergeste. */
  ensure() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!this.ctx) {
      this.ctx = new AC({ sampleRate: 48000 });
      const c = this.ctx;
      const komp = c.createDynamicsCompressor();
      komp.threshold.value = -10; komp.knee.value = 6; komp.ratio.value = 8; komp.attack.value = .003; komp.release.value = .18;
      this.master = c.createGain(); this.master.gain.value = .75;
      // harter Begrenzer hinter dem Kompressor: viele gleichzeitige Treffer übersteuern nicht (Owner: 'viel knacksen')
      const grenze = c.createDynamicsCompressor();
      grenze.threshold.value = -4; grenze.knee.value = 0; grenze.ratio.value = 20; grenze.attack.value = .001; grenze.release.value = .1;
      this.master.connect(komp); komp.connect(grenze); grenze.connect(c.destination);
      this.sfxGain = c.createGain(); this.sfxGain.connect(this.master);
      this.musicGain = c.createGain(); this.musicGain.connect(this.master);
      this.hallIn = c.createGain(); this.hallIn.gain.value = .5;
      this.syncGains();
      S.audioReady = true;
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    if (!this.bereit && this.roh && this.musikRoh) this._puffern();
    return true;
  },

  _puffer(daten, kanaele = 1) {
    const c = this.ctx, n = (kanaele === 1 ? daten : daten[0]).length;
    const b = c.createBuffer(kanaele, n, 48000);
    if (kanaele === 1) b.copyToChannel(daten, 0); else { b.copyToChannel(daten[0], 0); b.copyToChannel(daten[1], 1); }
    return b;
  },

  _puffern() {
    const c = this.ctx;
    for (const [k, v] of Object.entries(this.roh)) this.puffer[k] = this._puffer(v, 2);
    this.atmoGain = c.createGain(); this.atmoGain.gain.value = 0; this.atmoGain.connect(this.master);
    if (this.atmoWunsch) this.atmosphaere(this.atmoWunsch);
    const conv = c.createConvolver();
    conv.normalize = true;
    conv.buffer = this._puffer([Float32Array.from(this.irRoh[0]), Float32Array.from(this.irRoh[1])], 2);
    this.hallIn.connect(conv); conv.connect(this.sfxGain);
    // Musik: alle sechs Schleifen zugleich starten
    const t0 = c.currentTime + .1;
    this.musik = {};
    for (const [art, sp] of Object.entries(this.musikRoh)) {
      this.musik[art] = {};
      for (const spur of ["harmonie", "trommeln"]) {
        const src = c.createBufferSource();
        src.buffer = this._puffer(sp[spur], 2);
        src.loop = true;
        const g = c.createGain();
        g.gain.value = 0;
        src.connect(g); g.connect(this.musicGain);
        src.start(t0);
        this.musik[art][spur] = g;
      }
    }
    this.bereit = true;
    this.musicMood(this.stimmung, true);
  },

  syncGains() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(S.sfxEnabled ? S.sfxVol : 0, t, .03);
    this.musicGain.gain.setTargetAtTime(S.musicEnabled ? S.musicVol * .8 : 0, t, .15);
    if (this.atmoGain) this.atmoGain.gain.setTargetAtTime(S.sfxEnabled ? S.sfxVol * .45 : 0, t, .3);   // Klangbett -6 dB (Owner 30.11.: Wasser/Wind zu laut)
  },
  toggleMusic() { S.musicEnabled = !S.musicEnabled; this.ensure(); this.syncGains(); },
  toggleSfx() { S.sfxEnabled = !S.sfxEnabled; this.ensure(); this.syncGains(); if (S.sfxEnabled) this.sfx("click"); },

  /** Stimmung: 'ruhe' (Menü, Bauphase), 'kampf' (Welle), 'boss' (Bosswelle), 'stille', 'gameover'. */
  musicMood(st, sofort = false) {
    this.stimmung = st;
    if (!this.bereit) return;
    const t = this.ctx.currentTime, tau = sofort ? .05 : 1.2;
    const ziel = {
      ruhe: { ruhe: [1, .55] }, kampf: { kampf: [1, 1] }, boss: { boss: [1, 1] }, stille: {}, gameover: { ruhe: [.6, 0] }
    }[st] || {};
    for (const [art, sp] of Object.entries(this.musik)) {
      const [h, d] = ziel[art] || [0, 0];
      sp.harmonie.gain.setTargetAtTime(h, t, tau);
      sp.trommeln.gain.setTargetAtTime(d, t, tau);
    }
  },

  /** Atmosphäre des Kapitelthemas (Wind, Tiere, Lava, Klingen …), überblendet; einmal je Thema gerechnet. */
  atmoCache: {},
  // Wasserfall: eigene Schleife, Pegel und Richtung setzt die Szene je Bild (0 = aus)
  fallQuelle: null, fallDaten: null,
  async wasserfallStarten() {
    if (!this.bereit || this.fallQuelle || this.fallStartet) return;
    this.fallStartet = true;
    const daten = await (this.fallDaten || (this.fallDaten = wasserfallRechnen()));
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this._puffer(daten, 2); src.loop = true;
    const g = c.createGain(); g.gain.value = 0;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) { src.connect(p); p.connect(g); } else src.connect(g);
    g.connect(this.atmoGain); src.start();
    this.fallQuelle = { src, g, p };
  },
  wasserfallPegel(v, pan = 0) {
    if (!this.bereit) return;
    if (!this.fallQuelle) { if (v > .01) this.wasserfallStarten(); return; }
    const t = this.ctx.currentTime;
    this.fallQuelle.g.gain.setTargetAtTime(v, t, .3);
    if (this.fallQuelle.p) this.fallQuelle.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, .3);
  },
  /** Zwischen den Wellen vorrechnen (Wetter-Klangbetten), damit der Wechsel in der Welle nicht stockt. */
  atmoVorrechnen(thema) { if (this.bereit && !this.atmoCache[thema]) this.atmoCache[thema] = atmosphaereRechnen(thema); },
  async atmosphaere(thema) {
    this.atmoWunsch = thema;
    if (!this.bereit || this.atmoThema === thema) return;
    this.atmoThema = thema;
    const daten = await (this.atmoCache[thema] || (this.atmoCache[thema] = atmosphaereRechnen(thema)));
    if (this.atmoThema !== thema) return;
    const c = this.ctx, t = c.currentTime;
    if (this.atmoQuelle) { const alt = this.atmoQuelle; alt.g.gain.setTargetAtTime(0, t, .8); setTimeout(() => { try { alt.src.stop(); } catch { /* schon beendet */ } }, 5000); }
    const src = c.createBufferSource(); src.buffer = this._puffer(daten, 2); src.loop = true;
    const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, t, 1.2);
    src.connect(g); g.connect(this.atmoGain); src.start(t);
    this.atmoQuelle = { src, g };
    this.syncGains();
  },

  /** Ort eines Klangs relativ zur Kamera: {pan, gain, lp}; wird von game.js gesetzt (Projektion der 3D-Szene). */
  ort: null,

  /** Klang abspielen; x, y: Kartenposition (Panorama, Entfernung, Höhendämpfung). */
  sfx(name, x = 640, y = null) {
    if (!S.sfxEnabled || !this.ensure() || !this.bereit) return;
    const b = this.puffer[name];
    if (!b) return;
    const c = this.ctx, t = c.currentTime;
    if ((this.spielend[name] || 0) >= (GRENZE[name] || 6)) return;
    if (t - (this.zuletzt[name] || 0) < (ABSTAND[name] || 0)) return;
    this.zuletzt[name] = t;
    this.spielend[name] = (this.spielend[name] || 0) + 1;
    const src = c.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = 1 + (Math.random() - .5) * (["death", "root", "pulse", "spore", "flame", "arc", "flamehit"].includes(name) ? .14 : .03);
    const g = c.createGain();
    g.gain.value = PEGEL[name] ?? .6;
    const o = y !== null && this.ort ? this.ort(x, y) : { pan: Math.max(-1, Math.min(1, (x - 640) / 760)) * .6, gain: 1, lp: 20000 };
    if (o.gain < .03) { this.spielend[name]--; return; }
    g.gain.value *= o.gain;
    let kette = src;
    if (o.lp < 16000) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = o.lp; kette.connect(f); kette = f; }
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) { p.pan.value = o.pan; kette.connect(p); p.connect(g); } else kette.connect(g);
    g.connect(this.sfxGain);
    if (HALL[name]) { const h = c.createGain(); h.gain.value = HALL[name]; g.connect(h); h.connect(this.hallIn); }
    src.onended = () => { this.spielend[name]--; };
    src.start(t);
  },

  tick() {}
};
