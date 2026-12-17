/* InfernoHarvest TD -- Bedienoberfläche als 2D-Ebene über der 3D-Szene (Basis 1280 x 720, eingepasst). Knöpfe, Leisten, Menüs, Lebensbalken und
   Schwebetexte (aus der 3D-Szene projiziert). Fehler 2.8.0 behoben: Zeilenumbruch der Rundknöpfe (split auf "\\n" statt "\n"), Tafeln über Weg
   und Bauplätzen (jetzt liegt das Spielfeld zwischen Kopf- und Bauleiste), Bossname statt Schlüssel im Kapitelbild. */
import { S } from "./state.js";
import { FEINDE } from "./config.js";
import { BASE_W, BASE_H, SIGNALS, SPECS, WAVES, CHAPTERS, ENEMY, GAME_SPEEDS, ABILITIES, TARGET_MODES, VERSION, FELD_UNTEN } from "./config.js";
import { RESEARCH, researchCost, slotListe, kannSpeichern, SLOTS } from "./gameplay.js";
import { clamp, dist, roundRect } from "./utils.js";
import { WETTERARTEN } from "./wetter.js";
import { qualitaet, qualitaetFest } from "./scene3d.js";
import { karteZuHud, hudMassstab, textur, minimap, kameraFussabdruck } from "./scene3d.js";
import { currentChapter } from "./world.js";

let ctx;
export function setHudContext(c) { ctx = c; }
const FONT = "'Segoe UI', system-ui, -apple-system, sans-serif";
const f = (w, s) => `${w} ${s}px ${FONT}`;

function affordable(cost) { return S.money >= cost; }
const bild = (name) => { const t = textur(name); return t && t.bild ? t.bild : null; };

// -- Knöpfe ---------------------------------------------------------------------------------------------------------------------------------------
export function rebuildButtons() {
  const a = [];
  const sc = S.scene;
  if (sc === "menu") {
    // Hauptmenü nach Vorlage TerpReactor1 (Owner 30.11.2026): linke Spalte, abgeschrägte Knöpfe mit Symbolen
    const X = 44, W = 420;
    let y = 300;
    a.push({ id: "start", x: X, y, w: W, h: 52, label: "START PROTOCOL", primary: true, menu: "gefahr" }); y += 60;
    if (S.bestChapter > 1) {
      a.push({ id: "chap:-", x: X, y, w: 48, h: 40, label: "<", menu: "" });
      a.push({ id: "chap:go", x: X + 54, y, w: W - 108, h: 40, label: `CONTINUE  ·  LEVEL ${S.menuChapter || S.bestChapter}`, menu: "weiter" });
      a.push({ id: "chap:+", x: X + W - 48, y, w: 48, h: 40, label: ">", menu: "" });
      y += 47;
    }
    for (const [id, label, sym] of [["load", "LOAD GAME", "laden"], ["shop", "UPGRADES & RESEARCH", "sonne"], ["terpedia", "TERPEDIA", "blatt"], ["settings", "SETTINGS", "zahnrad"], ["exit", "EXIT PROTOCOL", "aus"]]) {
      a.push({ id, x: X, y, w: W, h: 40, label, menu: sym }); y += 47;
    }
  } else if (sc === "shop") {
    let x = 140;
    for (const k of Object.keys(RESEARCH)) { a.push({ id: "buy:" + k, x, y: 430, w: 236, h: 56, label: S.shopLevels[k] >= RESEARCH[k].cap ? "MAX" : `${researchCost(k)} XP`, disabled: S.shopLevels[k] >= RESEARCH[k].cap || S.xp < researchCost(k) }); x += 256; }
    a.push({ id: "back", x: 490, y: 600, w: 300, h: 54, label: "BACK" });
  } else if (sc === "terpedia") {
    const seiteNr = S.terpediaSeite || 0;
    a.push({ id: "tp:-", x: 330, y: 620, w: 140, h: 54, label: "◀ PREV", disabled: seiteNr <= 0 });
    a.push({ id: "back", x: 490, y: 620, w: 300, h: 54, label: "BACK" });
    a.push({ id: "tp:+", x: 810, y: 620, w: 140, h: 54, label: "NEXT ▶", disabled: seiteNr >= CHAPTERS.length });
  } else if (sc === "settings") {
    a.push({ id: "music", x: 340, y: 250, w: 280, h: 54, label: S.musicEnabled ? "MUSIC: ON" : "MUSIC: OFF" });
    a.push({ id: "sfx", x: 660, y: 250, w: 280, h: 54, label: S.sfxEnabled ? "SFX: ON" : "SFX: OFF" });
    a.push({ id: "vol:music-", x: 340, y: 320, w: 60, h: 46, label: "-" }); a.push({ id: "vol:music+", x: 560, y: 320, w: 60, h: 46, label: "+" });
    a.push({ id: "vol:sfx-", x: 660, y: 320, w: 60, h: 46, label: "-" }); a.push({ id: "vol:sfx+", x: 880, y: 320, w: 60, h: 46, label: "+" });
    a.push({ id: "speed", x: 340, y: 390, w: 280, h: 54, label: `GAME SPEED: ${S.gameSpeed}x` });
    a.push({ id: "auto", x: 660, y: 390, w: 280, h: 54, label: S.autoWave ? "AUTO WAVE: ON" : "AUTO WAVE: OFF" });
    a.push({ id: "fullscreen", x: 340, y: 526, w: 600, h: 50, label: document.fullscreenElement ? "FULLSCREEN: ON" : "FULLSCREEN: OFF" });
    a.push({ id: "qual", x: 340, y: 460, w: 600, h: 54, label: qualitaetFest() ? "GRAPHICS: FULL QUALITY (fixed)" : `GRAPHICS: AUTO (now level ${qualitaet().stufe})` });
    a.push({ id: "back", x: 490, y: 600, w: 300, h: 54, label: "BACK" });
  } else if (sc === "chapter") {
    a.push({ id: "continue", x: 465, y: 560, w: 350, h: 60, label: "ENTER NEXT MAP", primary: true });
  } else if (sc === "pause") {
    a.push({ id: "resume", x: 490, y: 300, w: 300, h: 56, label: "RESUME", primary: true });
    a.push({ id: "settings2", x: 490, y: 366, w: 300, h: 50, label: "SETTINGS" });
    a.push({ id: "save", x: 490, y: 426, w: 300, h: 50, label: "SAVE GAME", disabled: !kannSpeichern(), small: kannSpeichern() ? "" : "only between waves" });
    a.push({ id: "load", x: 490, y: 486, w: 300, h: 50, label: "LOAD GAME" });
    a.push({ id: "quit", x: 490, y: 546, w: 300, h: 50, label: "QUIT TO MENU" });
  } else if (sc === "slots") {
    // 8 Speicherplätze, 2 Spalten x 4 Zeilen; Speichern überschreibt, Laden nur belegte Plätze
    const liste = slotListe(), speichern = S.slotModus === "save";
    for (let i = 0; i < SLOTS; i++) {
      const d = liste[i];
      a.push({ id: "slot:" + i, x: i < 4 ? 190 : 650, y: 150 + (i % 4) * 106, w: 440, h: 94, label: "", slot: d, nr: i + 1, disabled: speichern ? !kannSpeichern() : !d });
    }
    a.push({ id: "slotsBack", x: 490, y: 600, w: 300, h: 54, label: "BACK" });
  } else if (sc === "game") {
    let x = 14;
    for (const k of Object.keys(SIGNALS)) {
      const d = SIGNALS[k];
      a.push({ id: "build:" + k, x, y: 648, w: 118, h: 62, label: d.name, cost: d.cost, color: d.color, icon: `t-${k}-1`, hot: d.hotkey, disabled: S.money < d.cost });
      x += 124;
    }
    x += 6;
    for (const k of Object.keys(ABILITIES)) {
      const ab = ABILITIES[k];
      a.push({ id: "ab:" + k, x, y: 648, w: 92, h: 62, label: ab.name, color: ab.color, hot: ab.hotkey, cd: S.abilities[k] / ab.cooldown, disabled: S.abilities[k] > 0 });
      x += 98;
    }
    a.push({ id: "speed", x: 1030, y: 648, w: 64, h: 62, label: `${S.gameSpeed}x`, small: "SPEED" });
    a.push({ id: "wave", x: 1100, y: 648, w: 166, h: 62, label: S.running ? "WAVE ACTIVE" : "START WAVE", primary: !S.running, small: S.running ? `${S.spawnLeft} left` : "SPACE" });
    a.push({ id: "pause", x: 1214, y: 8, w: 52, h: 42, label: "II" });
    if (S.alarm && (S.realTime || 0) - S.alarm.t < 6) {
      const al = S.alarm, txt = { tower: "TOWER UNDER ATTACK", destroyed: "TOWER DESTROYED", breach: "REACTOR BREACH" }[al.art] || "ALERT";
      a.push({ id: "alarm", x: 14, y: 66, w: 262, h: 44, label: "⚠ " + txt + (al.n > 1 ? `  ×${al.n}` : ""), small: "A / TAB: jump there", color: "#ff4a3a" });
    }
    a.push({ id: "music", x: 1100, y: 8, w: 52, h: 42, label: S.musicEnabled ? "♫" : "×♫" });
    a.push({ id: "sfx", x: 1157, y: 8, w: 52, h: 42, label: S.sfxEnabled ? "FX" : "×FX" });
    if (S.selectedTower) {
      const t = S.selectedTower;
      const p = karteZuHud(t.x, t.y, 40) || { x: t.x, y: t.y };
      const baseCost = t.upgradeCost;
      const items = [
        { id: "up:base", label: t.level >= 5 ? "BASE\nMAX" : `BASE L${t.level + 1}\n$${baseCost}`, color: t.def.color, ang: -Math.PI / 2, disabled: t.level >= 5 || !affordable(baseCost) },
        { id: "spec:POWER", label: t.specLevel.POWER >= 3 ? "PWR\nMAX" : `PWR ${t.specLevel.POWER}/3\n$${t.specCost("POWER")}`, color: SPECS.POWER.color, ang: -Math.PI / 6, disabled: t.specLevel.POWER >= 3 || !affordable(t.specCost("POWER")) },
        { id: "spec:MULTI", label: t.specLevel.MULTI >= 3 ? "MULTI\nMAX" : `MULTI ${t.specLevel.MULTI}/3\n$${t.specCost("MULTI")}`, color: SPECS.MULTI.color, ang: Math.PI / 6, disabled: t.specLevel.MULTI >= 3 || !affordable(t.specCost("MULTI")) },
        { id: "spec:CONTROL", label: t.specLevel.CONTROL >= 3 ? "CTRL\nMAX" : `CTRL ${t.specLevel.CONTROL}/3\n$${t.specCost("CONTROL")}`, color: SPECS.CONTROL.color, ang: Math.PI / 2, disabled: t.specLevel.CONTROL >= 3 || !affordable(t.specCost("CONTROL")) },
        { id: "mode", label: `AIM\n${TARGET_MODES[t.mode]}`, color: "#d6f8ff", ang: Math.PI * 5 / 6 },
        { id: "sell", label: `SELL\n$${t.sell}`, color: "#ffe28a", ang: -Math.PI * 5 / 6 }
      ];
      if (!t.aktiv) for (const it of items) if (it.id !== "sell" && it.id !== "mode") it.disabled = true;
      const rep = t.hp < t.maxHp && t.aktiv;
      // Rundmenü innerhalb des Spielfelds halten
      const rad = 92;
      const cx = clamp(p.x, rad + 40, BASE_W - rad - 40), cy = clamp(p.y, rad + 96, FELD_UNTEN - rad - 36);
      S.rundMitte = { cx, cy, farbe: t.def.color };
      for (const it of items) a.push({ id: it.id, x: cx + Math.cos(it.ang) * rad - 35, y: cy + Math.sin(it.ang) * rad - 35, w: 70, h: 70, label: it.label, color: it.color, circle: true, disabled: it.disabled });
      if (rep) a.push({ id: "repair", x: cx - 33, y: cy - 33, w: 66, h: 66, label: `REPAIR\n$${t.reparaturKosten}`, color: "#9fff9a", circle: true, disabled: !affordable(t.reparaturKosten) });
    }
  } else if (sc === "gameover" || sc === "victory") {
    a.push({ id: "restart", x: 340, y: 520, w: 280, h: 60, label: "RETRY CHAPTER", primary: true });
    a.push({ id: "quit", x: 660, y: 520, w: 280, h: 60, label: "MAIN MENU" });
  }
  S.buttons = a;
  return a;
}

export function buttonAt(x, y) {
  for (let i = S.buttons.length - 1; i >= 0; i--) {
    const b = S.buttons[i];
    if (b.circle) { if (dist(x, y, b.x + b.w / 2, b.y + b.h / 2) <= b.w / 2) return b; }
    else if (x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h) return b;
  }
  return null;
}

export function cycleGameSpeed() {
  S.gameSpeedIndex = (S.gameSpeedIndex + 1) % GAME_SPEEDS.length;
  S.gameSpeed = GAME_SPEEDS[S.gameSpeedIndex];
  return S.gameSpeed;
}

// -- Zeichnen -------------------------------------------------------------------------------------------------------------------------------------
function panel(x, y, w, h, title, akzent = "#69ff66") {
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, "rgba(14,24,19,.86)"); g.addColorStop(1, "rgba(3,6,8,.9)");
  ctx.fillStyle = g; roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = akzent + "77"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.06)"; ctx.lineWidth = 1; roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 11); ctx.stroke();
  if (title) { ctx.fillStyle = "#ecffe8"; ctx.font = f(800, 15); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText(title, x + 16, y + 24); }
  ctx.restore();
}

function button(b) {
  if (b.menu !== undefined) { menueKnopf(b); return; }
  const h = S.hover === b, sel = b.id === "build:" + S.selectedBuild;
  const c = b.color || (b.primary ? "#ff8b2a" : "#7cff86");
  ctx.save();
  ctx.globalAlpha = b.disabled ? (b.id.startsWith("ab:") ? .85 : .45) : 1;   // Fähigkeit im Abklingen: Füllstand zeigt den Stand, nicht abdunkeln
  if (b.circle) { rundKnopf(b, h, c); ctx.restore(); return; }
  if (false) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = b.w / 2;
    const g = ctx.createRadialGradient(cx - r * .3, cy - r * .35, 2, cx, cy, r);
    g.addColorStop(0, "rgba(255,255,255,.28)"); g.addColorStop(.4, "rgba(16,24,20,.92)"); g.addColorStop(1, "rgba(0,0,0,.92)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = h ? 3 : 2; ctx.shadowColor = c; ctx.shadowBlur = h ? 18 : 8; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff"; ctx.font = f(800, 11); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const lines = String(b.label).split("\n");
    lines.forEach((l, i) => { ctx.fillStyle = i === 0 ? "#fff" : c; ctx.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * 15); });
    ctx.restore();
    return;
  }
  if (b.id === "alarm") {
    const blink = .55 + .45 * Math.sin(S.realTime * 9);
    ctx.fillStyle = `rgba(${Math.round(90 + 90 * blink)},10,8,.88)`; karteForm(b.x, b.y, b.w, b.h, 10); ctx.fill();
    ctx.strokeStyle = "#ff5a40"; ctx.lineWidth = h ? 3 : 2; ctx.shadowColor = "#ff2a1a"; ctx.shadowBlur = 10 + 14 * blink; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff"; ctx.font = f(900, 14); ctx.fillText(b.label, b.x + 12, b.y + 16);
    ctx.fillStyle = "rgba(255,220,210,.75)"; ctx.font = f(700, 10); ctx.fillText(b.small, b.x + 12, b.y + 33);
    ctx.restore(); return;
  }
  if (b.id.startsWith("slot:")) {
    const d = b.slot;
    ctx.fillStyle = h && !b.disabled ? "rgba(30,60,36,.9)" : "rgba(8,16,12,.86)"; roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = S.slotModus === "save" ? "#ff9a3c" : "#7cff86"; ctx.lineWidth = h ? 2.6 : 1.4; ctx.stroke();
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.font = f(900, 12); ctx.fillText("SLOT " + b.nr, b.x + 16, b.y + 20);
    if (!d) { ctx.fillStyle = "rgba(220,235,225,.55)"; ctx.font = f(800, 20); ctx.fillText("EMPTY", b.x + 16, b.y + 56); }
    else {
      const ch = CHAPTERS[d.kapitel - 1];
      ctx.fillStyle = ch ? ch.color : "#ecffe8"; ctx.font = f(900, 18); ctx.fillText(`CHAPTER ${d.kapitel}  ${ch ? ch.name.toUpperCase() : ""}`, b.x + 16, b.y + 46);
      ctx.fillStyle = "#dff6e0"; ctx.font = f(700, 13);
      ctx.fillText(`Wave ${d.welle + 1}/${WAVES.length} · $${d.geld} · Reactor ${d.reaktor}/${d.reaktorMax} · ${(d.tuerme || []).length} towers`, b.x + 16, b.y + 70);
      ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.font = f(700, 11);
      ctx.fillText(new Date(d.zeit).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }), b.x + b.w - 14, b.y + 20);
    }
    ctx.restore(); return;
  }
  spielKnopf(b, h, sel, c);
  ctx.restore();
}

// -- Spielknöpfe (Owner 30.11.2026: 'die game buttons etwas origineller'): Kartenform mit Schrägen, Kerbe, Lichtkante, Leiterbahnen --------------------
function rgba(hex, a) {
  let x = String(hex || "#7cff86").replace("#", "");
  if (x.length === 3) x = x.split("").map((ch) => ch + ch).join("");
  const n = parseInt(x.slice(0, 6), 16);
  return Number.isNaN(n) ? `rgba(124,255,134,${a})` : `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
/** Kartenform: oben links und unten rechts abgeschrägt, oben rechts optional eine Kerbe (Breite kw) für die Tastenziffer. */
function karteForm(x, y, w, h, c, kw = 0) {
  ctx.beginPath(); ctx.moveTo(x + c, y);
  if (kw) { ctx.lineTo(x + w - kw - 6, y); ctx.lineTo(x + w - kw, y + 9); ctx.lineTo(x + w, y + 9); }
  else ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c); ctx.closePath();
}
// Turm-Rundmenü (Owner 30.11.: 'auch im neuen stil'): Sechseckplatte, Ader zur Nabe am Turm, Symbol, Name, Preis
function rundSymbol(id, x, y, c) {
  ctx.save(); ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.shadowColor = c; ctx.shadowBlur = 6; ctx.beginPath();
  if (id === "up:base") { for (const d of [0, 6]) { ctx.moveTo(x - 7, y + 4 - d); ctx.lineTo(x, y - 3 - d); ctx.lineTo(x + 7, y + 4 - d); } ctx.stroke(); }
  else if (id === "spec:POWER") { ctx.moveTo(x + 2, y - 9); ctx.lineTo(x - 5, y + 1); ctx.lineTo(x, y + 1); ctx.lineTo(x - 2, y + 9); ctx.lineTo(x + 5, y - 1); ctx.lineTo(x, y - 1); ctx.closePath(); ctx.fill(); }
  else if (id === "spec:MULTI") { for (const d of [-7, 0, 7]) { ctx.moveTo(x + d, y + 6); ctx.lineTo(x + d, y - 6); } ctx.stroke(); ctx.beginPath(); for (const d of [-7, 0, 7]) { ctx.moveTo(x + d - 3, y - 3); ctx.lineTo(x + d, y - 7); ctx.lineTo(x + d + 3, y - 3); } ctx.stroke(); }
  else if (id === "spec:CONTROL") { ctx.arc(x, y, 7, 0, 6.3); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 6.3); ctx.fill(); }
  else if (id === "mode") { ctx.arc(x, y, 6, 0, 6.3); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + dx * 4, y + dy * 4); ctx.lineTo(x + dx * 10, y + dy * 10); } ctx.stroke(); }
  else if (id === "sell") { ctx.arc(x, y, 8, 0, 6.3); ctx.stroke(); ctx.font = f(900, 11); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("$", x, y + 1); }
  else if (id === "repair") { ctx.moveTo(x - 6, y + 6); ctx.lineTo(x + 3, y - 3); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 5, y - 5, 4.5, 2.4, 2.4 + 5.2); ctx.stroke(); }
  ctx.restore();
}
function rundKnopf(b, h, c) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = b.w / 2 + 2, m = S.rundMitte, t = S.realTime || 0;
  if (m) {   // Ader zur Nabe, mit wanderndem Lichtpunkt
    const dx = cx - m.cx, dy = cy - m.cy, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    ctx.strokeStyle = rgba(c, .35); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(m.cx + ux * 22, m.cy + uy * 22); ctx.lineTo(cx - ux * r * .86, cy - uy * r * .86); ctx.stroke();
    const q = (t * .8 + l * .01) % 1, px = m.cx + ux * (22 + (l - 22 - r * .86) * q), py = m.cy + uy * (22 + (l - 22 - r * .86) * q);
    ctx.fillStyle = rgba(c, .9); ctx.beginPath(); ctx.arc(px, py, 2, 0, 6.3); ctx.fill();
    if (b.id === "up:base" || b.id === "repair") {   // Nabe einmal zeichnen
      ctx.save(); ctx.strokeStyle = rgba(m.farbe, .7); ctx.lineWidth = 2; ctx.shadowColor = m.farbe; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(m.cx, m.cy, 20, t * 1.5, t * 1.5 + 4.6); ctx.stroke(); ctx.beginPath(); ctx.arc(m.cx, m.cy, 14, -t * 2, -t * 2 + 3.2); ctx.stroke(); ctx.restore();
    }
  }
  // Platte
  const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  g.addColorStop(0, rgba(c, h ? .5 : .32)); g.addColorStop(.45, "rgba(10,18,14,.94)"); g.addColorStop(1, "rgba(3,7,5,.96)");
  sechseck(cx, cy, r); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = c; ctx.lineWidth = h ? 2.6 : 1.7; ctx.shadowColor = c; ctx.shadowBlur = h ? 20 : 8; ctx.stroke(); ctx.shadowBlur = 0;
  sechseck(cx, cy, r - 5); ctx.strokeStyle = rgba(c, .22); ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 1.2; ctx.beginPath();   // Lichtkante oben
  ctx.moveTo(cx + Math.cos(Math.PI * 7 / 6) * (r - 1), cy + Math.sin(Math.PI * 7 / 6) * (r - 1)); ctx.lineTo(cx, cy - r + 1); ctx.lineTo(cx + Math.cos(-Math.PI / 6) * (r - 1), cy + Math.sin(-Math.PI / 6) * (r - 1)); ctx.stroke();
  rundSymbol(b.id, cx, cy - 15, c);
  const zeilen = String(b.label).split("\n");
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#f2fff4"; ctx.font = f(800, 10); ctx.fillText(zeilen[0], cx, cy + 4);
  if (zeilen[1]) {   // Preis/Zustand als Plakette
    ctx.font = f(800, 10); const w = Math.max(30, ctx.measureText(zeilen[1]).width + 10);
    ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.beginPath(); ctx.roundRect(cx - w / 2, cy + 11, w, 13, 3); ctx.fill();
    ctx.strokeStyle = rgba(c, .5); ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = c; ctx.fillText(zeilen[1], cx, cy + 18);
  }
}
function sechseck(cx, cy, r) { ctx.beginPath(); for (let k = 0; k < 6; k++) { const w = Math.PI / 6 + k * Math.PI / 3; ctx.lineTo(cx + Math.cos(w) * r, cy + Math.sin(w) * r); } ctx.closePath(); }
/** Feine Leiterbahnen (dekorativ, rechts oben), fest je Knopf. */
function leiterbahnen(b, c) {
  let sd = 0; for (const ch of b.id) sd = (sd * 31 + ch.charCodeAt(0)) % 9973;
  const z = () => (sd = (sd * 16807 + 7) % 2147483647) / 2147483647;
  ctx.save(); ctx.strokeStyle = rgba(c, .16); ctx.fillStyle = rgba(c, .3); ctx.lineWidth = 1;
  for (let i = 0; i < 2; i++) {
    let x = b.x + b.w - 8 - z() * 26, y = b.y + b.h - 10 - z() * 10;
    ctx.beginPath(); ctx.moveTo(x, y); y -= 6 + z() * 8; ctx.lineTo(x, y); x -= 6 + z() * 8; y -= 6; ctx.lineTo(x, y); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill();
  }
  ctx.restore();
}
function knopfSymbol(id, aus, cx, cy, farbe) {
  ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = farbe; ctx.fillStyle = farbe; ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (id === "pause") { ctx.fillRect(-6, -8, 4.5, 16); ctx.fillRect(1.5, -8, 4.5, 16); }
  else if (id === "music") {   // Doppelnote
    ctx.beginPath(); ctx.moveTo(-4, 6); ctx.lineTo(-4, -8); ctx.lineTo(7, -10); ctx.lineTo(7, 4); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-6.5, 6.5, 3.6, 2.8, -.4, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(4.5, 4.5, 3.6, 2.8, -.4, 0, 7); ctx.fill();
  } else if (id === "sfx") {   // Lautsprecher mit Wellen
    ctx.beginPath(); ctx.moveTo(-9, -3.5); ctx.lineTo(-5, -3.5); ctx.lineTo(0, -8); ctx.lineTo(0, 8); ctx.lineTo(-5, 3.5); ctx.lineTo(-9, 3.5); ctx.closePath(); ctx.fill();
    if (!aus) { ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(1, 0, 5, -.9, .9); ctx.stroke(); ctx.beginPath(); ctx.arc(1, 0, 9, -.9, .9); ctx.stroke(); }
  }
  if (aus) { ctx.strokeStyle = "#ff5e4e"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(10, 10); ctx.stroke(); }
  ctx.restore();
}
function spielKnopf(b, h, sel, c) {
  const turm = !!b.icon, ab = b.id.startsWith("ab:"), klein = b.w <= 56 && b.h <= 46, an = h || sel;
  const sc = klein ? 7 : 11, kw = (turm || ab) && b.hot ? 18 : 0;
  // Grund: dunkel, zur Themenfarbe getönt, oben eine Lichtkante
  const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  g.addColorStop(0, rgba(c, an ? .34 : .17)); g.addColorStop(.38, "rgba(8,14,11,.9)"); g.addColorStop(1, "rgba(2,5,4,.94)");
  ctx.fillStyle = g; karteForm(b.x, b.y, b.w, b.h, sc, kw); ctx.fill();
  // Wellenstart: ruhiges Pulsieren
  const puls = b.primary ? .5 + .5 * Math.sin((S.realTime || 0) * 3.2) : 0;
  ctx.shadowColor = c; ctx.shadowBlur = sel ? 20 : h ? 16 : b.primary ? 8 + 14 * puls : 0;
  ctx.strokeStyle = an || b.primary ? c : rgba(c, .5); ctx.lineWidth = sel ? 2.6 : an ? 2 : 1.3; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.save(); karteForm(b.x, b.y, b.w, b.h, sc, kw); ctx.clip();
  if (!klein) leiterbahnen(b, c);
  // Lichtkante unten (Themenfarbe), bei Auswahl voll
  const lk = ctx.createLinearGradient(b.x, 0, b.x + b.w, 0); lk.addColorStop(0, rgba(c, 0)); lk.addColorStop(.5, rgba(c, sel ? 1 : an ? .85 : .55)); lk.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = lk; ctx.fillRect(b.x, b.y + b.h - 3, b.w, 3);
  ctx.restore();
  // Kerbe mit Tastenziffer
  if (kw) {
    ctx.fillStyle = rgba(c, an ? .9 : .55); ctx.font = tf(700, 11); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(b.hot, b.x + b.w - kw / 2 + 1, b.y + 5);
  }
  ctx.textBaseline = "middle";
  if (turm) {
    // Emblemplatte (Sechseck) mit Turmbild
    const ex = b.x + 28, ey = b.y + b.h / 2 + 1, er = 23;
    const rg = ctx.createRadialGradient(ex, ey - 6, 2, ex, ey, er); rg.addColorStop(0, rgba(c, an ? .55 : .38)); rg.addColorStop(1, "rgba(4,8,6,.92)");
    ctx.fillStyle = rg; sechseck(ex, ey, er); ctx.fill(); ctx.strokeStyle = rgba(c, an ? .95 : .6); ctx.lineWidth = 1.4; ctx.stroke();
    const im = bild(b.icon);
    if (im) { const s2 = Math.min(38 / im.height, 36 / im.width); ctx.drawImage(im, ex - im.width * s2 / 2, ey - im.height * s2 / 2 - 1, im.width * s2, im.height * s2); }
    ctx.textAlign = "left"; ctx.fillStyle = an ? "#ffffff" : "#e2f2e2"; ctx.font = tf(700, 15); ctx.letterSpacing = "1px";
    ctx.fillText(b.label.split(" ")[0].toUpperCase(), b.x + 57, b.y + 19); ctx.letterSpacing = "0px";
    // Preis als Plakette
    const ok = affordable(b.cost), txt = "$" + b.cost;
    ctx.font = tf(800, 14); const pw = ctx.measureText(txt).width + 14;
    ctx.fillStyle = ok ? "rgba(150,255,90,.14)" : "rgba(255,90,80,.16)"; schraeg(b.x + 55, b.y + 31, pw, 19, 5); ctx.fill();
    ctx.strokeStyle = ok ? "rgba(186,255,112,.55)" : "rgba(255,106,94,.6)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = ok ? "#c4ff7a" : "#ff7a6e"; ctx.fillText(txt, b.x + 62, b.y + 41);
  } else if (ab) {
    const key = b.id.slice(3), rest = S.abilities[key] || 0;
    if (b.cd > 0) {   // Füllstand von unten: wie weit die Fähigkeit geladen ist
      ctx.save(); karteForm(b.x, b.y, b.w, b.h, sc, kw); ctx.clip();
      ctx.fillStyle = rgba(c, .16); const fh = (b.h - 4) * (1 - b.cd); ctx.fillRect(b.x, b.y + b.h - fh, b.w, fh);
      ctx.fillStyle = c; ctx.fillRect(b.x, b.y + b.h - 3, b.w * (1 - b.cd), 3);
      ctx.restore();
    }
    ctx.textAlign = "center"; ctx.fillStyle = "#f2fff0"; ctx.font = tf(700, 14); ctx.letterSpacing = "1px";
    ctx.fillText(b.label.toUpperCase(), b.x + b.w / 2 - 4, b.y + 22); ctx.letterSpacing = "0px";
    ctx.fillStyle = b.cd > 0 ? rgba(c, .85) : c; ctx.font = tf(800, 15);
    if (b.cd <= 0) { ctx.shadowColor = c; ctx.shadowBlur = 10; }
    ctx.fillText(b.cd > 0 ? Math.ceil(rest) + "s" : "READY", b.x + b.w / 2, b.y + 42); ctx.shadowBlur = 0;
  } else if (klein) {
    knopfSymbol(b.id, String(b.label).startsWith("×"), b.x + b.w / 2, b.y + b.h / 2, an ? "#ffffff" : rgba(c, .95));
    if (!["pause", "music", "sfx"].includes(b.id)) { ctx.fillStyle = "#fff"; ctx.font = tf(700, 15); ctx.textAlign = "center"; ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2); }
  } else {
    const pfeil = b.id === "wave" && b.primary;
    ctx.textAlign = "center"; ctx.fillStyle = b.primary ? "#ffd2a0" : "#f2fff0"; ctx.font = tf(700, b.w < 90 ? 18 : 19); ctx.letterSpacing = b.w > 120 ? "2px" : "0px";
    ctx.fillText(b.label, b.x + b.w / 2 - (pfeil ? 8 : 0), b.y + b.h / 2 - (b.small ? 7 : 0)); ctx.letterSpacing = "0px";
    if (b.small) { ctx.fillStyle = rgba(c, .75); ctx.font = tf(700, 11); ctx.letterSpacing = "2px"; ctx.fillText(b.small.toUpperCase(), b.x + b.w / 2 - (pfeil ? 8 : 0), b.y + b.h / 2 + 14); ctx.letterSpacing = "0px"; }
    if (pfeil) {   // Doppelpfeil, läuft leicht mit dem Puls
      const px = b.x + b.w - 26 + puls * 4, py = b.y + b.h / 2;
      ctx.strokeStyle = c; ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const d of [0, 8]) { ctx.beginPath(); ctx.moveTo(px - 6 + d, py - 8); ctx.lineTo(px + d, py); ctx.lineTo(px - 6 + d, py + 8); ctx.stroke(); }
    }
    if (b.id === "wave" && !b.primary) {   // Welle läuft: Abtastlinie
      ctx.save(); karteForm(b.x, b.y, b.w, b.h, sc, 0); ctx.clip();
      const t = ((S.realTime || 0) * .6) % 1, sx = b.x + t * b.w; const sg = ctx.createLinearGradient(sx - 30, 0, sx, 0); sg.addColorStop(0, rgba(c, 0)); sg.addColorStop(1, rgba(c, .25));
      ctx.fillStyle = sg; ctx.fillRect(sx - 30, b.y, 30, b.h); ctx.restore();
    }
  }
}

function balken(x, y, w, h, q, farbe, grund = "rgba(0,0,0,.75)") {
  ctx.fillStyle = grund; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = farbe; ctx.fillRect(x, y, w * clamp(q, 0, 1), h);
}

function textMitRand(text, x, y, farbe, groesse, gewicht = 900) {
  ctx.font = f(gewicht, groesse); ctx.lineWidth = Math.max(3, groesse * .22); ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.lineJoin = "round";
  ctx.strokeText(text, x, y); ctx.fillStyle = farbe; ctx.fillText(text, x, y);
}

function weltOverlay() {
  ctx.save();
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  // Lebens- und Schildbalken
  for (const e of S.enemies) {
    if (!e.alive || e.spawnIn > 0) continue;
    const p = karteZuHud(e.x, e.y, (e.def.fly ? 72 : 6) + (e.hudHoehe || 0));
    if (!p) continue;
    const m = hudMassstab(e.x, e.y);
    const w = (e.boss ? 76 : 30) * Math.max(.7, m), yy = p.y - (e.r * 1.25 + 10) * m;
    const hp = e.hp / e.maxHp;
    if (hp < .999 || e.boss || e.shield < e.maxShield) {
      balken(p.x - w / 2, yy, w, e.boss ? 6 : 4, hp, hp > .55 ? "#a8ff62" : hp > .25 ? "#ffd45e" : "#ff4d4d");
      if (e.maxShield) balken(p.x - w / 2, yy - 5, w * (e.shield / e.maxShield), 2.5, 1, "rgba(80,225,255,.95)", "rgba(0,0,0,0)");
    }
    if (e.boss) textMitRand(e.name.toUpperCase(), p.x, yy - 12, "#ffd6f4", 12, 800);
  }
  // Turmstufen und Baufortschritt (Ring mit Restzeit)
  for (const t of S.towers) {
    const p = karteZuHud(t.x, t.y, t.baut > 0 ? 95 : 0);
    if (!p) continue;
    if (t.baut > 0) {
      const q = t.bauFortschritt;
      ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = t.bauArt === "bau" ? "#ffd27a" : t.bauArt === "reparatur" ? "#9fff9a" : "#7fe3ff"; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(p.x, p.y, 15, -Math.PI / 2, -Math.PI / 2 + q * Math.PI * 2); ctx.stroke();
      textMitRand(t.baut.toFixed(1) + "s", p.x, p.y + 1, "#fff", 10, 800);
      continue;
    }
    const m = hudMassstab(t.x, t.y);
    if (t.hp < t.maxHp) {     // Turm-Lebensbalken, sobald beschädigt; blinkt rot bei Treffern
      const q = t.hp / t.maxHp, w = 40 * Math.max(.7, m), p2 = karteZuHud(t.x, t.y, 70) || p;
      balken(p2.x - w / 2, p2.y - 8, w, 4, q, t.getroffen > 0 ? "#ffffff" : q > .6 ? "#8fe0ff" : q > .3 ? "#ffb347" : "#ff4d4d");
      if (q < .3) textMitRand("REPAIR!", p2.x, p2.y - 18, "#ff6a5e", 10, 800);
    }
    for (let i = 0; i < t.level; i++) { ctx.fillStyle = t.def.color; ctx.globalAlpha = .9; ctx.fillRect(p.x - t.level * 5 + i * 10 + 1, p.y + 26 * m, 7, 3); }
    ctx.globalAlpha = 1;
  }
  // Schwebetexte
  for (const fl of S.floaters) {
    const p = karteZuHud(fl.x, fl.y, fl.h);
    if (!p) continue;
    ctx.globalAlpha = clamp(fl.life / fl.max * 1.6, 0, 1);
    textMitRand(fl.text, p.x, p.y, fl.color, fl.size);
  }
  ctx.restore();
}

function kopfleiste() {
  const ch = currentChapter();
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, 56);
  g.addColorStop(0, "rgba(2,5,4,.97)"); g.addColorStop(1, "rgba(2,5,4,.88)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, BASE_W, 56);
  ctx.strokeStyle = ch.color + "55"; ctx.beginPath(); ctx.moveTo(0, 56); ctx.lineTo(BASE_W, 56); ctx.stroke();
  ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.fillStyle = ch.color; ctx.font = f(900, 12); ctx.fillText(`CHAPTER ${ch.id}`, 16, 18);
  ctx.fillStyle = "#ecffe8"; ctx.font = f(800, 16); ctx.fillText(ch.name.toUpperCase(), 16, 38);
  // Geld, Reaktor, Welle, XP
  const felder = [["CREDITS", "$" + S.money, "#baff70"], ["REACTOR", `${S.reactorHp}/${S.reactorMax}`, S.reactorHp / S.reactorMax < .35 ? "#ff5050" : "#7dff8c"], ["WAVE", `${Math.min(S.wave + 2 - ch.waves[0], ch.waves[1] - ch.waves[0] + 1)}/${ch.waves[1] - ch.waves[0] + 1}`, "#e7f4ff"], ["XP", String(S.xp), "#ffe28a"], ["SCORE", String(S.score), "#d6c8ff"]];
  let x = 236;
  for (const [k, v, c] of felder) {
    ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.font = f(700, 10); ctx.fillText(k, x, 16);
    ctx.fillStyle = c; ctx.font = f(900, 19); ctx.fillText(v, x, 37);
    x += k === "REACTOR" ? 130 : 112;
  }
  balken(348, 49, 106, 3, S.reactorHp / S.reactorMax, S.reactorHp / S.reactorMax < .35 ? "#ff5050" : "#7dff8c");
  // nächste Welle: Gegnerbilder
  const w = WAVES[S.wave];
  if (w) {
    ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.font = f(700, 10); ctx.fillText(S.running ? "THIS WAVE" : "NEXT WAVE", 820, 16);
    ctx.fillStyle = w.boss ? "#ff7ad8" : "#dfffe2"; ctx.font = f(800, 13); ctx.fillText(w.title.length > 30 ? w.title.slice(0, 29) + "…" : w.title, 820, 37);
    const wa = WETTERARTEN[S.wetter || "klar"];
    if (wa && wa.n) { ctx.fillStyle = "#9fd8ff"; ctx.font = f(800, 10); ctx.fillText(wa.name + (wa.text ? " · " + wa.text : ""), 820, 52); }
    let ix = 1030;
    for (const typ of [...new Set(w.enemies)].slice(0, 3)) {
      const im = bild("e-" + typ);
      if (im) { const s = 36 / Math.max(im.width, im.height); ctx.drawImage(im, ix - 30, 28 - im.height * s / 2, im.width * s, im.height * s); }
      ix += 22;
    }
  }
  ctx.restore();
}

function turmTafel(t) {
  // eine Zeile über der Bauleiste (keine Tafel über dem Spielfeld)
  ctx.save(); ctx.textAlign = "left"; ctx.textBaseline = "middle";
  textMitRand(t.def.name.toUpperCase() + (t.spec ? "  //  " + SPECS[t.spec].name.toUpperCase() : ""), 16, 626, t.def.color, 13, 800);
  ctx.fillStyle = "rgba(225,240,230,.85)"; ctx.font = f(600, 12);
  ctx.fillText(`L${t.level}/5 · Mounts ${t.mountCount} · Damage ${Math.round(t.damage)} · Delay ${t.delay.toFixed(2)}s · Range ${Math.round(t.range)} · Aim ${TARGET_MODES[t.mode]} · Kills ${t.kills} · U Upgrade · T Ziel · Entf Verkaufen`, 300, 626);
  ctx.restore();
}

// Minikarte unten rechts: Gelände, Wege, Türme, Gegner, Portale, Reaktor, Kamerafeld; Klick setzt den Fokus
export const MINI = { x: 1030, y: 452, b: 240, h: 160 };
function minikarte() {
  const L = S.level;
  if (!L || !minimap) return;
  const b = MINI.b, h = Math.round(b * L.H / L.B);
  MINI.h = h; MINI.y = 606 - h;
  const x0 = MINI.x, y0 = MINI.y, sx = b / L.B, sy = h / L.H;
  ctx.save();
  ctx.globalAlpha = .92; ctx.fillStyle = "rgba(0,0,0,.6)"; roundRect(ctx, x0 - 5, y0 - 5, b + 10, h + 10, 8); ctx.fill();
  ctx.drawImage(minimap.bild, x0, y0, b, h);
  ctx.globalAlpha = 1;
  for (const p of L.portale) { ctx.fillStyle = "#ff4a6a"; ctx.beginPath(); ctx.arc(x0 + p.x * sx, y0 + p.y * sy, 4, 0, 7); ctx.fill(); }
  ctx.fillStyle = "#7dff8c"; ctx.beginPath(); ctx.arc(x0 + L.reaktor.x * sx, y0 + L.reaktor.y * sy, 5, 0, 7); ctx.fill();
  for (const t of S.towers) { ctx.fillStyle = t.def.color; ctx.fillRect(x0 + t.x * sx - 2, y0 + t.y * sy - 2, 4, 4); }
  ctx.fillStyle = "#ff3b3b";
  for (const e of S.enemies) if (e.alive && e.spawnIn <= 0) ctx.fillRect(x0 + e.x * sx - 1.2, y0 + e.y * sy - 1.2, e.boss ? 4 : 2.4, e.boss ? 4 : 2.4);
  const f = kameraFussabdruck();
  if (f.length >= 3) { ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.2; ctx.beginPath(); f.forEach((q, i) => (i ? ctx.lineTo(x0 + q.x * sx, y0 + q.y * sy) : ctx.moveTo(x0 + q.x * sx, y0 + q.y * sy))); ctx.closePath(); ctx.stroke(); }
  ctx.strokeStyle = currentChapter().color + "88"; ctx.lineWidth = 1.5; roundRect(ctx, x0 - 5, y0 - 5, b + 10, h + 10, 8); ctx.stroke();
  ctx.restore();
}

function toast() {
  const t = S.toast;
  if (!t) return;
  const a = clamp(Math.min(t.life, t.max - t.life) * 4, 0, 1);
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = t.color; ctx.shadowBlur = 24;
  textMitRand(t.text, BASE_W / 2, 118, "#ffffff", 34);
  ctx.shadowBlur = 0;
  if (t.sub) textMitRand(t.sub, BASE_W / 2, 152, t.color, 16, 700);
  ctx.restore();
}

function tippZeichnen() {
  const t = S.tipp;
  if (!t) return;
  t.t0 = t.t0 || performance.now();
  t.life = t.max - (performance.now() - t.t0) / 1000;    // Echtzeit
  if (t.life <= 0) { S.tipp = null; return; }
  const a = clamp(Math.min(t.life, t.max - t.life) * 3, 0, 1);
  ctx.save(); ctx.globalAlpha = a * .92; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = f(800, 15); const w = Math.min(1100, ctx.measureText(t.text).width + 48);
  ctx.fillStyle = "rgba(10,14,12,.85)"; ctx.strokeStyle = t.farbe; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(BASE_W / 2 - w / 2, 176, w, 36, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = t.farbe; ctx.fillText(t.text, BASE_W / 2, 195);
  ctx.restore();
}

function spielHud() {
  tippZeichnen();
  weltOverlay();
  kopfleiste();
  // Bauleiste
  ctx.save();
  const g = ctx.createLinearGradient(0, 608, 0, BASE_H);
  g.addColorStop(0, "rgba(2,5,4,0)"); g.addColorStop(.12, "rgba(2,5,4,.9)"); g.addColorStop(1, "rgba(2,5,4,.97)");
  ctx.fillStyle = g; ctx.fillRect(0, 608, BASE_W, 112);
  ctx.restore();
  for (const b of S.buttons) if (!b.circle) button(b);
  if (S.selectedTower) turmTafel(S.selectedTower);
  else {
    const d = SIGNALS[S.selectedBuild];
    ctx.save(); ctx.textAlign = "left"; ctx.textBaseline = "middle";
    textMitRand(`${d.name} — ${d.role}`, 16, 626, d.color, 13, 800);
    ctx.fillStyle = "rgba(220,235,225,.7)"; ctx.font = f(600, 11);
    ctx.fillText(S.buildMode ? "BAUMODUS: grüne Felder = baubar · Linksklick baut · Rechtsklick/Esc beendet" : "Links ziehen: verschieben · Mitteltaste ziehen: drehen · Rad: Zoom · 1-6 Bauen · Q/W Fähigkeiten · R Reparieren · Leertaste Welle", 330, 626);
    ctx.restore();
  }
  minikarte();
  for (const b of S.buttons) if (b.circle) button(b);
  toast();
  if (S.reactorHp / S.reactorMax < .3 && S.scene === "game") {
    ctx.save(); ctx.globalAlpha = .18 + Math.sin(S.realTime * 6) * .12; ctx.strokeStyle = "#ff2020"; ctx.lineWidth = 18; ctx.strokeRect(0, 0, BASE_W, BASE_H); ctx.restore();
  }
}

function titel(text, x, y, groesse, farbe, glanz) {
  ctx.save(); ctx.shadowColor = glanz; ctx.shadowBlur = 30; ctx.fillStyle = farbe; ctx.font = f(900, groesse); ctx.fillText(text, x, y); ctx.restore();
}

// -- Hauptmenü (Vorlage TerpReactor1, Owner 30.11.2026) ---------------------------------------------------------------------------------------------
const TF = "Bahnschrift, 'Arial Narrow', 'Segoe UI', sans-serif", MF = "Consolas, 'Cascadia Mono', monospace";
const tf = (w, s2, eng = true) => `${w} ${eng ? "condensed " : ""}${s2}px ${TF}`;
function schraeg(x, y, w, h, c) { ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c); ctx.closePath(); }
function hudFeld(x, y, w, h, titelText, farbe = "#6dff5a") {
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, "rgba(10,20,12,.82)"); g.addColorStop(1, "rgba(3,8,5,.88)");
  ctx.fillStyle = g; schraeg(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = "rgba(109,255,90,.28)"; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.strokeStyle = "rgba(109,255,90,.12)"; schraeg(x + 5, y + 5, w - 10, h - 10, 7); ctx.stroke();
  if (titelText) { ctx.fillStyle = farbe; ctx.font = tf(700, 14); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.letterSpacing = "2px"; ctx.fillText(titelText, x + 16, y + 24); ctx.letterSpacing = "0px"; }
  ctx.restore();
}
/** Flammenblatt (Emblem): sieben Fiederblätter, grün leuchtend. */
function emblem(cx, cy, gr, glanz = 18) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.shadowColor = "#5dff3a"; ctx.shadowBlur = glanz;
  const g = ctx.createLinearGradient(0, -gr, 0, gr * .6); g.addColorStop(0, "#b6ff5c"); g.addColorStop(.5, "#3fd62a"); g.addColorStop(1, "#167a12");
  ctx.fillStyle = g;
  for (const [wi, l, b] of [[0, 1.18, .13], [-.36, .98, .115], [.36, .98, .115], [-.78, .74, .095], [.78, .74, .095], [-1.22, .46, .075], [1.22, .46, .075]]) {   // schlanke Fiederblätter, Flammenspitzen
    ctx.save(); ctx.rotate(wi); ctx.beginPath(); ctx.moveTo(0, gr * .25);
    // Fieder mit gezacktem Rand
    const n = 7; for (let k = 0; k <= n; k++) { const t = k / n, yy = gr * .25 - t * gr * l * 1.25, xx = Math.sin(t * Math.PI) * gr * b * (1 + (k % 2) * .25); ctx.lineTo(xx, yy); }
    for (let k = n; k >= 0; k--) { const t = k / n, yy = gr * .25 - t * gr * l * 1.25, xx = -Math.sin(t * Math.PI) * gr * b * (1 + (k % 2) * .25); ctx.lineTo(xx, yy); }
    ctx.fill(); ctx.restore();
  }
  ctx.fillRect(-gr * .03, gr * .2, gr * .06, gr * .45);
  ctx.restore();
}
function symbol(art, cx, cy, r, farbe) {
  ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = farbe; ctx.fillStyle = farbe; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (art === "gefahr") { ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * .95, r * .7); ctx.lineTo(-r * .95, r * .7); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, r * .15, r * .28, 0, 7); ctx.fill(); }
  else if (art === "weiter") { ctx.beginPath(); ctx.moveTo(-r * .6, -r * .7); ctx.lineTo(r * .5, 0); ctx.lineTo(-r * .6, r * .7); ctx.closePath(); ctx.fill(); }
  else if (art === "laden") { ctx.strokeRect(-r * .8, -r * .55, r * 1.6, r * 1.2); ctx.beginPath(); ctx.moveTo(0, -r * .9); ctx.lineTo(0, r * .2); ctx.moveTo(-r * .35, -r * .15); ctx.lineTo(0, r * .2); ctx.lineTo(r * .35, -r * .15); ctx.stroke(); }
  else if (art === "sonne") { ctx.beginPath(); ctx.arc(0, 0, r * .42, 0, 7); ctx.fill(); for (let k = 0; k < 8; k++) { const w = k / 8 * 6.283; ctx.beginPath(); ctx.moveTo(Math.cos(w) * r * .62, Math.sin(w) * r * .62); ctx.lineTo(Math.cos(w) * r, Math.sin(w) * r); ctx.stroke(); } }
  else if (art === "blatt") { ctx.restore(); emblem(cx, cy + r * .1, r * .95, 0); return; }
  else if (art === "zahnrad") { ctx.beginPath(); for (let k = 0; k < 16; k++) { const w = k / 16 * 6.283, rr = k % 2 ? r * .7 : r; ctx.lineTo(Math.cos(w) * rr, Math.sin(w) * rr); } ctx.closePath(); ctx.fill(); ctx.fillStyle = "#07100a"; ctx.beginPath(); ctx.arc(0, 0, r * .32, 0, 7); ctx.fill(); }
  else if (art === "aus") { ctx.beginPath(); ctx.arc(0, r * .08, r * .75, -Math.PI * .32, Math.PI * 1.32); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r * .05); ctx.stroke(); }
  ctx.restore();
}
function menueKnopf(b) {
  const h = S.hover === b, p = b.primary, c = p ? "#ff8a1e" : "#6dff5a";
  ctx.save();
  ctx.globalAlpha = b.disabled ? .45 : 1;
  const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  if (p) { g.addColorStop(0, h ? "rgba(110,48,8,.95)" : "rgba(70,30,6,.92)"); g.addColorStop(1, "rgba(30,10,2,.94)"); }
  else { g.addColorStop(0, h ? "rgba(30,60,30,.9)" : "rgba(16,28,18,.86)"); g.addColorStop(1, "rgba(5,10,7,.9)"); }
  ctx.fillStyle = g; schraeg(b.x, b.y, b.w, b.h, 9); ctx.fill();
  ctx.shadowColor = c; ctx.shadowBlur = p ? (h ? 26 : 16) : (h ? 14 : 0);
  ctx.strokeStyle = p ? c : (h ? "#9dff7a" : "rgba(109,255,90,.4)"); ctx.lineWidth = p ? 2.2 : 1.3; ctx.stroke(); ctx.shadowBlur = 0;
  if (p) { ctx.strokeStyle = "rgba(255,170,90,.35)"; ctx.lineWidth = 1; schraeg(b.x + 5, b.y + 5, b.w - 10, b.h - 10, 6); ctx.stroke(); }
  const ix = b.w > 100;
  if (ix && b.menu) { ctx.strokeStyle = p ? "rgba(255,138,30,.5)" : "rgba(109,255,90,.25)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(b.x + 52, b.y + 8); ctx.lineTo(b.x + 52, b.y + b.h - 8); ctx.stroke(); symbol(b.menu, b.x + 27, b.y + b.h / 2, Math.min(12, b.h * .3), p ? "#ffb15a" : "#7dff62"); }
  ctx.fillStyle = p ? "#ffc27a" : (h ? "#f2ffe8" : "#cfe6cf"); ctx.font = tf(700, p ? 22 : 18); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.letterSpacing = b.w > 100 ? "3px" : "0px";
  ctx.fillText(b.label, b.x + (ix ? 26 : 0) + b.w / 2, b.y + b.h / 2 + 1);
  ctx.letterSpacing = "0px";
  if (p) { ctx.font = tf(700, 22); ctx.fillText(">", b.x + b.w - 30, b.y + b.h / 2 + 1); }
  ctx.restore();
}
let titelBild = null;
function steinTitel() {
  if (titelBild) return titelBild;
  const c = document.createElement("canvas"), k = 2; c.width = 720 * k; c.height = 150 * k;
  const g = c.getContext("2d"); g.scale(k, k);
  g.font = tf(800, 104); g.textBaseline = "alphabetic"; g.letterSpacing = "2px";
  const w1 = g.measureText("TERP").width, w2 = g.measureText("REACTOR").width, lucke = 96, gesamt = w1 + lucke + w2, f = Math.min(1, 700 / gesamt);
  g.save(); g.scale(f, 1);
  g.fillText("TERP", 4, 112); g.fillText("REACTOR", 4 + w1 + lucke, 112);
  g.restore();
  g.globalCompositeOperation = "source-in";
  const gr = g.createLinearGradient(0, 20, 0, 120); gr.addColorStop(0, "#eeeee6"); gr.addColorStop(.55, "#c9c8bd"); gr.addColorStop(1, "#8d8c84"); g.fillStyle = gr; g.fillRect(0, 0, 720, 150);
  g.globalCompositeOperation = "source-atop";
  let sd = 7; const z = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) { g.fillStyle = z() < .7 ? `rgba(40,38,34,${.15 + z() * .5})` : `rgba(255,255,250,${.2 + z() * .3})`; g.fillRect(z() * 720, z() * 150, .6 + z() * 2.2, .6 + z() * 2.2); }
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(50,48,44,${.2 + z() * .3})`; g.lineWidth = .6; g.beginPath(); let x = z() * 720, y = 20 + z() * 100; g.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (z() - .5) * 14; y += (z() - .3) * 10; g.lineTo(x, y); } g.stroke(); }
  titelBild = { bild: c, emblemX: (4 + w1 + lucke / 2) * f };
  return titelBild;
}
const NEWS = () => {
  const ch = CHAPTERS[Math.min(CHAPTERS.length, S.bestChapter) - 1] || CHAPTERS[0];
  const boss = ENEMY[ch.boss];
  return [
    { t: "MUTATION SWARM INCOMING", x: `Level ${ch.id} · ${ch.name}: ${ch.story}` },
    { t: "BOSS THREAT DETECTED", x: boss ? `${boss.name} guards ${ch.name}. Boss waves hit hard — prepare armor-break and crowd control.` : "Strain levels rising. Prepare your defenses." },
    { t: "TOWER ATTACKERS", x: "Some insects stop and bite towers (max 3 per tower). Watch the alarm button — it jumps straight to the fight." },
    { t: "SAVE SLOTS ONLINE", x: "8 save slots between waves: Pause ▸ SAVE GAME. Load from here or from the pause menu." }
  ];
};
const TIPPS = [
  "Combine root control with flame damage: slowed enemies burn longer.",
  "Only Spore Relay, Pulse Lens and Arc Coil can hit flyers.",
  "Repair damaged towers (R) before the next wave arrives.",
  "Seed Mortar splashes groups on the path — place it behind your front line.",
  "Drag with the left mouse button to pan, middle button to rotate, wheel to zoom."
];
function menue() {
  const t = S.realTime;
  ctx.save();
  // Abdunklung: links stark (Lesbarkeit), oben und unten Vignette, leichter Grünstich
  let g = ctx.createLinearGradient(0, 0, 760, 0); g.addColorStop(0, "rgba(0,0,0,.86)"); g.addColorStop(.6, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 760, BASE_H);
  g = ctx.createLinearGradient(0, 0, 0, BASE_H); g.addColorStop(0, "rgba(0,0,0,.55)"); g.addColorStop(.18, "rgba(0,0,0,0)"); g.addColorStop(.72, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.8)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, BASE_W, BASE_H);
  ctx.fillStyle = "rgba(20,60,10,.08)"; ctx.fillRect(0, 0, BASE_W, BASE_H);
  // Rahmenecken
  ctx.strokeStyle = "rgba(109,255,90,.25)"; ctx.lineWidth = 1.2;
  for (const [x, y, sx, sy] of [[10, 10, 1, 1], [BASE_W - 10, 10, -1, 1], [10, BASE_H - 10, 1, -1], [BASE_W - 10, BASE_H - 10, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x, y + sy * 40); ctx.lineTo(x, y); ctx.lineTo(x + sx * 40, y); ctx.stroke(); }
  // Logo oben links
  emblem(46, 42, 22, 14);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#e8eee4"; ctx.font = `italic 800 21px ${TF}`; ctx.letterSpacing = "2px";
  ctx.fillText("INFERNO", 78, 38); ctx.fillText("HARVEST", 78, 62); ctx.letterSpacing = "0px";
  // Integritätsleiste oben mittig
  ctx.font = tf(700, 14); ctx.letterSpacing = "2px"; ctx.fillStyle = "#6dff5a"; ctx.fillText("TERP REACTOR INTEGRITY", 470, 30); ctx.letterSpacing = "0px";
  ctx.fillStyle = "rgba(0,0,0,.6)"; schraeg(466, 40, 330, 12, 4); ctx.fill();
  for (let k = 0; k < 18; k++) { ctx.fillStyle = `rgba(109,255,90,${.75 + Math.sin(t * 3 + k * .5) * .2})`; ctx.beginPath(); ctx.moveTo(470 + k * 18, 49); ctx.lineTo(474 + k * 18, 43); ctx.lineTo(486 + k * 18, 43); ctx.lineTo(482 + k * 18, 49); ctx.fill(); }
  ctx.fillStyle = "#8dff6a"; ctx.font = tf(800, 20); ctx.fillText("100%", 808, 52);
  // Protokollfeld oben rechts
  hudFeld(1000, 16, 262, 54, "");
  ctx.strokeStyle = "#6dff5a"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(1024, 43, 10, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(1024, 43, 4 + Math.sin(t * 4) * 1.5, 0, 7); ctx.fillStyle = "#6dff5a"; ctx.fill();
  ctx.font = `600 12px ${MF}`; ctx.fillStyle = "#b9c9b9"; ctx.fillText(`KAI.ZENITH PROTOCOL v${VERSION}`, 1044, 38);
  ctx.fillText("SIGNAL LINK: ", 1044, 56); ctx.fillStyle = "#6dff5a"; ctx.fillText("ONLINE", 1044 + ctx.measureText("SIGNAL LINK: ").width, 56);
  // Titel: TERP (Emblem) REACTOR, darunter DEFENSE PROTOCOL
  const tb = steinTitel();
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4; ctx.drawImage(tb.bild, 34, 78, 720, 150); ctx.restore();
  emblem(34 + tb.emblemX, 150, 52, 26 + Math.sin(t * 2) * 6);
  ctx.textAlign = "center"; ctx.font = tf(700, 30); ctx.letterSpacing = "11px"; ctx.fillStyle = "#5fe23c"; ctx.shadowColor = "#3dff2a"; ctx.shadowBlur = 10;
  ctx.fillText("DEFENSE PROTOCOL", 398, 232); ctx.shadowBlur = 0; ctx.letterSpacing = "0px";
  ctx.strokeStyle = "#4fc832"; ctx.lineWidth = 2;
  for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(398 + s2 * 215, 220); ctx.lineTo(398 + s2 * 345, 220); ctx.stroke(); ctx.beginPath(); ctx.moveTo(398 + s2 * 215, 226); ctx.lineTo(398 + s2 * 290, 226); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(380, 242); ctx.lineTo(398, 254); ctx.lineTo(416, 242); ctx.stroke(); ctx.beginPath(); ctx.moveTo(300, 244); ctx.lineTo(370, 244); ctx.moveTo(426, 244); ctx.lineTo(496, 244); ctx.stroke();
  // Leitspruch
  ctx.textAlign = "left"; ctx.font = `500 15px ${MF}`; ctx.fillStyle = "#d6dcd2";
  ctx.fillText("The reactor is alive.", 46, 272); ctx.fillText("Protect. Harvest. ", 46, 290); ctx.fillStyle = "#8dff5a"; ctx.fillText("Evolve.", 46 + ctx.measureText("Protect. Harvest. ").width, 290);
  // PROTOCOL NEWS (rechts oben, wechselt alle 7 s)
  const news = NEWS(), ni = Math.floor(t / 7) % news.length, n = news[ni];
  hudFeld(984, 84, 278, 150, "PROTOCOL NEWS");
  ctx.save(); ctx.translate(1006, 150); ctx.strokeStyle = "#ff7a22"; ctx.lineWidth = 2.2; ctx.shadowColor = "#ff6a10"; ctx.shadowBlur = 10;
  for (let k = 0; k < 3; k++) { const w = k / 3 * 6.283 - Math.PI / 2; ctx.beginPath(); ctx.arc(Math.cos(w) * 7, Math.sin(w) * 7, 7, w + 2.2, w + 4.1 + 2.2); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.stroke(); ctx.restore();
  ctx.font = tf(700, 14); ctx.fillStyle = "#ff8a2a"; ctx.letterSpacing = "1px"; ctx.fillText(n.t, 1030, 128); ctx.letterSpacing = "0px";
  ctx.font = `500 11px ${MF}`; ctx.fillStyle = "#b8c6b6";
  umbruch(n.x, 1030, 146, 222, 14, 5);
  for (let k = 0; k < news.length; k++) { ctx.fillStyle = k === ni ? "#6dff5a" : "rgba(160,180,160,.35)"; ctx.beginPath(); ctx.arc(1104 + k * 14, 222, 3.2, 0, 7); ctx.fill(); }
  // SIGNAL MATRIX: die sechs Turmsignale
  hudFeld(500, 566, 520, 128, "");
  ctx.textAlign = "center"; ctx.font = tf(700, 15); ctx.fillStyle = "#6dff5a"; ctx.letterSpacing = "3px"; ctx.fillText("SIGNAL MATRIX", 760, 588); ctx.letterSpacing = "0px";
  const sig = Object.values(SIGNALS), rolle = { ROOT: "CONTROL", FLAME: "DAMAGE", SPORE: "CORRUPTION", PULSE: "DISRUPTION", MORTAR: "ARTILLERY", ARC: "CHAIN" };
  sig.forEach((d, i) => {
    const cx = 545 + i * 86, im = bild(`t-${d.key}-1`);
    if (im) { const sk = Math.min(46 / im.height, 54 / im.width); ctx.save(); ctx.shadowColor = d.color; ctx.shadowBlur = 12; ctx.drawImage(im, cx - im.width * sk / 2, 622 - im.height * sk / 2, im.width * sk, im.height * sk); ctx.restore(); }
    ctx.fillStyle = d.color; ctx.font = tf(800, 14); ctx.fillText(d.name.split(" ")[0].toUpperCase(), cx, 666);
    ctx.fillStyle = "rgba(200,215,200,.6)"; ctx.font = tf(600, 11); ctx.fillText(rolle[d.key] || "", cx, 681);
    if (i) { ctx.fillStyle = "rgba(109,255,90,.35)"; ctx.fillRect(cx - 44, 640, 2, 2); }
  });
  // KAI TIP
  hudFeld(1034, 566, 228, 128, "KAI TIP");
  ctx.textAlign = "left"; ctx.font = `500 11px ${MF}`; ctx.fillStyle = "#b8c6b6";
  umbruch(TIPPS[Math.floor(t / 9) % TIPPS.length], 1050, 610, 140, 14, 5);
  ctx.globalAlpha = .75; emblem(1226, 640, 26, 10); ctx.globalAlpha = 1;
  // Fußzeile
  ctx.textAlign = "right"; ctx.font = `500 11px ${MF}`; ctx.fillStyle = "rgba(190,200,190,.55)";
  ctx.fillText(`BUILD ${VERSION} · KAI WEB3D · KAI-IMAGE · KAI-SYNTH · XP ${S.xp} · BEST LEVEL ${S.bestChapter}`, BASE_W - 18, BASE_H - 12);
  ctx.restore();
  for (const b of S.buttons) button(b);
}
function umbruch(text, x, y, breite, zeile, maxZeilen) {
  const woerter = String(text).split(" "); let z = "", n = 0;
  for (const w of woerter) { const t2 = z ? z + " " + w : w; if (ctx.measureText(t2).width > breite && z) { ctx.fillText(z, x, y + n * zeile); n++; z = w; if (n >= maxZeilen) return; } else z = t2; }
  if (z && n < maxZeilen) ctx.fillText(z, x, y + n * zeile);
}

function seite(titelText, zeilen, akzent = "#69ff66") {
  ctx.save(); ctx.fillStyle = "rgba(0,0,0,.66)"; ctx.fillRect(0, 0, BASE_W, BASE_H); ctx.restore();
  panel(120, 70, 1040, 600, titelText.toUpperCase(), akzent);
  ctx.save(); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#dff6e0"; ctx.font = f(500, 15);
  zeilen.forEach((z, i) => ctx.fillText(z, 160, 130 + i * 26));
  ctx.restore();
}

function forschung() {
  seite("Research Lab", [`XP verfügbar: ${S.xp}   ·   Forschung bleibt über alle Läufe erhalten und kostet nur XP.`]);
  ctx.save(); ctx.textAlign = "center";
  let x = 140;
  for (const [k, r] of Object.entries(RESEARCH)) {
    panel(x, 180, 236, 236, r.name, "#ffe28a");
    const lv = S.shopLevels[k] || 0;
    for (let i = 0; i < r.cap; i++) { ctx.fillStyle = i < lv ? "#ffe28a" : "rgba(255,255,255,.12)"; roundRect(ctx, x + 20 + i * (196 / r.cap), 300, 196 / r.cap - 6, 14, 4); ctx.fill(); }
    ctx.fillStyle = "#e9f5ea"; ctx.font = f(600, 13); ctx.fillText(r.desc, x + 118, 260);
    ctx.fillStyle = "#ffe28a"; ctx.font = f(900, 26); ctx.fillText(`L${lv}`, x + 118, 370);
    x += 256;
  }
  ctx.restore();
  for (const b of S.buttons) button(b);
}

function terpedia() {
  const nr = S.terpediaSeite || 0;
  if (nr > 0) { terpediaKapitel(CHAPTERS[nr - 1]); return; }
  seite("Terpedia · Towers", []);
  ctx.save(); ctx.textAlign = "left"; ctx.textBaseline = "middle";
  let y = 120;
  for (const [k, d] of Object.entries(SIGNALS)) {
    const im = bild(`t-${k}-1`);
    if (im) { const s = 40 / im.height; ctx.drawImage(im, 150, y - 20, im.width * s, 40); }
    ctx.fillStyle = d.color; ctx.font = f(800, 14); ctx.fillText(`${d.hotkey}  ${d.name}  $${d.cost}`, 210, y - 7);
    ctx.fillStyle = "#cfe2d2"; ctx.font = f(500, 12); ctx.fillText(d.role, 210, y + 11);
    y += 52;
  }
  // Natürliche Feinde je Turm
  ctx.fillStyle = "#e8f0e8"; ctx.font = f(800, 14); ctx.fillText("NATURAL ENEMIES (they attack these towers)", 560, 130);
  let ry = 160;
  for (const [k, d] of Object.entries(SIGNALS)) {
    const feinde = Object.entries(FEINDE).filter(([, f2]) => f2.ziel.includes(k)).map(([t]) => ENEMY[t].name);
    ctx.fillStyle = d.color; ctx.font = f(800, 12); ctx.fillText(d.name, 560, ry);
    ctx.fillStyle = "#cfe2d2"; ctx.font = f(500, 11);
    const txt = feinde.join(", "); ctx.fillText(txt.length > 70 ? txt.slice(0, 69) + "…" : txt, 700, ry);
    ry += 26;
  }
  ctx.fillStyle = "#9fd8ff"; ctx.font = f(700, 12);
  ctx.fillText("AIR targets: only Spore Relay, Pulse Lens and Arc Coil. Damaged towers: select and press R (repair).", 560, ry + 16);
  ctx.fillText("Pages ▶: enemies and boss of each level.", 560, ry + 40);
  ctx.restore();  for (const b of S.buttons) button(b);
}

function terpediaKapitel(ch) {
  seite(`Terpedia · Level ${ch.id}: ${ch.name}`, []);
  ctx.save(); ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#e8f0e8"; ctx.font = f(600, 13); ctx.fillText(ch.story || "", 150, 112);
  const typen = [...new Set([...ch.enemyPool, ...ch.specials.filter((t) => !ENEMY[t].boss)]), ch.boss];
  typen.forEach((k, n) => {
    const d = ENEMY[k], im = bild("e-" + k), cx = 150 + (n % 2) * 500, cy = 140 + Math.floor(n / 2) * 104;
    if (im) { const s = 80 / Math.max(im.width, im.height); ctx.drawImage(im, cx, cy + 4, im.width * s, im.height * s); }
    const art = d.boss ? "BOSS" : d.fly ? "AIR" : d.cyber ? "CYBER" : "GROUND";
    ctx.fillStyle = d.boss ? "#ff9ad8" : d.color; ctx.font = f(800, 15); ctx.fillText(d.name, cx + 95, cy + 16);
    ctx.fillStyle = d.fly ? "#9fe8ff" : d.cyber ? "#ffd27a" : d.boss ? "#ff9ad8" : "#cfe8cf"; ctx.font = f(800, 10); ctx.fillText(art + (d.fly && d.cyber ? " · CYBER" : ""), cx + 95, cy + 34);
    ctx.fillStyle = "#b7cdb9"; ctx.font = f(500, 11);
    ctx.fillText(`HP ${d.hp} · ARMOR ${d.armor} · SHIELD ${d.shield} · SPEED ${d.speed}`, cx + 95, cy + 52);
    const fh = { split: "splits on death", regen: "shield regenerates", phase: "phases (dodges)", summon: "summons minions", sprung: "jumps ahead", graben: "burrows (untargetable)" }[d.trait] || "";
    const fb = { wurzeln: "roots towers", brut: "spawns brood", sprint: "sprints", heilwolke: "heals swarm", emp: "EMP stuns towers", feuerball: "fireball overheats towers", festung: "fortress at half HP", tarnung: "cloaks", beben: "quake stuns towers", blink: "blinks ahead", apex: "all abilities" }[d.faehig] || "";
    const fe = FEINDE[k] ? "attacks " + FEINDE[k].ziel.map((t) => SIGNALS[t].name).join(", ") + (FEINDE[k].art === "spucken" ? " (spit)" : " (bite)") : "";
    ctx.fillStyle = "#e0c8ff"; ctx.fillText([fh, fb, fe].filter(Boolean).join(" · "), cx + 95, cy + 70);
  });
  ctx.restore();  for (const b of S.buttons) button(b);
}

function terpediaAlt() {
  ctx.save();
  let ex = 520, ey = 110, n = 0;
  for (const [k, d] of Object.entries(ENEMY)) {
    const im = bild("e-" + k);
    const cx = ex + (n % 3) * 210, cy = ey + Math.floor(n / 3) * 62;
    if (im) { const s = 44 / Math.max(im.width, im.height); ctx.drawImage(im, cx, cy, im.width * s, im.height * s); }
    ctx.fillStyle = d.boss ? "#ff9ad8" : d.color; ctx.font = f(800, 12); ctx.fillText(d.name, cx + 50, cy + 14);
    ctx.fillStyle = "#b7cdb9"; ctx.font = f(500, 10); ctx.fillText(`HP ${d.hp} · ARM ${d.armor} · SH ${d.shield}${d.trait ? " · " + d.trait : ""}`, cx + 50, cy + 31);
    n++;
  }
  ctx.restore();
  for (const b of S.buttons) button(b);
}

function einstellungen() {
  seite("Settings", []);
  ctx.save(); ctx.textAlign = "center"; ctx.fillStyle = "#dff6e0"; ctx.font = f(800, 14);
  ctx.fillText(`MUSIC ${Math.round(S.musicVol * 100)} %`, 480, 345); ctx.fillText(`SFX ${Math.round(S.sfxVol * 100)} %`, 800, 345);
  ctx.fillStyle = "rgba(220,235,225,.7)"; ctx.font = f(500, 12);
  ctx.fillText("Tasten: 1-6 Bautyp · Leertaste Welle · G Tempo · Q Nova · W Root Bloom · T Zielwahl · U Upgrade · R Reparieren · Entf Verkaufen · M Musik · N SFX · P/Esc Pause · F Vollbild · A/Tab Alarm", 640, 200);
  ctx.restore();
  for (const b of S.buttons) button(b);
}

function kapitelBild() {
  const ch = currentChapter();
  ctx.save(); ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(0, 0, BASE_W, BASE_H); ctx.restore();
  panel(215, 95, 850, 545, `CHAPTER ${ch.id}`, ch.color);
  ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  titel(ch.name.toUpperCase(), 640, 205, 54, "#fff", ch.color);
  ctx.fillStyle = ch.color; ctx.font = f(900, 18);
  ctx.fillText(`${ch.theme.toUpperCase()} MAP  //  WAVES ${ch.waves[0]}-${ch.waves[1]}  //  DIFFICULTY x${ch.difficulty.toFixed(2)}`, 640, 250);
  if (ch.story) { ctx.fillStyle = "#e8f0e8"; ctx.font = f(600, 15); ctx.fillText(ch.story, 640, 275); }
  const typen = [...new Set([...ch.enemyPool, ...ch.specials.filter((t) => !ENEMY[t].boss)])];
  let x = 640 - typen.length * 38;
  for (const typ of typen) {
    const im = bild("e-" + typ);
    if (im) { const s = 56 / Math.max(im.width, im.height); ctx.drawImage(im, x + 10, 292, im.width * s, im.height * s); }
    ctx.fillStyle = ENEMY[typ].fly ? "#9fe8ff" : ENEMY[typ].cyber ? "#ffd27a" : "#cfe8cf"; ctx.font = f(700, 9);
    ctx.fillText(ENEMY[typ].name.toUpperCase(), x + 38, 360);
    ctx.font = f(800, 8); ctx.fillText(ENEMY[typ].fly ? "AIR" : ENEMY[typ].cyber ? "CYBER" : "GROUND", x + 38, 371);
    x += 76;
  }
  const boss = ENEMY[ch.boss];
  const bim = bild("e-" + ch.boss);
  if (bim) { const s = 92 / Math.max(bim.width, bim.height); ctx.drawImage(bim, 640 - bim.width * s / 2, 370, bim.width * s, bim.height * s); }
  ctx.fillStyle = "#ffd6f4"; ctx.font = f(800, 16); ctx.fillText(`BOSS: ${boss.name.toUpperCase()}`, 640, 488);
  ctx.fillStyle = "#dff6e0"; ctx.font = f(500, 14);
  if (S.lastRelocationRefund) ctx.fillText(`Türme verlegt: $${S.lastRelocationRefund} gutgeschrieben`, 640, 518);
  ctx.fillText(`Nächste Welle: ${WAVES[S.wave]?.title || "-"}`, 640, 540);
  ctx.restore();
  for (const b of S.buttons) button(b);
}

function ende(titelText, sub, farbe) {
  ctx.save(); ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(0, 0, BASE_W, BASE_H);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  titel(titelText, 640, 220, 66, "#fff", farbe);
  ctx.fillStyle = "#e0f4e2"; ctx.font = f(500, 18); ctx.fillText(sub, 640, 290);
  ctx.fillStyle = "#ffe28a"; ctx.font = f(900, 24); ctx.fillText("Score " + S.score, 640, 345);
  ctx.fillStyle = "#cfe2d2"; ctx.font = f(600, 15);
  ctx.fillText(`Kills ${S.stats.kills}  ·  Türme ${S.stats.built}  ·  Durchbrüche ${S.stats.leaks}  ·  Schaden ${Math.round(S.stats.dmg).toLocaleString("de-DE")}  ·  +XP gesammelt: ${S.xp}`, 640, 390);
  ctx.restore();
  for (const b of S.buttons) button(b);
}

function slots() {
  ctx.save(); ctx.fillStyle = "rgba(0,0,0,.72)"; ctx.fillRect(0, 0, BASE_W, BASE_H); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const sp = S.slotModus === "save";
  titel(sp ? "SAVE GAME" : "LOAD GAME", 640, 104, 44, "#fff", sp ? "#ff9a3c" : "#69ff66");
  ctx.fillStyle = "rgba(220,235,225,.7)"; ctx.font = f(600, 14);
  ctx.fillText(sp ? (kannSpeichern() ? "Choose a slot (an occupied slot is overwritten)" : "Saving is only possible between waves") : "Choose a saved game", 640, 132);
  ctx.restore();
  for (const b of S.buttons) button(b);
}

function pause() {
  ctx.save(); ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(0, 0, BASE_W, BASE_H); ctx.textAlign = "center";
  titel("PAUSED", 640, 240, 52, "#fff", "#69ff66"); ctx.restore();
  for (const b of S.buttons) button(b);
}

export function laden() {
  // Startbild im Stil der Vorlage TerpReactor2 (Owner 30.11.2026)
  // gerendert (Owner 30.11. abends): die 3D-Szene läuft als Kamerafahrt dahinter; Schleier zieht auf, sobald die Bilder geladen sind
  const t = S.realTime;
  ctx.save();
  const schleier = 1 - clamp((S.loadProgress - .3) / .25, 0, 1) * .62;
  ctx.fillStyle = `rgba(3,6,4,${schleier})`; ctx.fillRect(0, 0, BASE_W, BASE_H);
  let g = ctx.createRadialGradient(640, 360, 220, 640, 360, 820); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.85)"); ctx.fillStyle = g; ctx.fillRect(0, 0, BASE_W, BASE_H);   // Vignette
  g = ctx.createLinearGradient(0, 160, 0, 600); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(.35, "rgba(2,8,3,.55)"); g.addColorStop(.75, "rgba(2,8,3,.5)"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(0, 160, BASE_W, 440);   // Lesbarkeit hinter dem Titel
  g = ctx.createRadialGradient(640, 300, 40, 640, 330, 520); g.addColorStop(0, "rgba(60,140,30,.22)"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, BASE_W, BASE_H);
  const balken = 62 * clamp((S.loadProgress - .2) * 3, 0, 1);   // Kinobalken fahren ein
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, BASE_W, balken); ctx.fillRect(0, BASE_H - balken, BASE_W, balken);
  ctx.strokeStyle = "rgba(109,255,90,.12)"; ctx.lineWidth = 1;
  for (const r of [150, 210, 260]) { ctx.beginPath(); ctx.arc(640, 250, r, Math.PI * 1.05 + Math.sin(t * .3 + r) * .05, Math.PI * 1.95 + Math.sin(t * .3 + r) * .05); ctx.stroke(); }
  for (let i = 0; i < 46; i++) { const x = (i * 197.3 + Math.sin(t * .4 + i) * 20) % 1280, y = 720 - ((t * 14 + i * 61) % 720), a = .2 + (i % 5) * .08; ctx.fillStyle = `rgba(255,${150 + (i % 3) * 40},60,${a})`; ctx.beginPath(); ctx.arc(x, y, 1 + (i % 3) * .5, 0, 6.3); ctx.fill(); }   // Glutfunken
  emblem(640, 262, 125, 30 + Math.sin(t * 2) * 8);
  const tb = steinTitel();
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,.9)"; ctx.shadowBlur = 16; ctx.drawImage(tb.bild, 640 - tb.emblemX - 0, 250, 720, 150); ctx.restore();
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.font = tf(700, 34); ctx.letterSpacing = "12px"; ctx.fillStyle = "#5fe23c"; ctx.shadowColor = "#3dff2a"; ctx.shadowBlur = 12;
  ctx.fillText("DEFENSE PROTOCOL", 646, 450); ctx.shadowBlur = 0; ctx.letterSpacing = "0px";
  ctx.strokeStyle = "#4fc832"; ctx.lineWidth = 2;
  for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(640 + s2 * 245, 438); ctx.lineTo(640 + s2 * 360, 438); ctx.stroke(); }
  // Ladebalken bzw. Startaufforderung
  if (S.loadProgress < 1) {
    const p = clamp(S.loadProgress, 0, 1), bx = 400, by = 522, bw = 480, seg = 40;
    ctx.fillStyle = "rgba(0,0,0,.6)"; schraeg(bx - 6, by - 6, bw + 12, 22, 6); ctx.fill(); ctx.strokeStyle = "rgba(109,255,90,.45)"; ctx.lineWidth = 1; ctx.stroke();
    for (let i = 0; i < seg; i++) {   // Segmente, das vorderste pulsiert
      const f = clamp(p * seg - i, 0, 1); if (f <= 0) break;
      ctx.globalAlpha = i === Math.floor(p * seg) ? .5 + .5 * Math.sin(t * 10) : 1;
      ctx.fillStyle = `rgb(${70 + i * 2},${200 + (i % 4) * 12},${70})`; ctx.shadowColor = "#4dff2a"; ctx.shadowBlur = 8;
      ctx.fillRect(bx + i * bw / seg + 1, by, (bw / seg - 2) * f, 10);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.save(); ctx.translate(bx - 26, by + 5); ctx.rotate(t * 2.4); ctx.strokeStyle = "#6dff5a"; ctx.lineWidth = 2.2;   // drehender Reaktorring
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, 4.4); ctx.stroke(); ctx.rotate(-t * 4.8); ctx.strokeStyle = "rgba(255,180,80,.8)"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 3.6); ctx.stroke(); ctx.restore();
    ctx.textAlign = "left"; ctx.fillStyle = "#cfe6c8"; ctx.font = `600 12px ${MF}`; ctx.letterSpacing = "2px";
    ctx.fillText(`INITIALIZING · ${String(S.loadText || "").toUpperCase()}`, bx, by + 32);
    ctx.textAlign = "right"; ctx.fillStyle = "#8dff6a"; ctx.fillText(`${Math.round(p * 100)} %`, bx + bw, by + 32); ctx.letterSpacing = "0px"; ctx.textAlign = "center";
  } else {
    ctx.save(); ctx.globalAlpha = .75 + Math.sin(t * 3) * .25;
    ctx.fillStyle = "rgba(10,30,10,.6)"; schraeg(455, 505, 370, 52, 9); ctx.fill(); ctx.strokeStyle = "#6dff5a"; ctx.lineWidth = 1.6; ctx.shadowColor = "#5dff3a"; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#8dff6a"; ctx.font = tf(700, 22); ctx.letterSpacing = "3px"; ctx.fillText("PRESS ANY KEY TO INITIATE", 642, 539); ctx.letterSpacing = "0px"; ctx.restore();
  }
  emblem(40, 680, 16, 8);
  ctx.textAlign = "left"; ctx.fillStyle = "#cfd8cc"; ctx.font = `600 13px ${TF}`; ctx.letterSpacing = "1px"; ctx.fillText("INFERNO", 62, 676); ctx.fillText("HARVEST", 62, 692); ctx.letterSpacing = "0px";
  ctx.textAlign = "center"; ctx.font = `500 12px ${MF}`; ctx.fillStyle = "rgba(190,200,190,.7)"; ctx.fillText(`KAI.ZENITH PROTOCOL v${VERSION}  •  KAI WEB3D · KAI-IMAGE · KAI-SYNTH`, 640, 698);
  ctx.textAlign = "right"; ctx.fillText("THE REACTOR IS ALIVE.", 1262, 676); ctx.fillText("PROTECT. HARVEST. EVOLVE.", 1262, 692);
  ctx.restore();
}

export function render() {
  const W = innerWidth, H = innerHeight;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(S.ox, S.oy);
  ctx.scale(S.scale, S.scale);
  const sc = S.scene;
  if (sc === "intro") laden();
  else if (sc === "menu") menue();
  else if (sc === "shop") forschung();
  else if (sc === "terpedia") terpedia();
  else if (sc === "settings") einstellungen();
  else if (sc === "chapter") kapitelBild();
  else if (sc === "game") spielHud();
  else if (sc === "pause") { spielHud(); pause(); toast(); }
  else if (sc === "slots") { if (S.slotZurueck === "pause") spielHud(); slots(); }
  else if (sc === "gameover") { weltOverlay(); ende("CORE BREACH", "Die Grow-Zone wurde überrannt.", "#ff5050"); }
  else if (sc === "victory") { weltOverlay(); ende("HARVEST SECURED", "Alle Mutationswellen wurden neutralisiert.", "#69ff66"); }
  ctx.restore();
}
