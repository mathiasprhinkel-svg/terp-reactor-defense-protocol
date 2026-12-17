// Effektdaten (Teilchen, Strahlen, Ringe, Schwebetexte, Bodenflecken). Gezeichnet in scene3d.js; Höhe h in Kartenpunkten über dem Boden.
import { S } from "./state.js";
import { rnd } from "./utils.js";

const MAX_TEILCHEN = 1600;

export class Beam {
  constructor(x1, y1, x2, y2, color, life, width, opt = {}) {
    Object.assign(this, { x1, y1, x2, y2, color, life, max: life, width, h1: opt.h1 ?? 26, h2: opt.h2 ?? 14, jag: opt.jag || 0, zweige: opt.zweige || 0, seed: Math.random() * 1000 });
  }
  update(dt) { this.life -= dt; }
}

/** art: 'funke' (klein, hell), 'glut' (mittel), 'licht' (groß, weich), 'rauch' (dunkel, steigt). */
export class Particle {
  constructor(x, y, color, pow = 1, speed = 100, art = "funke", h = 12) {
    const a = rnd(0, Math.PI * 2);
    const s = rnd(speed * .15, speed) * pow;
    this.x = x; this.y = y; this.h = h;
    this.vx = Math.cos(a) * s; this.vy = Math.sin(a) * s;
    this.vh = art === "rauch" ? rnd(20, 50) : rnd(30, 140) * pow;
    this.g = art === "rauch" ? -10 : art === "licht" ? 0 : 260;
    this.color = color; this.art = art;
    this.life = (art === "rauch" ? rnd(.8, 1.6) : art === "licht" ? rnd(.18, .4) : rnd(.25, .85)) * Math.max(.6, pow);
    this.max = this.life;
    this.drag = rnd(.86, .95);
  }
  update(dt) {
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.h += this.vh * dt; this.vh -= this.g * dt;
    if (this.h < 1 && this.art !== "rauch") { this.h = 1; this.vh *= -.35; this.vx *= .6; this.vy *= .6; }
    const k = Math.pow(this.drag, dt * 60);
    this.vx *= k; this.vy *= k;
    this.life -= dt;
  }
}

export function burst(x, y, n, color, p = 1, speed = 100, h = 12) {
  const frei = MAX_TEILCHEN - S.particles.length;
  n = Math.min(n, Math.max(0, frei));
  for (let i = 0; i < n; i++) S.particles.push(new Particle(x, y, color, p, speed, i % 5 === 0 ? "glut" : "funke", h));
  if (frei > 0) S.particles.push(new Particle(x, y, color, p * 1.4, 0, "licht", h));
}

export function smoke(x, y, n, color = "#20261f", h = 8) {
  for (let i = 0; i < n && S.particles.length < MAX_TEILCHEN; i++) S.particles.push(new Particle(x, y, color, 1, 25, "rauch", h));
}

/** Einmaliger Spielhinweis (je Sitzung), z. B. beim ersten Flieger oder ersten Turmschaden (30.11.2026). */
export function tipp(schluessel, text, farbe = "#ffe08a") {
  S.tippsGesehen = S.tippsGesehen || {};
  if (S.tippsGesehen[schluessel]) return;
  S.tippsGesehen[schluessel] = true;
  S.tipp = { text, farbe, life: 7, max: 7 };
}

export function floatText(text, x, y, color, size = 18) {
  if (S.floaters.length > 60) S.floaters.shift();
  S.floaters.push({ text, x, y, h: 30, vh: 46, life: 1.15, max: 1.15, color, size });
}

export function addDecal(x, y, color, r) {
  if (S.decals.length > 80) S.decals.shift();
  S.decals.push({ x, y, color, r, life: 4, max: 4 });
}

/** Stoßwellenring am Boden (Mörser, Nova, Boss). */
export function ring(x, y, color, r0, r1, life = .45) {
  S.rings.push({ x, y, color, r0, r1, life, max: life });
}

/** Bild-Effekt aus den Owner-Blättern (fx-Zeile-Spalte): aufrecht (Billboard) oder flach am Boden.
    opt: {additiv, boden, wachs (Endgröße/Startgröße), dreh, steigen (Punkte/s)} */
export function fxSprite(name, x, y, h, gr, life, opt = {}) {
  if (S.fx.length > 120) S.fx.shift();
  S.fx.push({ name, x, y, h, gr, life, max: life, additiv: opt.additiv ?? true, boden: !!opt.boden, wachs: opt.wachs ?? 1.4, dreh: opt.dreh ?? Math.random() * 6.28, steigen: opt.steigen || 0 });
}
