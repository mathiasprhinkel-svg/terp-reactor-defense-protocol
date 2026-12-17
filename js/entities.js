import { S } from "./state.js";
import { SIGNALS, ENEMY, FEINDE, chapterForWave } from "./config.js";
import { AudioBus } from "./audio/bus.js";
import { Beam, burst, floatText, addDecal, ring, smoke, fxSprite, tipp } from "./fx.js";
import { clamp, dist, lerp, rnd } from "./utils.js";
import { reactorPos, routenPunkt } from "./world.js";
import { WEG_BREITE } from "./level.js";
import { blitz } from "./scene3d.js";
import { trefferFx, todFx, sterbeDauer } from "./gegnerfx.js";
import { wetterMod } from "./wetter.js";

let laufnummer = 0;
const winkelDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export class EnemyObj {
  /** start: {r, s, off} zum Einsetzen mitten auf einer Route (Zerfall, Beschwörung). */
  constructor(type, wave, start = null) {
    const d = ENEMY[type];
    laufnummer += 1;
    const L = S.level;
    let r = start ? start.r : 0;
    if (!start) {
      // Portale reihum, Route zufällig unter den Routen dieses Portals (Abzweige)
      const portal = S.portalIndex++ % L.portale.length;
      const kand = L.routen.map((q, i) => (q.portal === portal ? i : -1)).filter((i) => i >= 0);
      r = kand[Math.floor(Math.random() * kand.length)] ?? 0;
    }
    Object.assign(this, {
      id: laufnummer, type, def: d, name: d.name, r: d.r, color: d.color, boss: !!d.boss, armor: d.armor,
      route: r, s: start ? start.s : 0, off: start ? start.off : (Math.random() - .5) * WEG_BREITE * (d.boss ? .15 : .55),
      x: 0, y: 0, hx: 1, hy: 0, alive: true, dying: 0, phase: rnd(0, 10),
      slow: 0, slowMul: 1, burn: 0, burnDps: 0, poison: 0, poisonDps: 0, stun: 0, break: 0, flash: 0, phaseCd: rnd(1, 3), phased: 0,
      regenCd: 0, summonCd: 6, spawnIn: start ? 0 : .6
    });
    const chapter = chapterForWave(wave);
    const waveRamp = 1 + wave * .045;
    const chapterRamp = 1 + (chapter.difficulty - 1) * .55;
    this.maxHp = Math.round(d.hp * waveRamp * chapterRamp);
    this.hp = this.maxHp;
    this.maxShield = this.shield = Math.round(d.shield * (1 + wave * .02));
    this.speed = d.speed * (1.18 + chapter.id * .02) * (1 + wave * .006 + chapter.id * .014);   // Level 1: x1,2 (Einstieg, Owner 30.11.), Level 11: x1,4   // größere Level: längere Wege (Simulation: Welle 1 dauerte 70 s)
    this.reward = Math.round(d.reward * (1 + wave * .055 + chapter.id * .035));
    this.wave = wave;
    this.position();
  }

  get laenge() { return S.level.routen[this.route].L[S.level.routen[this.route].L.length - 1]; }
  get travelled() { return this.s; }
  get rest() { return this.laenge - this.s; }

  position() {
    const ro = S.level.routen[this.route];
    const p = routenPunkt(this.route, this.s);
    this.x = p.x - p.dy * this.off; this.y = p.y + p.dx * this.off;
    this.hx = p.dx; this.hy = p.dy;
    // Höhenprofil (Brücken, Überführungen) und Tunnel: Index über die kumulierten Längen
    let lo = 0, hi = ro.L.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ro.L[m] <= this.s) lo = m; else hi = m; }
    const t = (this.s - ro.L[lo]) / ((ro.L[hi] - ro.L[lo]) || 1);
    this.hBahn = ro.h[lo] + (ro.h[hi] - ro.h[lo]) * t;
    this.verdeckt = !!(ro.verdeckt[lo] && ro.verdeckt[hi]);
    this.aufBruecke = !!(ro.bruecke && (ro.bruecke[lo] || ro.bruecke[hi]));
  }

  dmg(raw, kind = "neutral", dot = false) {
    if (!this.alive || this.verdeckt) return 0;      // im Tunnel nicht zu treffen
    if (this.phased > 0 && !dot) { if (Math.random() < .5) { floatText("MISS", this.x, this.y - 10, "#e7fbff", 13); return 0; } }
    const armor = Math.max(0, this.armor - (this.break > 0 ? Math.max(4, this.armor * .5) : 0));
    let val = dot ? raw * (1 - Math.min(.6, armor * .03)) : Math.max(raw * .15, raw - armor);
    if (this.shield > 0) {
      const mul = kind === "PULSE" ? 1.9 : kind === "ARC" ? 1.4 : kind === "FLAME" ? .75 : 1;
      const s = Math.min(this.shield, val * mul);
      this.shield -= s;
      val -= s / mul * .65;
      if (!dot && Math.random() < .5) burst(this.x, this.y, 4, "#57eaff", .8, 70, 18);
    }
    if (kind === "ROOT" && this.type === "mite") val *= 1.16;
    if (kind === "FLAME" && this.type === "spore") val *= 1.2;
    if (kind === "SPORE" && this.type === "beetle") val *= .72;
    val = Math.max(0, val);
    this.hp -= val;
    S.stats.dmg += val;
    if (!dot) { this.flash = .08; if ((this.hurtCd || 0) <= 0) { trefferFx(this, kind); this.hurtCd = .12; if (Math.random() < .35) AudioBus.sfx("treffer", this.x, this.y); } }
    if (this.hp <= 0) { this.killKind = kind; this.overkill = -this.hp / this.maxHp; this.kill(); }
    return val;
  }

  kill() {
    if (!this.alive) return;
    this.alive = false;
    this.dying = this.dyingMax = sterbeDauer(this);
    const reward = Math.round(this.reward * (1 + S.shopLevels.eco * .06));
    S.money += reward;
    S.score += reward * 10;
    S.stats.kills++;
    floatText("+" + reward, this.x, this.y - 18, "#baff70", this.boss ? 24 : 16);
    todFx(this);     // Effekte je Gegnerart (Blut, Funken, Glut, Splitter, Schleim, Schatten, Neon, Sporen)
    if (this.boss) { blitz(this.x, this.y, this.color, 14, .6, 40); ring(this.x, this.y, this.color, 10, 220, .8); smoke(this.x, this.y, 18); S.flash = Math.max(S.flash, .5); }
    S.shake = Math.max(S.shake, this.boss ? 14 : 2.5);
    AudioBus.sfx(this.boss ? "bossdeath" : (this.r > 18 ? "deathbig" : "death"), this.x, this.y);
    if (this.def.trait === "split") {
      for (let i = 0; i < this.def.splitCount; i++) {
        const e = new EnemyObj(this.def.splitInto, this.wave, { r: this.route, s: Math.max(0, this.s - i * 16), off: this.off + (i - 1) * 14 });
        e.maxHp = e.hp = Math.round(e.maxHp * .6);
        e.reward = Math.max(1, Math.round(e.reward * .4));
        S.enemies.push(e);
      }
    }
  }

  update(dt) {
    if (!this.alive) { this.dying -= dt; return; }
    if (this.spawnIn > 0) { this.spawnIn -= dt; if (this.spawnIn <= 0 && !this.boss) AudioBus.sfx("portal", this.x, this.y); return; }     // taucht im Portal auf, bewegt sich erst danach
    this.phase += dt;
    if (Math.random() < dt * (this.def.fly ? .3 : .16)) AudioBus.sfx(this.def.fly ? "summen" : "krabbeln", this.x, this.y);   // Lebenszeichen (Owner 30.11.: Gegner-SFX fehlten)
    this.flash = Math.max(0, this.flash - dt);
    this.hurtCd = Math.max(0, (this.hurtCd || 0) - dt); this.treffer = Math.max(0, (this.treffer || 0) - dt); this.biss = Math.max(0, (this.biss || 0) - dt);
    this.slow = Math.max(0, this.slow - dt);
    if (this.slow <= 0) this.slowMul = 1;
    this.burn = Math.max(0, this.burn - dt);
    this.poison = Math.max(0, this.poison - dt);
    this.stun = Math.max(0, this.stun - dt);
    this.break = Math.max(0, this.break - dt);
    this.phased = Math.max(0, this.phased - dt);
    if (this.poison > 0) this.dmg(this.poisonDps * dt, "SPORE", true);
    if (this.burn > 0) this.dmg(this.burnDps * dt, "FLAME", true);
    if (!this.alive) return;
    const tr = this.def.trait;
    if (tr === "regen" && this.maxShield) this.shield = Math.min(this.maxShield, this.shield + this.maxShield * .08 * dt);
    if (tr === "sprung") { this.sprungCd = (this.sprungCd ?? rnd(1, 3)) - dt; if (this.sprungCd <= 0) { this.sprung = .45; this.sprungCd = rnd(2.2, 3.6); } }
    if (tr === "graben") { this.grabCd = (this.grabCd ?? rnd(3, 5)) - dt; if (this.grabCd <= 0 && !this.unter) { tipp("graben", "Burrowed enemies cannot be targeted until they resurface.", "#d8b080"); this.unter = 2.2; this.grabCd = rnd(5, 7); smoke(this.x, this.y, 6, "#5a4a38", 4); burst(this.x, this.y, 8, "#8a7050", .6, 80, 4); } }
    if (this.unter > 0) { this.unter -= dt; if (this.unter <= 0) { this.unter = 0; smoke(this.x, this.y, 6, "#5a4a38", 4); burst(this.x, this.y, 10, "#8a7050", .7, 90, 4); } }
    this.sprung = Math.max(0, (this.sprung || 0) - dt);
    if (tr === "phase") { this.phaseCd -= dt; if (this.phaseCd <= 0) { this.phased = 1.1; this.phaseCd = rnd(3, 5); } }
    if (tr === "summon") {
      this.summonCd -= dt;
      if (this.summonCd <= 0) {
        this.summonCd = 7;
        for (let i = 0; i < 3; i++) S.enemies.push(new EnemyObj(this.def.summon, this.wave, { r: this.route, s: Math.max(0, this.s - 14 - i * 20), off: (i - 1) * 22 }));
        ring(this.x, this.y, this.color, 8, 90, .5);
        AudioBus.sfx("summon", this.x, this.y);
      }
    }
    if (this.def.fly && this.spawnIn <= 0) tipp("flieger", "AIR UNITS! Only Spore Relay, Pulse Lens and Arc Coil can hit flyers.", "#9fe8ff");
    if (this.def.faehig) this.faehigkeit(dt);
    if (this.angreifer === undefined) this.angreifer = !!FEINDE[this.type] && (S.wave >= 2) && Math.random() < (this.boss ? 0 : .22 + (S.level ? S.level.ch.id : 1) * .025);   // Welle 1-2: noch keine Angreifer   // nur ein Teil der Feinde greift Türme an
    if (this.angreifer && this.turmAngriff(dt)) return;      // hält zum Angriff an
    if (this.stun > 0) return;
    const vorher = this.s;
    this.s += this.speed * (this.slow > 0 ? this.slowMul : 1) * (this.sprint > 0 ? 2.6 : 1) * (this.sprung > 0 ? 3.2 : 1) * (this.unter > 0 ? 1.3 : 1) * (this.def.fly && S.wetter === "staub" ? .8 : 1) * dt;
    for (const tp of S.level.routen[this.route].teleports) {
      if (vorher < tp.s0 && this.s >= tp.s0) {
        const ax = this.x, ay = this.y;
        this.s = tp.s1 + (this.s - tp.s0);
        this.position();
        fxSprite("fx-3-6", ax, ay, 4, 1.1, .5, { boden: true, wachs: 2 });
        fxSprite("fx-3-6", this.x, this.y, 4, 1.1, .5, { boden: true, wachs: 2 });
        burst(ax, ay, 10, "#7fd8ff", 1, 120, 20); burst(this.x, this.y, 10, "#ffd27a", 1, 120, 20);
        this.spawnIn = .25; this.flash = .2;
        AudioBus.sfx("teleport", this.x, this.y);
      }
    }
    if (this.s >= this.laenge) { this.breach(); return; }
    this.position();
    if (this.getarnt > 0 || this.unter > 0) this.verdeckt = true;     // getarnt oder eingegraben: nicht anvisierbar     // Tarnung: wie im Tunnel nicht anvisierbar
  }

  /** Angriff auf den natürlichen Feind unter den Türmen: Ziel in Reichweite mit freiem Platz (höchstens 3 Angreifer je Turm) suchen, anhalten bis der Turm fällt,
   *  spucken (Geschoss mit Spur) oder beißen (Ausfallschritt, Splitter am Turm). Rückgabe true = steht und greift an. */
  turmAngriff(dt) {
    const f = FEINDE[this.type];
    this.angriffCd = Math.max(0, (this.angriffCd || 0) - dt);
    this.angriffPause = Math.max(0, (this.angriffPause || 0) - dt);
    for (const g of this.gespuckt || []) {    // eigene Geschosse fliegen lassen
      g.t += dt / g.dauer;
      const x = g.x0 + (g.ziel.x - g.x0) * g.t, y = g.y0 + (g.ziel.y - g.y0) * g.t, h = g.h0 + (30 - g.h0) * g.t + Math.sin(g.t * Math.PI) * 40;
      if (Math.random() < .8) S.particles.length < 1500 && burst(x, y, 1, g.farbe, .25, 20, h);
      if (g.t >= 1) { g.fertig = true; if (S.towers.includes(g.ziel)) { g.ziel.schaden(g.dmg, this); burst(g.ziel.x, g.ziel.y, 10, g.farbe, .8, 110, 30); } }
    }
    if (this.gespuckt) this.gespuckt = this.gespuckt.filter((g) => !g.fertig);
    if (this.angriffPause > 0 || this.verdeckt || this.spawnIn > 0) { this.angreift = null; return false; }
    const reich = f.art === "spucken" ? 175 : 125;
    let ziel = this.angreift && S.towers.includes(this.angreift) && this.angreift.hp > 0 && dist(this.x, this.y, this.angreift.x, this.angreift.y) < reich ? this.angreift : null;
    if (!ziel) {
      let best = reich;
      // höchstens 3 Angreifer je Turm (Owner 30.11.2026): belegte Türme überspringen
      for (const t of S.towers) if (f.ziel.includes(t.key) && t.baut <= 0 && t.hp > 0 && angreiferAn(t, this) < MAX_ANGREIFER) { const d = dist(this.x, this.y, t.x, t.y); if (d < best) { best = d; ziel = t; } }
      if (ziel) { this.angreift = ziel; this.angriffZeit = 0; }
    }
    if (!ziel) return false;
    this.angriffZeit = (this.angriffZeit || 0) + dt;   // bleibt stehen, bis der Turm fällt (Owner 30.11.2026)
    if (this.angriffZeit > 20) { this.angreift = null; this.angriffPause = 12; return false; }   // Patt-Schutz: nach 20 s weiter (Sim: Flieger an reparierten Bodentürmen hingen ewig)
    this.hx = (ziel.x - this.x) / (dist(this.x, this.y, ziel.x, ziel.y) || 1); this.hy = (ziel.y - this.y) / (dist(this.x, this.y, ziel.x, ziel.y) || 1);
    if (this.angriffCd <= 0) {
      this.angriffCd = 1.1;
      const dmg = f.dmg * (.6 + (S.level ? S.level.ch.id : 1) * .04) * (1 + (S.level ? S.level.ch.difficulty - 1 : 0) * .35);   // früh milder
      if (f.art === "spucken") {
        (this.gespuckt = this.gespuckt || []).push({ x0: this.x, y0: this.y, h0: this.def.fly ? 68 : 14, ziel, t: 0, dauer: Math.max(.25, dist(this.x, this.y, ziel.x, ziel.y) / 320), dmg, farbe: this.def.cyber ? "#7fe8ff" : this.color });
        AudioBus.sfx("spore", this.x, this.y);
      } else {
        this.biss = .25; ziel.schaden(dmg, this); burst(ziel.x + rnd(-10, 10), ziel.y + rnd(-10, 10), 6, ziel.def.color, .6, 80, 20);
        if (Math.random() < .6) AudioBus.sfx("biss", ziel.x, ziel.y);
      }
    }
    return true;
  }

  /** Endgegner-Fähigkeiten (je Kapitel eine eigene). Türme 'gestört' = schweigen für die Dauer. */
  faehigkeit(dt) {
    this.sprint = Math.max(0, (this.sprint || 0) - dt);
    this.getarnt = Math.max(0, (this.getarnt || 0) - dt);
    const art = this.def.faehig;
    if (art === "festung" && !this.festung && this.hp < this.maxHp * .5) {
      this.festung = true; this.shield = this.maxShield * 1.2; this.armor = Math.round(this.armor * 1.5);
      ring(this.x, this.y, "#62e6ff", 14, 260, .9); blitz(this.x, this.y, "#62e6ff", 10, .5, 40); floatText("FORTRESS", this.x, this.y - 50, "#62e6ff", 22);
      AudioBus.sfx("freeze", this.x, this.y);
    }
    this.fcd = (this.fcd ?? 5) - dt;
    if (this.fcd > 0) return;
    const stoeren = (r, t, farbe, text) => {
      let n = 0;
      for (const tw of S.towers) if (tw.aktiv && dist(tw.x, tw.y, this.x, this.y) < r) { tw.gestoert = Math.max(tw.gestoert || 0, t); n++; burst(tw.x, tw.y - 20, 8, farbe, .9, 110, 30); }
      ring(this.x, this.y, farbe, 12, r, .8); floatText(text, this.x, this.y - 50, farbe, 20);
      return n;
    };
    const wahl = art === "apex" ? ["emp", "tarnung", "brut", "heilwolke", "sprint"][(this.apexI = ((this.apexI ?? -1) + 1) % 5)] : art;
    switch (wahl) {
      case "wurzeln": stoeren(240, 2.2, "#80ff3f", "ROOT SNARE"); smoke(this.x, this.y, 8); AudioBus.sfx("summon", this.x, this.y); this.fcd = 9; break;
      case "emp": stoeren(240, 2.0, "#39dbff", "EMP"); blitz(this.x, this.y, "#39dbff", 16, .5, 60); AudioBus.sfx("arc", this.x, this.y); this.fcd = art === "apex" ? 6 : 12; break;
      case "beben": stoeren(230, 2.4, "#ff8a30", "QUAKE"); S.shake = Math.max(S.shake, 10); smoke(this.x, this.y, 16); AudioBus.sfx("deathbig", this.x, this.y); this.fcd = 9; break;
      case "brut": for (let i = 0; i < 5; i++) S.enemies.push(new EnemyObj(this.def.summon, this.wave, { r: this.route, s: Math.max(0, this.s - 10 - i * 16), off: (i - 2) * 18 }));
        ring(this.x, this.y, this.color, 10, 120, .6); floatText("BROOD", this.x, this.y - 50, this.color, 20); AudioBus.sfx("summon", this.x, this.y); this.fcd = art === "apex" ? 6 : 6.5; break;
      case "sprint": this.sprint = 1.6; this.phased = 1.6; burst(this.x, this.y, 16, "#e7fbff", 1, 160, 10); floatText("DASH", this.x, this.y - 50, "#e7fbff", 20); this.fcd = 6; break;
      case "heilwolke": {
        for (const o of S.enemies) if (o.alive && dist(o.x, o.y, this.x, this.y) < 190) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * .14); burst(o.x, o.y, 4, "#c35cff", .8, 50, 14); }
        ring(this.x, this.y, "#c35cff", 14, 190, 1.1); smoke(this.x, this.y, 10); floatText("SPORE HEAL", this.x, this.y - 50, "#e48cff", 20); this.fcd = 8; break; }
      case "feuerball": {
        let ziel = null, best = 1e9;
        for (const tw of S.towers) { const d = dist(tw.x, tw.y, this.x, this.y); if (tw.aktiv && d < 460 && d < best) { best = d; ziel = tw; } }
        if (ziel) { ziel.gestoert = 3.2; ziel.schaden(ziel.maxHp * .22, this); fxSprite("fx-1-5", ziel.x, ziel.y, 5, 1.3, .7, { wachs: 1.6 }); burst(ziel.x, ziel.y, 30, "#ff7a18", 1.4, 200, 30); blitz(ziel.x, ziel.y, "#ff7a18", 10, .4, 50); AudioBus.sfx("mortar", ziel.x, ziel.y); floatText("OVERHEAT", ziel.x, ziel.y - 40, "#ff9a40", 18); }
        this.fcd = 7; break; }
      case "tarnung": this.getarnt = 2.6; this.sprint = 1; burst(this.x, this.y, 18, "#8a6dff", 1, 120, 10); floatText("CLOAK", this.x, this.y - 50, "#b49cff", 20); this.fcd = 7.5; break;
      case "blink": {
        const ax = this.x, ay = this.y; this.s = Math.min(this.laenge - 120, this.s + 280); this.position();
        fxSprite("fx-3-6", ax, ay, 5, 1.3, .6, { boden: true, wachs: 2 }); fxSprite("fx-3-6", this.x, this.y, 5, 1.3, .6, { boden: true, wachs: 2 });
        burst(ax, ay, 20, "#8d6dff", 1.2, 160, 20); AudioBus.sfx("teleport", this.x, this.y); this.fcd = 8; break; }
      default: this.fcd = 99;
    }
  }

  breach() {
    this.alive = false;
    this.dying = 0;
    this.hp = 0;
    const breach = this.boss ? 5 : (this.type === "marrowSlug" || this.type === "scarab" || this.type === "voidSeed" ? 2 : 1);
    S.reactorHp -= breach;
    S.stats.leaks += breach;
    const r = reactorPos();
    floatText(this.boss ? "CORE BREACH -5" : `BREACH -${breach}`, r.x, r.y - 40, "#ff5050", 20);
    burst(r.x, r.y, 26, "#ff5050", 1.3, 150, 60);
    ring(r.x, r.y, "#ff5050", 20, 140, .5);
    blitz(r.x, r.y, "#ff3030", 8, .3, 60);
    AudioBus.sfx("breach", r.x, r.y);
    alarmMelden("breach", r.x, r.y);
    S.shake = Math.max(S.shake, this.boss ? 16 : 7);
    S.flash = Math.max(S.flash, .35);
    if (S.reactorHp <= 0) { S.reactorHp = 0; S.scene = "gameover"; AudioBus.sfx("gameover"); AudioBus.musicMood("gameover"); }
  }
}

// Angreifer je Turm (lebend, nicht der Fragende) und Alarm-Ereignisse fürs HUD (Owner 30.11.2026)
export const MAX_ANGREIFER = 3;
export function angreiferAn(t, ausser) { let n = 0; for (const e of S.enemies) if (e !== ausser && e.alive && e.angreift === t) n++; return n; }
const ALARM_RANG = { tower: 1, destroyed: 2, breach: 3 };
export function alarmMelden(art, x, y) {
  const a = S.alarm, jetzt = S.realTime || 0;
  // frische höhere Meldung nicht durch Dauerbeschuss eines Turms überschreiben
  if (a && jetzt - a.t < 1.5 && ALARM_RANG[a.art] > ALARM_RANG[art]) { a.n = (a.n || 1) + (art === "tower" ? 0 : 1); return; }
  const neu = !a || jetzt - a.t > 6;
  S.alarm = { art, x, y, t: jetzt, n: neu ? 1 : (a.n || 1) + (a.art === art && Math.hypot(a.x - x, a.y - y) < 40 ? 0 : 1) };
}

export class Tower {
  constructor(key, x, y) {
    const d = SIGNALS[key];
    Object.assign(this, {
      key, def: d, x, y, level: 1, spec: null,
      specLevel: { POWER: 0, CONTROL: 0, MULTI: 0 }, cool: rnd(.2, .5), angle: -Math.PI / 2 + rnd(-.5, .5), pitch: 0,
      pulse: 0, rueck: 0, target: null, total: d.cost, sell: Math.round(d.cost * .7), spin: rnd(0, 6), mode: 0, kills: 0,
      baut: d.bau, bauMax: d.bau, bauArt: "bau", abbau: 0, hp: d.hp || 250, maxHp: d.hp || 250, rauchT: 0
    });
  }
  /** Schaden durch Gegner: Schadensbild ab 60 % (Rauch), 30 % (Funken, Feuer); bei 0 zerstört (Trümmer, kein Erlös). */
  schaden(d, von) {
    if (this.hp <= 0) return;
    this.hp -= d; this.getroffen = .2;
    alarmMelden("tower", this.x, this.y);
    tipp("turmschaden", "Your tower is under attack by its natural enemy! Select it and press R (or REPAIR) before it breaks.", "#ff9a7a");
    if (this.hp <= 0) {
      this.hp = 0;
      S.towers = S.towers.filter((x) => x !== this);
      if (S.selectedTower === this) S.selectedTower = null;
      burst(this.x, this.y, 60, "#ffb060", 1.6, 240, 40); burst(this.x, this.y, 30, this.def.color, 1.2, 180, 40); smoke(this.x, this.y, 18, "#2a2622", 30);
      fxSprite("fx-1-5", this.x, this.y, 30, 2.2, .7, { wachs: 1.8 }); fxSprite("fx-1-7", this.x, this.y, 2, 1.6, 6, { boden: true, wachs: 1.2 });
      blitz(this.x, this.y, "#ffa040", 14, .5, 50); addDecal(this.x, this.y, "#1a1612", 46);
      alarmMelden("destroyed", this.x, this.y);
      floatText("TOWER DESTROYED", this.x, this.y - 50, "#ff6050", 18); tipp("turmweg", "Tower destroyed. Terpedia shows which enemies attack which tower.", "#ff6050"); S.shake = Math.max(S.shake, 8);
      S.truemmer = (S.truemmer || []).concat([{ x: this.x, y: this.y, key: this.key, life: 30 }]).slice(-20);
      AudioBus.sfx("deathbig", this.x, this.y);
    }
  }
  get schadensStufe() { return this.hp / this.maxHp; }
  /** Reparatur: Kosten nach fehlendem Anteil, Dauer bis 60 % der Bauzeit; der Turm schweigt währenddessen (Gerüst-Animation). */
  get reparaturKosten() { return Math.ceil((1 - this.hp / this.maxHp) * this.total * .4); }
  reparaturStarten() { const fehl = 1 - this.hp / this.maxHp; this.bauMax = Math.max(1.2, this.def.bau * .6 * fehl); this.baut = this.bauMax; this.bauArt = "reparatur"; this.repVon = this.hp; }
  get specTotal() { return this.specLevel.POWER + this.specLevel.CONTROL + this.specLevel.MULTI; }
  get mountCount() { return 1 + Math.floor(this.level / 2) + this.specLevel.MULTI; }
  get range() { return (this.def.range + (this.level - 1) * 15 + this.specLevel.CONTROL * 18 + this.specLevel.MULTI * 6) * wetterMod(this.key, "range"); }
  get damage() { return this.def.damage * (1 + (this.level - 1) * .48 + this.specLevel.POWER * .55 + this.specLevel.MULTI * .18) * (1 + S.shopLevels.dmg * .08) * wetterMod(this.key, "dmg"); }
  get delay() { return Math.max(.12, this.def.rate * Math.pow(.88, this.level - 1) * Math.pow(.93, this.specLevel.MULTI) * (1 - S.shopLevels.speed * .04)); }
  get upgradeCost() { return Math.round(this.def.cost * (.75 + this.level * .8)); }
  get bauFortschritt() { return this.bauMax ? 1 - this.baut / this.bauMax : 1; }
  get aktiv() { return this.baut <= 0 && this.abbau <= 0; }
  specCost(k) { return Math.round(this.def.cost * (1.05 + this.specLevel[k] * .9 + this.level * .22)); }

  /** Aufrüsten dauert die halbe Bauzeit; der Turm schweigt währenddessen (animierte Baustufe). */
  umbauStarten() { this.bauMax = this.def.bau * .5; this.baut = this.bauMax; this.bauArt = "upgrade"; const alt = this.maxHp; this.maxHp = Math.round((this.def.hp || 250) * (1 + (this.level - 1) * .25 + this.specTotal * .1)); this.hp += this.maxHp - alt; }

  findTarget() {
    let best = null, score = -Infinity;
    const mode = this.mode, minR = this.def.minRange || 0;
    for (const e of S.enemies) {
      if (!e.alive || e.spawnIn > 0 || e.verdeckt) continue;
      if (this.def.boden && e.def.fly) continue;      // Wurzeln und Mörser erreichen keine Flieger
      const d = dist(this.x, this.y, e.x, e.y);
      if (d > this.range || d < minR) continue;
      let sc;
      if (mode === 1) sc = e.hp + e.shield + (e.boss ? 1e6 : 0);
      else if (mode === 2) sc = -d;
      else if (mode === 3) sc = e.rest;
      else sc = -e.rest + (e.boss ? 40 : 0);
      if (sc > score) { score = sc; best = e; }
    }
    return best;
  }

  /** Mündung (Kartenpunkte, Höhe über Grund) für ein Rohr. */
  muendung(i = 0) {
    const [vor, hoch] = this.def.muendung;
    const seite = i === 0 ? 0 : (i % 2 ? 1 : -1) * (8 + Math.ceil(i / 2) * 7);
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const k = vor * (1 - this.rueck * .25);
    return { x: this.x + c * k - s * seite, y: this.y + s * k + c * seite, h: hoch + this.level * 2 };
  }

  fireAt(e, mountIndex = 0) {
    if (!e.alive || !this.aktiv) return;
    this.target = e;
    this.pulse = .18;
    this.rueck = 1;
    const m = this.muendung(mountIndex);
    const dmg = this.damage * (mountIndex ? .55 : 1);
    if (!mountIndex) blitz(m.x, m.y, this.def.color, this.key === "MORTAR" ? 6 : 3.2, .1, m.h);
    burst(m.x, m.y, 4, this.def.color, .6, 60, m.h);
    if (this.key === "FLAME" || this.key === "MORTAR") fxSprite("fx-1-3", m.x, m.y, m.h, .7, .1, { wachs: 1.3, dreh: 0 });

    if (this.key === "ROOT") {
      // Dornen brechen am Ziel aus dem Boden, Ranke vom Turm
      e.slow = Math.max(e.slow, 1.15 + this.level * .15 + this.specLevel.CONTROL * .35);
      e.slowMul = Math.min(e.slowMul, .52 - this.specLevel.CONTROL * .04);
      if (this.specLevel.CONTROL >= 2 && Math.random() < .18) e.stun = Math.max(e.stun, .18 + .04 * this.level);
      e.dmg(dmg, "ROOT");
      S.spikes.push({ x: e.x, y: e.y, life: .9, max: .9, n: 5 + this.level, dreh: Math.random() * 6, gr: .7 + this.level * .08 });
      S.beams.push(new Beam(m.x, m.y, e.x, e.y, this.def.color, .25, 4 + this.level, { jag: 5, h1: m.h, h2: e.def.fly ? 68 : 6 }));
      fxSprite("fx-0-2", e.x, e.y, 10, 1.1, .7, { additiv: false, wachs: 1.15 });
      burst(e.x, e.y, 6 + this.level, "#6b4a2a", 1, 90, 4);
      if (!mountIndex) AudioBus.sfx("root", this.x, this.y);
      return;
    }
    if (this.key === "PULSE") {
      const crit = Math.random() < .16 + this.level * .04 + this.specLevel.POWER * .06;
      e.dmg(dmg * (crit ? 2.25 : 1), "PULSE");
      if (crit) {
        e.stun = Math.max(e.stun, .22 + this.specLevel.CONTROL * .08);
        floatText("CRIT", e.x, e.y - 28, "#d6f8ff", 15);
        ring(e.x, e.y, this.def.color, 4, 40, .25);
      }
      S.beams.push(new Beam(m.x, m.y, e.x, e.y, this.def.color, .14, 6 + this.level, { h1: m.h, h2: e.def.fly ? 68 : 12 }));
      fxSprite("fx-3-3", e.x, e.y, 16, crit ? 1.3 : .8, .25, { wachs: 1.6 });
      if (crit) fxSprite("fx-3-1", e.x, e.y, 0, 1.2, .4, { boden: true, wachs: 2.2 });
      burst(e.x, e.y, crit ? 18 : 8, this.def.color, crit ? 1.5 : 1, 135, 12);
      blitz(e.x, e.y, this.def.color, 2.5, .08, 14);
      if (!mountIndex) AudioBus.sfx(crit ? "pulsecrit" : "pulse", this.x, this.y);
      return;
    }
    if (this.key === "ARC") {
      let jumps = this.def.chains + this.specLevel.MULTI + Math.floor(this.level / 2);
      let cur = e, px = m.x, py = m.y, ph = m.h, d0 = dmg;
      const hit = new Set();
      while (cur && jumps-- >= 0) {
        hit.add(cur);
        cur.dmg(d0, "ARC");
        if (this.specLevel.CONTROL && Math.random() < .12 * this.specLevel.CONTROL) cur.stun = Math.max(cur.stun, .3);
        S.beams.push(new Beam(px, py, cur.x, cur.y, this.def.color, .18, 3 + this.level * .5, { jag: 16, h1: ph, h2: cur.def.fly ? 68 : 14, zweige: 2 }));
        fxSprite("fx-5-3", cur.x, cur.y, 14, .9, .28, { wachs: 1.3 });
        burst(cur.x, cur.y, 6, "#e5ebff", .8, 90, 16);
        px = cur.x; py = cur.y; ph = cur.def.fly ? 68 : 14; d0 *= .78;
        let next = null, nd = 120 + this.specLevel.CONTROL * 12;
        for (const o of S.enemies) {
          if (!o.alive || hit.has(o) || o.verdeckt) continue;
          const dd = dist(px, py, o.x, o.y);
          if (dd < nd) { nd = dd; next = o; }
        }
        cur = next;
      }
      if (!mountIndex) AudioBus.sfx("arc", this.x, this.y);
      return;
    }
    if (this.key === "MORTAR") {
      const flight = .9 + dist(this.x, this.y, e.x, e.y) / 600;
      const v = e.speed * (e.slow > 0 ? e.slowMul : 1) * flight;
      const tx = e.x + e.hx * Math.min(140, v) + rnd(-12, 12) * mountIndex, ty = e.y + e.hy * Math.min(140, v) + rnd(-12, 12) * mountIndex;
      S.shells.push(new Shell(m.x, m.y, m.h, tx, ty, flight, dmg, this));
      smoke(m.x, m.y, 4, "#3a3328", m.h);
      if (!mountIndex) AudioBus.sfx("mortar", this.x, this.y);
      return;
    }
    S.shots.push(new Shot(m.x, m.y, m.h, e, this.key, this.key === "FLAME" ? 470 : 300, dmg, this));
    if (!mountIndex) AudioBus.sfx(this.key === "FLAME" ? "flame" : "spore", this.x, this.y);
  }

  update(dt) {
    this.pulse = Math.max(0, this.pulse - dt);
    this.rueck = Math.max(0, this.rueck - dt * 6);
    this.getroffen = Math.max(0, (this.getroffen || 0) - dt);
    if (this.baut > 0) {
      if (Math.random() < dt * 2.4) AudioBus.sfx(this.bauArt === "reparatur" ? ["hammer", "schweissen", "hammer"][Math.floor(Math.random() * 3)] : ["hammer", "hammer", "ratsche", "bohren", "schweissen"][Math.floor(Math.random() * 5)], this.x, this.y);   // Baustelle
      this.baut = Math.max(0, this.baut - dt);
      if (this.bauArt === "reparatur") { this.hp = this.repVon + (this.maxHp - this.repVon) * this.bauFortschritt; if (Math.random() < dt * 10) burst(this.x + rnd(-16, 16), this.y + rnd(-16, 16), 2, "#ffe08a", .5, 60, 30 + rnd(0, 30)); }
      if (this.baut === 0) this.fertig();
      return;
    }
    const st = this.hp / this.maxHp;
    if (st < .6 && (this.rauchT -= dt) <= 0) { this.rauchT = st < .3 ? .12 : .35; smoke(this.x + rnd(-10, 10), this.y + rnd(-10, 10), 1, st < .3 ? "#1a1816" : "#4a4640", 40); if (st < .3 && Math.random() < .5) burst(this.x, this.y, 2, Math.random() < .5 ? "#ffb040" : "#9fe8ff", .5, 80, 45); }
    if (this.gestoert > 0) { this.gestoert -= dt; if (Math.random() < dt * 8) burst(this.x + rnd(-14, 14), this.y - 20, 2, "#9fe8ff", .5, 70, 30); return; }     // von einem Endgegner gestört
    this.cool -= dt;
    if (Math.random() < dt * .11) { const bk = { ROOT: "b_root", FLAME: "b_flame", SPORE: "b_spore", PULSE: "b_pulse", MORTAR: "b_mortar", ARC: "b_arc" }[this.key]; if (bk) AudioBus.sfx(bk, this.x, this.y); }   // Betriebsgeräusch
    const e = this.target && this.target.alive && !this.target.verdeckt && dist(this.x, this.y, this.target.x, this.target.y) <= this.range ? this.target : this.findTarget();
    this.target = e;
    if (!e) { this.angle += Math.sin(S.time * .5 + this.spin) * dt * .25; return; }      // ruhiges Umschauen ohne Ziel
    const soll = Math.atan2(e.y - this.y, e.x - this.x);
    const diff = winkelDiff(this.angle, soll);
    if (this.def.dreh) this.angle += Math.sign(diff) * Math.min(Math.abs(diff), this.def.dreh * dt);
    else this.angle = soll;
    const ausgerichtet = !this.def.dreh || Math.abs(winkelDiff(this.angle, soll)) < .22;
    if (this.cool <= 0 && ausgerichtet) {
      const count = clamp(this.mountCount, 1, 5);
      // Fehler 2.8.0: Nebenrohre feuerten über setTimeout (Echtzeit); hier Spielzeit-Warteschlange
      for (let i = 0; i < count; i++) S.pending.push({ t: i * .05, tower: this, target: e, mount: i });
      this.cool = this.delay;
    }
  }

  fertig() {
    burst(this.x, this.y, 30, this.def.color, 1.5, 150, 40);
    ring(this.x, this.y, this.def.color, 6, 70, .45);
    blitz(this.x, this.y, this.def.color, 5, .3, 50);
    if (this.bauArt === "reparatur") { this.hp = this.maxHp; floatText("REPAIRED", this.x, this.y - 44, "#9fff9a", 15); }
    AudioBus.sfx(this.bauArt === "bau" ? "build" : "upgrade", this.x, this.y);
    this.bauArt = "aktiv";
  }
}

/** Feuerball (FLAME) und Sporenkapsel (SPORE, Bogenflug) mit Zielverfolgung. */
export class Shot {
  constructor(x, y, h, target, key, speed, damage, tower) {
    Object.assign(this, { x, y, h, h0: h, x0: x, y0: y, target, key, def: SIGNALS[key], speed, damage, tower, alive: true, life: 3, r: key === "FLAME" ? 8 : 7, trail: [], lx: target.x, ly: target.y, t: 0 });
    this.d0 = Math.max(40, dist(x, y, target.x, target.y));
  }
  explode() {
    const e = this.target && this.target.alive ? this.target : null;
    const x = e ? e.x : this.lx, y = e ? e.y : this.ly;
    const T = this.tower;
    if (this.key === "FLAME") {
      const rad = 34 + T.specLevel.POWER * 8;
      for (const o of S.enemies) {
        if (!o.alive) continue;
        if (o === e || dist(x, y, o.x, o.y) < rad) {
          o.break = Math.max(o.break, 1.8 + T.specLevel.POWER * .4);
          o.burn = Math.max(o.burn, 2.1 + T.specLevel.CONTROL * .35);
          o.burnDps = Math.max(o.burnDps, this.damage * (.34 + .06 * T.specLevel.POWER));
          o.dmg(o === e ? this.damage : this.damage * .45, "FLAME");
        }
      }
      fxSprite("fx-1-5", x, y, 18, 1.5, .45, { wachs: 1.6 });
      fxSprite("fx-1-7", x, y, 24, 1.2, 1.1, { additiv: false, wachs: 1.8, steigen: 30 });
      fxSprite("fx-1-4", x, y, 0, 1.2, 2.6, { boden: true, wachs: 1.1 });
      burst(x, y, 26, "#ff7b18", 1.5, 160, 12);
      burst(x, y, 10, "#ffd27a", 1.1, 110, 12);
      smoke(x, y, 4, "#2a1a10", 10);
      ring(x, y, "#ff7b18", 4, rad, .3);
      addDecal(x, y, "#2a1206", 22);
      blitz(x, y, "#ff7b18", 5, .16, 16);
      AudioBus.sfx("flamehit", x, y);
    } else {
      if (e) {
        e.poison = Math.max(e.poison, 3.2 + T.specLevel.CONTROL * .55);
        e.poisonDps = Math.max(e.poisonDps, this.damage * (.27 + .05 * T.specLevel.POWER));
        e.dmg(this.damage * .82, "SPORE");
      }
      fxSprite("fx-2-1", x, y, 16, 1.4, 1.1, { additiv: false, wachs: 1.9, steigen: 12 });
      fxSprite("fx-2-4", x, y, 0, 1.1, 3.2, { boden: true, additiv: false, wachs: 1.15 });
      burst(x, y, 20, this.def.color, 1.3, 125, 8);
      smoke(x, y, 7, "#6a2c8a", 6);
      addDecal(x, y, "#3a1450", 20);
      let jumps = 1 + T.specLevel.MULTI + Math.floor(T.level / 3);
      for (const o of S.enemies) {
        if (jumps <= 0) break;
        if (o !== e && o.alive && dist(x, y, o.x, o.y) < 96 + T.specLevel.CONTROL * 16) {
          o.poison = Math.max(o.poison, 2.3);
          o.poisonDps = Math.max(o.poisonDps, this.damage * .18);
          o.dmg(this.damage * .42, "SPORE");
          S.beams.push(new Beam(x, y, o.x, o.y, this.def.color, .15, 3, { h1: 10, h2: 10 }));
          jumps--;
        }
      }
    }
  }
  update(dt) {
    this.life -= dt;
    this.t += dt;
    if (this.target && this.target.alive) { this.lx = this.target.x; this.ly = this.target.y; }
    if (this.life <= 0) { this.alive = false; return; }
    const dx = this.lx - this.x, dy = this.ly - this.y, d = Math.hypot(dx, dy) || 1;
    const step = this.speed * dt;
    this.x += dx / d * Math.min(step, d);
    this.y += dy / d * Math.min(step, d);
    const q = clamp(1 - d / this.d0, 0, 1);
    // Feuerball flach, Spore im Bogen
    const zh = this.target && this.target.def.fly ? 68 : (this.key === "SPORE" ? 12 : 14);   // Flieger in Flughöhe treffen
    this.h = this.key === "SPORE" ? lerp(this.h0, zh, q) + Math.sin(q * Math.PI) * this.d0 * .35 : lerp(this.h0, zh, q);
    this.trail.push({ x: this.x, y: this.y, h: this.h });
    if (this.trail.length > 14) this.trail.shift();
    if (this.key === "FLAME" && Math.random() < .7) burst(this.x, this.y, 1, Math.random() < .5 ? "#ff7b18" : "#ffcc66", .5, 30, this.h);
    if (d < (this.target && this.target.alive ? this.target.r : 4) + this.r + 4) { this.explode(); this.alive = false; }
  }
}

/** Mörsergranate auf Parabelbahn, Flächenschaden beim Einschlag. */
export class Shell {
  constructor(x, y, h, tx, ty, flight, damage, tower) {
    Object.assign(this, { x0: x, y0: y, h0: h, x, y, tx, ty, t: 0, flight, damage, tower, alive: true, h, trail: [], peak: 160 + dist(x, y, tx, ty) * .35, dreh: 0 });
  }
  update(dt) {
    this.t += dt;
    const k = Math.min(1, this.t / this.flight);
    this.x = lerp(this.x0, this.tx, k);
    this.y = lerp(this.y0, this.ty, k);
    this.h = this.h0 * (1 - k) + this.peak * 4 * k * (1 - k);
    this.dreh += dt * 9;
    this.trail.push({ x: this.x, y: this.y, h: this.h });
    if (this.trail.length > 18) this.trail.shift();
    if (Math.random() < .5) smoke(this.x, this.y, 1, "#4a4438", this.h);
    if (k >= 1) this.impact();
  }
  impact() {
    this.alive = false;
    const T = this.tower, rad = T.def.splash + T.specLevel.MULTI * 10 + T.specLevel.POWER * 6;
    for (const o of S.enemies) {
      if (!o.alive || o.def.fly || o.unter > 0) continue;     // Mörser trifft am Boden: keine Flieger, keine Eingegrabenen
      const d = dist(this.tx, this.ty, o.x, o.y);
      if (d < rad + o.r * .5) {
        o.dmg(this.damage * (1 - .5 * d / rad), "MORTAR");
        if (T.specLevel.CONTROL) { o.slow = Math.max(o.slow, .8 * T.specLevel.CONTROL); o.slowMul = Math.min(o.slowMul, .6); }
      }
    }
    fxSprite("fx-1-6", this.tx, this.ty, 26, 2.6, .6, { wachs: 1.5 });
    fxSprite("fx-4-5", this.tx, this.ty, 14, 1.8, .35, { wachs: 2 });
    fxSprite("fx-1-7", this.tx, this.ty, 34, 2.2, 1.6, { additiv: false, wachs: 1.9, steigen: 40 });
    fxSprite("fx-1-4", this.tx, this.ty, 0, 1.8, 3.5, { boden: true, wachs: 1.05 });
    burst(this.tx, this.ty, 36, "#ffd54a", 1.8, 200, 6);
    burst(this.tx, this.ty, 18, "#ff7b18", 1.3, 140, 6);
    burst(this.tx, this.ty, 14, "#5a4a32", 1.4, 170, 4);          // Erdbrocken
    smoke(this.tx, this.ty, 10, "#2b2416", 8);
    ring(this.tx, this.ty, "#ffd54a", 8, rad * 1.15, .45);
    addDecal(this.tx, this.ty, "#1a1208", rad * .75);
    S.shake = Math.max(S.shake, 4);
    blitz(this.tx, this.ty, "#ffb347", 10, .28, 30);
    AudioBus.sfx("explode", this.tx, this.ty);
  }
}
