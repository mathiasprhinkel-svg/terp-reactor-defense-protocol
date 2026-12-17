/* InfernoHarvest TD 3.0 -- Hauptschleife: Eingabe, feste Simulationsschritte (Fehler 2.8.0: bis 0,1 s je Schritt bei 3x Tempo, Geschosse
   tunnelten), 3D-Szene (Zenith Web3D) und Bedienoberfläche. Tasten nur in der passenden Szene (Fehler 2.8.0: Leertaste startete im Menü eine Welle). */
import { BASE_W, BASE_H, DPR_MAX, GAME_SPEEDS, SIGNALS, ABILITIES } from "./config.js";
import { S } from "./state.js";
import { AudioBus } from "./audio/bus.js";
import { makeLevel, towerAt, cleanupWorld, kannBauen, routenPunkt } from "./world.js";
import { buttonAt, rebuildButtons, cycleGameSpeed, render as hudRender, setHudContext, MINI } from "./hud.js";
import * as Szene from "./scene3d.js";
import { WETTER_THEMA } from "./wetter.js";
import { spritesLaden } from "./assets.js";
import { laden as fortschrittLaden, speichern } from "./save.js";
import { spielSpeichern, spielLaden, slotListe } from "./gameplay.js";
import { applyResearch, buildAtPointer, continueChapter, finishWave, resetGame, sellTower, repairTower, spawnEnemy, startWave, upgradeBase, upgradeSpec, cycleTargetMode, useAbility } from "./gameplay.js";

const glCanvas = document.getElementById("gl");
const hudCanvas = document.getElementById("hud");
const hctx = hudCanvas.getContext("2d");
setHudContext(hctx);

function resize() {
  const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
  hudCanvas.width = Math.floor(innerWidth * dpr);
  hudCanvas.height = Math.floor(innerHeight * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  S.scale = Math.min(innerWidth / BASE_W, innerHeight / BASE_H);
  S.ox = (innerWidth - BASE_W * S.scale) * .5;
  S.oy = (innerHeight - BASE_H * S.scale) * .5;

}

// Vollbild (Owner 30.11.2026: 'Gespielt wird im vollbildmodi'): beim ersten Klick/Tastendruck anfordern, F schaltet um; Browser verlangen ein Nutzerereignis
let vollbildVersucht = false;
function vollbild(an = !document.fullscreenElement) {
  try { if (an && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => {}); else if (!an && document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {}); } catch { /* nicht erlaubt */ }
}
function vollbildErstesMal() { if (!vollbildVersucht) { vollbildVersucht = true; vollbild(true); } }
function alarmSpringen() { const a = S.alarm; if (a && (S.realTime || 0) - a.t < 6) { Szene.kameraFokus(a.x, a.y); AudioBus.sfx("click"); } }
function slotsOeffnen(modus) { S.slotModus = modus; S.slotZurueck = S.scene === "pause" ? "pause" : "menu"; S.scene = "slots"; }
function slotsZurueck() { S.scene = S.slotZurueck === "pause" && S.level && S.reactorHp > 0 ? "pause" : "menu"; }

const screenToBase = (x, y) => ({ x: (x - S.ox) / S.scale, y: (y - S.oy) / S.scale });

function click() {
  AudioBus.ensure();
  if (S.scene === "intro") { if (S.loadProgress >= 1) { vollbildErstesMal(); S.scene = "menu"; AudioBus.musicMood("ruhe"); } return; }
  rebuildButtons();
  const b = buttonAt(S.mouse.bx, S.mouse.by);
  if (b) {
    if (b.disabled && !b.id.startsWith("build:")) { AudioBus.sfx("denied"); return; }
    AudioBus.sfx("click");
    const id = b.id;
    if (id === "start") resetGame(1);
    else if (id === "chap:go") resetGame(S.menuChapter || S.bestChapter);
    else if (id === "chap:-") S.menuChapter = Math.max(1, (S.menuChapter || S.bestChapter) - 1);
    else if (id === "chap:+") S.menuChapter = Math.min(S.bestChapter, (S.menuChapter || S.bestChapter) + 1);
    else if (id === "restart") resetGame(S.chapter);
    else if (id === "shop") S.scene = "shop";
    else if (id === "terpedia") { S.scene = "terpedia"; S.terpediaSeite = 0; }
    else if (id === "tp:-") S.terpediaSeite = Math.max(0, (S.terpediaSeite || 0) - 1);
    else if (id === "tp:+") S.terpediaSeite = Math.min(11, (S.terpediaSeite || 0) + 1);
    else if (id === "settings") { S.settingsBack = "menu"; S.scene = "settings"; }
    else if (id === "settings2") { S.settingsBack = "pause"; S.scene = "settings"; }
    else if (id === "back") { S.scene = S.settingsBack === "pause" && S.scene === "settings" ? "pause" : "menu"; S.settingsBack = null; speichern(); }
    else if (id.startsWith("buy:")) applyResearch(id.split(":")[1]);
    else if (id === "quit") { S.scene = "menu"; S.running = false; AudioBus.musicMood("ruhe"); speichern(); }
    else if (id === "wave") startWave();
    else if (id === "continue") continueChapter();
    else if (id === "speed") cycleGameSpeed();
    else if (id === "pause") { S.scene = "pause"; }
    else if (id === "resume") { S.scene = "game"; }
    else if (id === "alarm") alarmSpringen();
    else if (id === "save") slotsOeffnen("save");
    else if (id === "load") slotsOeffnen("load");
    else if (id === "slotsBack") slotsZurueck();
    else if (id.startsWith("slot:")) { const i = +id.slice(5); if (S.slotModus === "save") { if (spielSpeichern(i)) slotsZurueck(); } else if (spielLaden(i)) { S.scene = "pause"; } }
    else if (id === "fullscreen") vollbild();
    else if (id === "exit") { vollbild(false); S.scene = "intro"; AudioBus.musicMood("ruhe"); }   // EXIT PROTOCOL: Vollbild aus, zurück zum Startbild
    else if (id === "music") AudioBus.toggleMusic();
    else if (id === "qual") Szene.qualitaetUmschalten();
    else if (id === "sfx") AudioBus.toggleSfx();
    else if (id === "auto") S.autoWave = !S.autoWave;
    else if (id.startsWith("vol:")) { const k = id.includes("music") ? "musicVol" : "sfxVol"; S[k] = Math.max(0, Math.min(1, S[k] + (id.endsWith("+") ? .1 : -.1))); AudioBus.syncGains(); }
    else if (id.startsWith("build:")) { const k = id.split(":")[1]; S.buildMode = !(S.buildMode && S.selectedBuild === k); S.selectedBuild = k; S.selectedTower = null; }
    else if (id.startsWith("ab:")) useAbility(id.slice(3));
    else if (id === "up:base") upgradeBase(S.selectedTower);
    else if (id.startsWith("spec:")) upgradeSpec(S.selectedTower, id.split(":")[1]);
    else if (id === "mode") cycleTargetMode(S.selectedTower);
    else if (id === "sell") sellTower(S.selectedTower);
    else if (id === "repair") repairTower(S.selectedTower);
    return;
  }
  if (S.scene !== "game" || !S.mouse.onMap) return;
  if (S.buildMode) { buildAtPointer(); return; }          // Baumodus bleibt für weitere Türme, Rechtsklick/Esc beendet
  const t = towerAt(S.mouse.x, S.mouse.y);
  if (t) { S.selectedTower = S.selectedTower === t ? null : t; AudioBus.sfx("click", t.x, t.y); return; }
  S.selectedTower = null;
}

const SCHRITT = 1 / 120;
function simuliere(dt) {
  if (S.running && S.spawnLeft > 0) {
    S.spawnTimer -= dt;
    while (S.spawnTimer <= 0 && S.spawnLeft > 0) { spawnEnemy(); S.spawnLeft--; S.spawnTimer += S.spawnGap; }
  }
  // Nebenrohre (Spielzeit-Warteschlange)
  for (const p of S.pending) { p.t -= dt; if (p.t <= 0 && S.towers.includes(p.tower)) p.tower.fireAt(p.target, p.mount); }
  S.pending = S.pending.filter((p) => p.t > 0);
  for (const e of S.enemies) e.update(dt);
  if (S.scene !== "game") return;
  for (const t of S.towers) t.update(dt);
  for (const p of S.shots) p.update(dt);
  for (const p of S.shells) p.update(dt);
  for (const b of S.beams) b.update(dt);
  for (const p of S.particles) p.update(dt);
  for (const fl of S.floaters) { fl.h += fl.vh * dt; fl.vh *= Math.pow(.2, dt); fl.life -= dt; }
  for (const d of S.decals) d.life -= dt;
  for (const r of S.rings) r.life -= dt;
  for (const sp of S.spikes) sp.life -= dt;
  for (const f of S.fx) { f.life -= dt; f.h += f.steigen * dt; }
  for (const k of Object.keys(S.abilities)) S.abilities[k] = Math.max(0, S.abilities[k] - dt);
  cleanupWorld();
  finishWave();
}

// Getötete Gegner einem Turm zuschreiben: Zählung über die Schadensquelle wäre teuer; einfache Näherung entfällt -- Kills je Turm über Ziel beim Tod
function killsZuordnen() {
  for (const e of S.enemies) if (!e.alive && !e.gezaehlt && e.hp <= 0 && e.dying > 0) {
    e.gezaehlt = true;
    let best = null, bd = Infinity;
    for (const t of S.towers) if (t.target === e) { const d = Math.hypot(t.x - e.x, t.y - e.y); if (d < bd) { bd = d; best = t; } }
    if (best) best.kills++;
  }
}

function update(rawDt) {
  S.realTime += rawDt;
  if (S.toast) { S.toast.life -= rawDt; if (S.toast.life <= 0) S.toast = null; }
  S.flash = Math.max(0, S.flash - rawDt * 2.2);
  S.shake = Math.max(0, S.shake - rawDt * 18);
  if (S.scene === "game" && S.autoTimer > 0 && !S.running) { S.autoTimer -= rawDt; if (S.autoTimer <= 0 && S.autoWave) startWave(); }
  if (S.scene !== "game") {
    // Teilchen und Texte laufen in Endbildern aus
    if (S.scene === "gameover" || S.scene === "victory") { for (const p of S.particles) p.update(rawDt); for (const r of S.rings) r.life -= rawDt; cleanupWorld(); }
    return;
  }
  let rest = rawDt * S.gameSpeed;
  S.dt = rawDt * S.gameSpeed;
  while (rest > 1e-6) { const h = Math.min(SCHRITT, rest); S.time += h; simuliere(h); rest -= h; if (S.scene !== "game") break; }
  killsZuordnen();
}

function zeigerAufKarte() {
  const p = Szene.bildschirmZuKarte(S.mouse.sx, S.mouse.sy);
  const b = screenToBase(S.mouse.sx, S.mouse.sy);
  S.mouse.bx = b.x; S.mouse.by = b.y;
  if (p) { S.mouse.x = p.x; S.mouse.y = p.y; }
  const L = S.level, ueberMini = S.scene === "game" && b.x >= MINI.x - 5 && b.x <= MINI.x + MINI.b + 5 && b.y >= MINI.y - 5 && b.y <= MINI.y + MINI.h + 5;
  S.mouse.ueberMini = ueberMini;
  S.mouse.onMap = !!p && !!L && !ueberMini && b.y > 58 && b.y < 612 && p.x > 0 && p.x < L.B && p.y > 0 && p.y < L.H;
}

let letzte = 0;
function loop(ts) {
  const rawDt = letzte ? Math.min(.05, (ts - letzte) / 1000) : .016;
  letzte = ts;
  zeigerAufKarte();
  update(rawDt);
  rebuildButtons();
  S.hover = buttonAt(S.mouse.bx, S.mouse.by);
  { const atmo = S.level ? S.level.ch.theme + (["regen", "gewitter", "staub"].includes(S.wetter) ? ":" + S.wetter : "") : null;   // Regen/Gewitter im Klangbett
    if (atmo && AudioBus.bereit && AudioBus.atmoWunsch !== atmo) AudioBus.atmosphaere(atmo);
    if (S.level && AudioBus.bereit && !S.running && (S.realTime || 0) > 3) for (const w of ["regen", "gewitter"]) if ((WETTER_THEMA[S.level.ch.theme] || []).includes(w)) AudioBus.atmoVorrechnen(S.level.ch.theme + ":" + w); }
  Szene.rendern(rawDt);
  hudRender();
  hudCanvas.style.cursor = ziehen ? (ziehen.art === "drehen" ? "move" : "grabbing") : S.hover ? "pointer" : S.mouse.ueberMini ? "pointer" : (S.scene === "game" && S.mouse.onMap && (S.buildMode || towerAt(S.mouse.x, S.mouse.y)) ? "pointer" : "default");
  requestAnimationFrame(loop);
}

// Kamera (Owner 30.11.2026, ohne Strg): linke Taste ziehen verschiebt (ab 6 px, sonst Klick beim Loslassen), Mitteltaste ziehen dreht, Rad zoomt auf den Zeiger; Minikarte: Klick/Ziehen setzt den Fokus
let ziehen = null;
function miniFokus() { const L = S.level; Szene.kameraFokus((S.mouse.bx - MINI.x) / MINI.b * L.B, (S.mouse.by - MINI.y) / MINI.h * L.H); }
function move(e) {
  const vx = S.mouse.sx, vy = S.mouse.sy;
  S.mouse.sx = e.clientX; S.mouse.sy = e.clientY;
  if (!ziehen) return;
  if (ziehen.art === "vor") { if (Math.hypot(e.clientX - ziehen.x, e.clientY - ziehen.y) < 6) return; const x0 = ziehen.x, y0 = ziehen.y; ziehen = { art: "schieben" }; Szene.kameraVerschieben(x0, y0, e.clientX, e.clientY); return; }
  if (ziehen.art === "schieben") Szene.kameraVerschieben(vx, vy, e.clientX, e.clientY);
  else if (ziehen.art === "drehen") Szene.kameraDrehen(e.clientX - vx, e.clientY - vy);
  else if (ziehen.art === "mini") { zeigerAufKarte(); miniFokus(); }
}
function down(e) {
  e.preventDefault();
  move(e); zeigerAufKarte();
  hudCanvas.setPointerCapture?.(e.pointerId);
  if (e.button === 1) { if (S.level) ziehen = { art: "drehen" }; return; }
  if (e.button === 2) { S.buildMode = false; S.selectedTower = null; return; }
  if (S.scene === "game" && S.mouse.ueberMini) { ziehen = { art: "mini" }; miniFokus(); return; }
  // Auf der Karte (kein Knopf): erst beim Loslassen klicken, damit Ziehen verschieben kann
  if (e.button === 0 && S.level && !S.hover && ["game", "pause", "menu"].includes(S.scene) && (S.scene !== "game" || S.mouse.onMap)) { ziehen = { art: "vor", x: e.clientX, y: e.clientY }; return; }
  S.mouse.down = true; click();
}
function up(e) {
  const warVor = ziehen && ziehen.art === "vor";
  ziehen = null;
  if (warVor) { if (e) { move(e); zeigerAufKarte(); } S.mouse.down = true; click(); }
  S.mouse.down = false;
}
function rad(e) {
  if (!S.level || !["game", "pause", "menu"].includes(S.scene)) return;
  e.preventDefault();
  Szene.kameraZoom(e.deltaY, e.clientX, e.clientY);
}
function key(e) {
  const k = e.key;
  if (S.scene === "intro") { if (S.loadProgress >= 1 && !["Shift", "Control", "Alt", "Meta", "Tab", "F11", "F12"].includes(k)) { AudioBus.ensure(); vollbildErstesMal(); S.scene = "menu"; AudioBus.musicMood("ruhe"); } return; }
  if (k === "f" || k === "F") vollbild();
  if (S.scene === "slots") { if (k === "Escape") slotsZurueck(); return; }
  if (k === "m" || k === "M") { AudioBus.toggleMusic(); speichern(); }
  if (k === "n" || k === "N") { AudioBus.toggleSfx(); speichern(); }
  if (S.scene === "pause") { if (k === "p" || k === "P" || k === "Escape") S.scene = "game"; return; }
  if (S.scene === "terpedia" && (k === "ArrowLeft" || k === "ArrowRight")) S.terpediaSeite = Math.max(0, Math.min(11, (S.terpediaSeite || 0) + (k === "ArrowRight" ? 1 : -1)));
  if (S.scene !== "game") { if (k === "Escape" && ["shop", "terpedia", "settings"].includes(S.scene)) S.scene = S.settingsBack === "pause" ? "pause" : "menu"; return; }
  AudioBus.ensure();
  for (const d of Object.values(SIGNALS)) if (k === d.hotkey) { S.selectedBuild = d.key; S.selectedTower = null; S.buildMode = true; }
  if (e.code === "Space") { e.preventDefault(); startWave(); }
  if (k === "a" || k === "A" || k === "Tab") { e.preventDefault(); alarmSpringen(); }
  if (k === "q" || k === "Q") useAbility("NOVA");
  if (k === "w" || k === "W") useAbility("FREEZE");
  if (k === "u" || k === "U") upgradeBase(S.selectedTower);
  if (k === "t" || k === "T") cycleTargetMode(S.selectedTower);
  if (k === "r" || k === "R") repairTower(S.selectedTower);
  if (k === "Delete" || k === "Backspace") sellTower(S.selectedTower);
  if (k === "g" || k === "G") cycleGameSpeed();
  if (k === "+" || k === "=") { S.gameSpeedIndex = Math.min(GAME_SPEEDS.length - 1, S.gameSpeedIndex + 1); S.gameSpeed = GAME_SPEEDS[S.gameSpeedIndex]; }
  if (k === "-" || k === "_") { S.gameSpeedIndex = Math.max(0, S.gameSpeedIndex - 1); S.gameSpeed = GAME_SPEEDS[S.gameSpeedIndex]; }
  if (k === "p" || k === "P" || k === "Escape") { if (k === "Escape" && (S.selectedTower || S.buildMode)) { S.selectedTower = null; S.buildMode = false; } else S.scene = "pause"; }
}

async function init() {
  fortschrittLaden();
  if (!Szene.init(glCanvas)) {
    document.getElementById("fehler").textContent = "WebGL2 nicht verfügbar: " + Szene.info.grund;
    document.getElementById("fehler").style.display = "block";
    return;
  }
  resize();
  makeLevel(1);
  window.addEventListener("resize", resize);
  document.addEventListener("fullscreenchange", () => setTimeout(resize, 50));
  hudCanvas.addEventListener("pointermove", move, { passive: true });
  hudCanvas.addEventListener("pointerdown", down, { passive: false });
  hudCanvas.addEventListener("pointerup", up, { passive: true });
  hudCanvas.addEventListener("pointercancel", () => { ziehen = null; S.mouse.down = false; }, { passive: true });
  hudCanvas.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); });   // Mitteltaste: kein Bildlauf-Modus des Browsers
  hudCanvas.addEventListener("auxclick", (e) => e.preventDefault());
  hudCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("wheel", rad, { passive: false });
  window.addEventListener("keydown", key);
  window.addEventListener("blur", () => { if (S.scene === "game") S.scene = "pause"; });
  // Klang im Raum: Panorama nach Bildschirmposition, Lautstärke und Höhen nach Entfernung zur Kamera
  AudioBus.ort = (x, y) => {
    const k = Szene.kameraWelt(), w = Szene.weltPunkt(x, y, 20), d = Math.hypot(w[0] - k[0], w[1] - k[1], w[2] - k[2]);
    const p = Szene.karteZuHud(x, y, 20);
    const pan = p ? Math.max(-1, Math.min(1, (p.x - 640) / 640)) * .85 : 0;
    const gain = Math.min(1.25, 22 / Math.max(8, d)) * (p ? 1 : .4);
    return { pan, gain, lp: Math.max(4500, 20000 - Math.max(0, d - 25) * 150) };   // weniger dumpf in der Ferne
  };
  requestAnimationFrame(loop);
  const t0 = performance.now();
  S.loadText = "Kai-Image-Sprites";
  await spritesLaden((a) => { S.loadProgress = a * .3; });
  Szene.spritesVerbinden();
  S.version3d++;
  await AudioBus.vorbereiten((a, text) => { S.loadProgress = .3 + a * .7; S.loadText = text; });
  S.loadProgress = 1;
  S.loadText = "Bereit";
  // Prüfschnittstelle (Prüfbilder, Gegenproben): Spielzustand und Aktionen ohne Maus
  window.__td = {
    S, ladezeit_ms: performance.now() - t0, renderer: Szene.kennung(), info: () => Szene.bildZeit(), qualitaet: () => Szene.qualitaet(), gpuZeiten: () => Szene.gpuZeiten(),
    menue: () => { AudioBus.ensure(); S.scene = "menu"; },
    start: (k = 1) => resetGame(k),
    // n-ter baubarer Platz nahe der ersten Route (Abstand 80 Punkte neben dem Weg)
    bauen: (key, n = 0) => { const r = S.level.routen[0]; let k = 0; for (let s = 200; s < r.L[r.L.length - 1]; s += 90) for (const seite of [1, -1]) { const p = routenPunkt(0, s); const x = p.x - p.dy * seite * 110, y = p.y + p.dx * seite * 110; if (kannBauen(x, y).ok) { if (k++ === n) { S.selectedBuild = key; S.mouse.x = x; S.mouse.y = y; return buildAtPointer(); } } } return false; },
    bauplatz: (n = 0) => { const r = S.level.routen[0]; let k = 0; for (let s = 200; s < r.L[r.L.length - 1]; s += 90) for (const seite of [1, -1]) { const p = routenPunkt(0, s); const x = p.x - p.dy * seite * 110, y = p.y + p.dx * seite * 110; if (kannBauen(x, y).ok && k++ === n) return { x, y }; } return null; },
    profil: (n = 5) => { const t = { update: 0, szene: 0, hud: 0 }; for (let i = 0; i < n; i++) { let a = performance.now(); update(1 / 60); t.update += performance.now() - a; a = performance.now(); Szene.rendern(1 / 60); t.szene += performance.now() - a; a = performance.now(); hudRender(); t.hud += performance.now() - a; } for (const k in t) t[k] = +(t[k] / n).toFixed(1); return t; },
    fokus: (x, y, d) => { Szene.kameraFokus(x, y); if (d) Szene.cam.dist = d; },
    kamera: Szene.cam,
    welle: () => startWave(),
    vorlauf: (s) => { const n = Math.round(s * 60); for (let i = 0; i < n; i++) update(1 / 60); },
    wahl: (i) => { S.selectedTower = S.towers[i] || null; },
    speichern: (slot) => spielSpeichern(slot), laden: (slot) => spielLaden(slot), slots: () => slotListe(),
    szene: (s) => { S.scene = s; },
    wolken: () => Szene.wolkenStand(),
    // Bildschirmpunkt (CSS-Pixel) eines Kartenpunkts und eines Basis-Punkts, für echte Mausklicks in der Abnahme
    schirm: (x, y) => { const p = Szene.karteZuHud(x, y, 0); return p ? { x: S.ox + p.x * S.scale, y: S.oy + p.y * S.scale } : null; },
    basisSchirm: (x, y) => ({ x: S.ox + x * S.scale, y: S.oy + y * S.scale }),
    ton: () => ({ zustand: AudioBus.ctx ? AudioBus.ctx.state : null, bereit: AudioBus.bereit, stimmung: AudioBus.stimmung })
  };
  window.__fertig = true;
}

init();
