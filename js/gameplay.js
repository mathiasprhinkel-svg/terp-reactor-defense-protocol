import { wetterWaehlen, WETTERARTEN } from "./wetter.js";
import { chapterForWave as currentChapterFor } from "./config.js";
import { S, resetRuntimeArrays } from "./state.js";
import { SIGNALS, SPECS, ENEMY, WAVES, CHAPTERS, ABILITIES, TARGET_MODES, chapterForWave, firstWaveOfChapter, GAME_SPEEDS } from "./config.js";
import { AudioBus } from "./audio/bus.js";
import { EnemyObj, Tower } from "./entities.js";
import { burst, floatText, ring, fxSprite } from "./fx.js";
import { makeLevel, reactorPos, kannBauen } from "./world.js";
import { speichern } from "./save.js";

export function syncChapterToWave() {
  const chapter = chapterForWave(S.wave);
  if (S.chapter !== chapter.id || !S.level) makeLevel(chapter.id);
  return chapter;
}

export function continueChapter() {
  S.wetter = "klar";
  S.reactorHp = Math.min(S.reactorMax, S.reactorHp + Math.ceil(S.reactorMax * .5));   // neues Level: Reaktor erholt sich um die Hälfte (143 Wellen mit einem 30er-Vorrat waren zu hart, Simulation 30.11.2026)
  syncChapterToWave();
  S.scene = "game";
  S.selectedTower = null;
  AudioBus.sfx("chapter");
  AudioBus.musicMood("ruhe");
}

/** Welle starten. Früher Start (vor Ablauf der Bauzeit) bringt Bonus: 2 Credits je Sekunde, die eine laufende Welle noch dauert, nicht nötig -- fester Bonus. */
export function startWave() {
  if (S.scene !== "game" || S.running || S.wave >= WAVES.length) return;
  syncChapterToWave();
  const w = WAVES[S.wave];
  S.running = true;
  S.spawnLeft = w.count + (w.eliteAdds || 0);
  S.spawnTypes = w.enemies;
  S.spawnGap = w.gap;
  S.spawnTimer = .2;
  S.spawnIndex = 0;
  S.spawnBossesLeft = w.boss ? Math.max(1, w.count) : 0;
  S.spawnEliteAdds = w.eliteAdds || 0;
  if (w.boss) { S.spawnLeft = S.spawnBossesLeft + S.spawnEliteAdds; }
  const ch = currentChapterFor(S.wave);
  const wa = WETTERARTEN[wetterWaehlen(ch, S.wave - (ch.waves[0] - 1))];
  S.toast = { text: w.title, sub: (w.boss ? "Bosswelle" : `${w.count + (w.eliteAdds || 0)} Gegner`) + (wa.n ? `  ·  ${wa.name}${wa.text ? " (" + wa.text + ")" : ""}` : ""), color: w.boss ? "#ff62d8" : "#e9ffc2", life: 2.6, max: 2.6 };
  AudioBus.sfx(w.boss ? "boss" : "wave");
  AudioBus.musicMood(w.boss ? "boss" : "kampf");
}

export function spawnEnemy() {
  const w = WAVES[S.wave];
  const types = S.spawnTypes && S.spawnTypes.length ? S.spawnTypes : ["aphid"];
  let type;
  if (w?.boss && S.spawnBossesLeft > 0) {
    type = types[0];
    S.spawnBossesLeft--;
  } else if (w?.boss && S.spawnEliteAdds > 0) {
    type = types[1 + (S.spawnIndex % Math.max(1, types.length - 1))] || types[0];
    S.spawnEliteAdds--;
  } else {
    type = types[S.spawnIndex % types.length];
  }
  S.spawnIndex++;
  S.enemies.push(new EnemyObj(type, S.wave));
}

export function finishWave() {
  if (!S.running || S.scene !== "game") return;
  if (S.spawnLeft <= 0 && S.enemies.every(e => !e.alive)) {
    S.running = false;
    const bonus = 45 + S.wave * 12 + S.chapter * 18 + S.shopLevels.eco * 10;
    S.money += bonus;
    const xp = 20 + S.wave * 6 + S.chapter * 3;
    S.xp += xp;
    S.toast = { text: "WAVE CLEAR", sub: `+$${bonus}   +${xp} XP`, color: "#baff70", life: 2.2, max: 2.2 };
    AudioBus.sfx("coin");
    S.wave++;
    S.bestWave = Math.max(S.bestWave, S.wave);
    S.selectedTower = null;
    AudioBus.musicMood("ruhe");
    if (S.wave >= WAVES.length) {
      S.scene = "victory";
      AudioBus.sfx("victory");
      speichern();
      return;
    }
    const nextChapter = chapterForWave(S.wave);
    if (nextChapter.id !== S.chapter) {
      S.lastRelocationRefund = S.towers.reduce((sum, t) => sum + t.sell, 0);
      S.money += S.lastRelocationRefund;
      resetRuntimeArrays();
      S.chapter = nextChapter.id;
      S.bestChapter = Math.max(S.bestChapter, S.chapter);
      makeLevel(nextChapter.id);
      S.selectedTower = null;
      S.scene = "chapter";
      AudioBus.sfx("chapter");
    }
    speichern();
    if (S.autoWave && S.scene === "game") S.autoTimer = 3;
  }
}

/** Turm an freier Stelle bauen (Bauprüfung im Gelände); der Bau dauert je Typ (SIGNALS.bau) und wird animiert. */
export function buildTower(key, x, y) {
  const d = SIGNALS[key];
  const pr = kannBauen(x, y);
  if (!pr.ok || S.money < d.cost) {
    AudioBus.sfx("denied");
    floatText(S.money < d.cost ? "NO CREDITS" : pr.grund.toUpperCase(), x, y - 20, "#ff6a5e", 15);
    return false;
  }
  const t = new Tower(key, x, y);
  S.towers.push(t);
  S.money -= d.cost;
  S.stats.built++;
  burst(x, y, 16, "#8a7a5a", 1.1, 110, 4);
  ring(x, y, d.color, 6, 50, .4);
  AudioBus.sfx("click", x);
  return true;
}

export function upgradeBase(t) {
  if (!t || !t.aktiv || t.level >= 5 || S.money < t.upgradeCost) {
    AudioBus.sfx("denied");
    return;
  }
  const c = t.upgradeCost;
  S.money -= c;
  t.level++;
  t.total += c;
  t.sell = Math.round(t.total * .68);
  t.umbauStarten();
  burst(t.x, t.y, 40, t.def.color, 1.8, 170, 30);
  ring(t.x, t.y, t.def.color, 10, 70, .45);
  floatText("BASE L" + t.level, t.x, t.y - 42, t.def.color);
  AudioBus.sfx("upgrade", t.x, t.y);
}

export function upgradeSpec(t, k) {
  if (!t || !t.aktiv || !SPECS[k] || t.specLevel[k] >= 3) {
    AudioBus.sfx("denied");
    return;
  }
  const c = t.specCost(k);
  if (S.money < c) {
    AudioBus.sfx("denied");
    return;
  }
  if (t.spec && t.spec !== k && t.specTotal >= 3) {
    AudioBus.sfx("denied");
    floatText("SPEC LOCKED", t.x, t.y - 44, "#ff6a5e", 14);
    return;
  }
  S.money -= c;
  t.spec = k;
  t.specLevel[k]++;
  t.umbauStarten();
  t.total += c;
  t.sell = Math.round(t.total * .68);
  burst(t.x, t.y, 44, SPECS[k].color, 1.8, 180, 30);
  floatText(SPECS[k].name + " +", t.x, t.y - 44, SPECS[k].color);
  AudioBus.sfx("upgrade", t.x, t.y);
}

/** Reparatur (Owner 30.11.2026): nur beschädigt, aktiv und bezahlbar. */
export function repairTower(t) {
  if (!t || !t.aktiv || t.hp >= t.maxHp) { AudioBus.sfx("denied"); return; }
  const c = t.reparaturKosten;
  if (S.money < c) { AudioBus.sfx("denied"); floatText("NEED $" + c, t.x, t.y - 44, "#ff6a5e", 14); return; }
  S.money -= c;
  t.reparaturStarten();
  floatText("REPAIR -$" + c, t.x, t.y - 44, "#ffe08a", 15);
  AudioBus.sfx("build", t.x, t.y);
}

export function sellTower(t) {
  if (!t) return;
  // Verkauf im Bau: volle Rückerstattung des Baupreises
  const erloes = t.bauArt === "bau" && t.baut > 0 ? t.def.cost : Math.round(t.sell * (.5 + .5 * t.hp / t.maxHp));   // beschädigt weniger wert
  S.money += erloes;
  S.towers = S.towers.filter(x => x !== t);
  S.selectedTower = null;
  burst(t.x, t.y, 22, "#ffe28a", 1.15, 120, 20);
  floatText("SELL +" + erloes, t.x, t.y - 25, "#ffe28a");
  AudioBus.sfx("sell", t.x, t.y);
}

export function cycleTargetMode(t) {
  if (!t) return;
  t.mode = (t.mode + 1) % TARGET_MODES.length;
  floatText("TARGET " + TARGET_MODES[t.mode], t.x, t.y - 44, "#d6f8ff", 14);
  AudioBus.sfx("click", t.x, t.y);
}

/** Neues Spiel ab Kapitel `kapitel` (nur freigeschaltete Kapitel; Startgeld wächst mit dem Kapitel). */
export function resetGame(kapitel = 1) {
  S.wetter = "klar";
  kapitel = Math.max(1, Math.min(kapitel, S.bestChapter));
  // Startgeld je Kapitel nach der Simulation (werkzeug/sim.mjs: Rückerstattung beim Kapitelwechsel ch2 6508, ch3 19264, ch4 42663, ch5 80265 bei einfacher Strategie), etwa 60 %
  S.money = kapitel === 1 ? 350 : Math.round(4000 * Math.pow(kapitel - 1, 1.8) / 50) * 50;
  S.reactorMax = 30 + S.shopLevels.reactor * 8;
  S.reactorHp = S.reactorMax;
  S.score = 0;
  S.wave = firstWaveOfChapter(kapitel);
  S.chapter = kapitel;
  S.running = false;
  S.paused = false;
  S.spawnLeft = 0;
  S.spawnTypes = ["aphid"];
  S.spawnIndex = 0;
  S.selectedBuild = "ROOT";
  S.selectedTower = null;
  S.abilities = { NOVA: 0, FREEZE: 0 };
  S.stats = { kills: 0, leaks: 0, built: 0, dmg: 0 };
  resetRuntimeArrays();
  makeLevel(kapitel);
  S.buildMode = false;
  S.scene = "game";
  AudioBus.musicMood("ruhe");
}

// Forschung kostet nur XP (Fehler 2.8.0: Credits aus dem letzten Lauf wurden im Menü verrechnet)
export const RESEARCH = {
  reactor: { name: "REACTOR HULL", cap: 5, desc: "+8 Reaktor-Integrität je Stufe" },
  dmg: { name: "TOWER DAMAGE", cap: 6, desc: "+8 % Schaden aller Türme" },
  speed: { name: "FIRE RATE", cap: 6, desc: "+4 % Feuerrate" },
  eco: { name: "HARVEST YIELD", cap: 5, desc: "+6 % Beute, +10 Wellenbonus" }
};
export const researchCost = (type) => 60 + (S.shopLevels[type] || 0) * 55;

export function applyResearch(type) {
  const r = RESEARCH[type];
  if (!r) return false;
  const lvl = S.shopLevels[type] || 0;
  if (lvl >= r.cap) { AudioBus.sfx("denied"); return false; }
  const xpCost = researchCost(type);
  if (S.xp < xpCost) {
    AudioBus.sfx("denied");
    return false;
  }
  S.xp -= xpCost;
  S.shopLevels[type] = lvl + 1;
  AudioBus.sfx("upgrade");
  speichern();
  return true;
}

export function useAbility(key) {
  if (S.scene !== "game") return;
  const a = ABILITIES[key];
  if (!a || S.abilities[key] > 0) { AudioBus.sfx("denied"); return; }
  S.abilities[key] = a.cooldown;
  const r = reactorPos();
  if (key === "NOVA") {
    for (const e of S.enemies) if (e.alive) { e.dmg(e.maxHp * (e.boss ? .06 : .18) + 20, "NOVA"); burst(e.x, e.y, 6, a.color, 1, 90, 14); }
    ring(r.x, r.y, a.color, 20, 1400, 1.1);
    fxSprite("fx-3-5", r.x, r.y, 0, 3, 1.1, { wachs: 6 });
    S.flash = .7; S.shake = 10;
    AudioBus.sfx("nova");
  } else if (key === "FREEZE") {
    for (const e of S.enemies) if (e.alive) { e.slow = Math.max(e.slow, 4); e.slowMul = .25; burst(e.x, e.y, 5, a.color, .8, 60, 10); fxSprite("fx-7-5", e.x, e.y, 0, 1.2, 4, { boden: true, additiv: false, wachs: 1.05 }); }
    ring(r.x, r.y, a.color, 20, 1400, 1.3);
    S.flash = .4;
    AudioBus.sfx("freeze");
  }
  S.toast = { text: a.name.toUpperCase(), sub: a.desc, color: a.color, life: 1.6, max: 1.6 };
}

export function buildAtPointer() {
  return buildTower(S.selectedBuild, S.mouse.x, S.mouse.y);
}

export { CHAPTERS, ENEMY };

// -- Speicherstände (Owner 30.11.2026: 'save game funktion (8 slots)') -------------------------------------------------------------------------------
// Nur zwischen den Wellen: dann gibt es keine Gegner und Geschosse, der Zustand ist vollständig durch Level, Welle, Kasse und Türme beschrieben.
// Das Level entsteht aus der Kapitelnummer deterministisch (makeLevel), Turmpositionen bleiben damit gültig. Wetter würfelt startWave neu.
export const SLOTS = 8;
const SLOT_SCHLUESSEL = "infernoharvest-td-v3-slots";
function slotsLesen() { try { const a = JSON.parse(localStorage.getItem(SLOT_SCHLUESSEL) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } }
export function slotListe() { const a = slotsLesen(); return Array.from({ length: SLOTS }, (_, i) => a[i] || null); }
export function kannSpeichern() { return !!S.level && !S.running && ["game", "pause", "slots"].includes(S.scene) && S.reactorHp > 0; }
export function spielSpeichern(slot) {
  if (!kannSpeichern() || !(slot >= 0 && slot < SLOTS)) { AudioBus.sfx("denied"); return false; }
  const a = slotListe();
  a[slot] = {
    v: 1, zeit: new Date().toISOString(), kapitel: S.chapter, welle: S.wave, geld: S.money, reaktor: S.reactorHp, reaktorMax: S.reactorMax,
    score: S.score, stats: { ...S.stats }, tempo: S.gameSpeedIndex,
    tuerme: S.towers.filter((t) => t.hp > 0).map((t) => ({ key: t.key, x: t.x, y: t.y, level: t.level, spec: t.spec, specLevel: { ...t.specLevel }, mode: t.mode,
      hp: t.hp, maxHp: t.maxHp, kills: t.kills, total: t.total, sell: t.sell }))
  };
  try { localStorage.setItem(SLOT_SCHLUESSEL, JSON.stringify(a)); } catch { AudioBus.sfx("denied"); return false; }
  S.toast = { text: "GAME SAVED", sub: `Slot ${slot + 1} · Chapter ${S.chapter} · Wave ${S.wave + 1}`, color: "#baff70", life: 1.8, max: 1.8 };
  return true;
}
export function spielLaden(slot) {
  const d = slotListe()[slot];
  if (!d || !(d.kapitel >= 1)) { AudioBus.sfx("denied"); return false; }
  S.bestChapter = Math.max(S.bestChapter, d.kapitel);
  resetGame(d.kapitel);
  S.wave = Math.max(firstWaveOfChapter(d.kapitel), Math.min(WAVES.length - 1, d.welle | 0));
  S.money = d.geld | 0; S.reactorMax = d.reaktorMax || S.reactorMax; S.reactorHp = Math.max(1, Math.min(S.reactorMax, d.reaktor | 0));
  S.score = d.score | 0; Object.assign(S.stats, d.stats || {});
  if (Number.isInteger(d.tempo)) { const k = Math.max(0, Math.min(GAME_SPEEDS.length - 1, d.tempo)); S.gameSpeedIndex = k; S.gameSpeed = GAME_SPEEDS[k]; }
  for (const q of d.tuerme || []) {
    if (!SIGNALS[q.key]) continue;
    const t = new Tower(q.key, q.x, q.y);     // wie beim Bauen, aber sofort fertig (keine Bauzeit, keine Kosten)
    Object.assign(t, { level: q.level || 1, spec: q.spec || null, mode: q.mode || 0, kills: q.kills || 0, total: q.total || t.total, sell: q.sell || t.sell, baut: 0, bauMax: 0 });
    Object.assign(t.specLevel, q.specLevel || {});
    t.maxHp = q.maxHp || t.maxHp; t.hp = Math.max(1, Math.min(t.maxHp, q.hp || t.maxHp));
    S.towers.push(t);
  }
  S.version3d++;
  S.toast = { text: "GAME LOADED", sub: `Slot ${slot + 1} · Chapter ${d.kapitel} · Wave ${S.wave + 1}`, color: "#baff70", life: 1.8, max: 1.8 };
  return true;
}
