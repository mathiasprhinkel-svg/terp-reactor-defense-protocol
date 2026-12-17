// InfernoHarvest TD – Reactor Protocol: Spielwerte. Spielfeld in Kartenpunkten 1280 x 720 (Logik), dargestellt als 3D-Gelände (1 Einheit = 40 Punkte).
export const VERSION = "3.3.7";
export const BASE_W = 1280;
export const BASE_H = 720;
export const DPR_MAX = 2;
export const EINHEIT = 40;
// Bereich des Spielfelds auf dem Schirm (Basis 1280 x 720): oben die Kopfleiste, unten die Bauleiste
export const FELD_OBEN = 58;
export const FELD_UNTEN = 610;

export const SIGNALS = {
  ROOT:   { key:"ROOT",   name:"Root Lock",    cost:65,  range:128, damage:8,  rate:.92, color:"#68ff64", dark:"#0d4217", role:"slow / bind (ground)", hotkey:"1", boden:true, hp:260, bau:2.5, dreh:0, muendung:[0, 46] },
  FLAME:  { key:"FLAME",  name:"Blaze Core",   cost:80,  range:116, damage:19, rate:.78, color:"#ff7b18", dark:"#561904", role:"burn / armor break (ground)", hotkey:"2", boden:true, hp:300, bau:3.5, dreh:5.5, muendung:[30, 44] },
  SPORE:  { key:"SPORE",  name:"Spore Relay",  cost:90,  range:138, damage:11, rate:.65, color:"#bd63ff", dark:"#2c0d46", role:"poison / chain (air+ground)", hotkey:"3", hp:240, bau:4, dreh:4, muendung:[14, 56] },
  PULSE:  { key:"PULSE",  name:"Pulse Lens",   cost:105, range:150, damage:15, rate:.58, color:"#39dbff", dark:"#083b54", role:"crit / shieldbreak (air+ground)", hotkey:"4", hp:220, bau:5, dreh:7, muendung:[26, 52] },
  MORTAR: { key:"MORTAR", name:"Seed Mortar",  cost:125, range:215, damage:30, rate:1.9, color:"#ffd54a", dark:"#4a3a06", role:"splash / artillery (ground)", hotkey:"5", boden:true, hp:340, minRange:60, splash:64, bau:6, dreh:2.2, muendung:[26, 50] },
  ARC:    { key:"ARC",    name:"Arc Coil",     cost:140, range:132, damage:13, rate:.85, color:"#a9b8ff", dark:"#1b2150", role:"chain lightning (air+ground)", hotkey:"6", hp:280, chains:3, bau:6.5, dreh:0, muendung:[0, 78] }
};

/** Natürliche Feinde je Turm (Owner 30.11.2026): wer welchen Turm angreift, Art (spucken = Geschoss, beissen = aus der Nähe), Schaden je Angriff. */
export const FEINDE = {
  aphid: { ziel: ["ROOT"], art: "beissen", dmg: 6 }, hopper: { ziel: ["ROOT"], art: "beissen", dmg: 8 }, ashCricket: { ziel: ["ROOT"], art: "beissen", dmg: 11 },
  termite: { ziel: ["ROOT", "MORTAR"], art: "beissen", dmg: 12 }, cicada: { ziel: ["ROOT"], art: "spucken", dmg: 14 },
  leech: { ziel: ["FLAME"], art: "spucken", dmg: 12 }, marrowSlug: { ziel: ["FLAME"], art: "spucken", dmg: 22 }, mosquito: { ziel: ["FLAME"], art: "beissen", dmg: 7 },
  ladybug: { ziel: ["SPORE"], art: "beissen", dmg: 9 }, beetle: { ziel: ["SPORE"], art: "beissen", dmg: 12 }, centipede: { ziel: ["SPORE"], art: "beissen", dmg: 20 },
  emberWasp: { ziel: ["SPORE"], art: "beissen", dmg: 14 }, lavaBeetle: { ziel: ["SPORE", "ROOT"], art: "spucken", dmg: 26 }, glowCentipede: { ziel: ["SPORE"], art: "beissen", dmg: 18 },
  glassMoth: { ziel: ["PULSE"], art: "beissen", dmg: 10 }, cinderMoth: { ziel: ["PULSE"], art: "beissen", dmg: 14 }, shadowMoth: { ziel: ["PULSE"], art: "beissen", dmg: 16 },
  firefly: { ziel: ["PULSE"], art: "spucken", dmg: 8 }, wisp: { ziel: ["PULSE"], art: "spucken", dmg: 10 },
  fireAnt: { ziel: ["MORTAR", "SPORE"], art: "beissen", dmg: 18 }, mite: { ziel: ["MORTAR"], art: "beissen", dmg: 7 }, husk: { ziel: ["MORTAR"], art: "beissen", dmg: 16 },
  cyberMite: { ziel: ["ARC"], art: "spucken", dmg: 14 }, cyberSpider: { ziel: ["ARC", "PULSE"], art: "spucken", dmg: 22 }, droneFly: { ziel: ["ARC"], art: "spucken", dmg: 16 },
  mechScarab: { ziel: ["ARC", "MORTAR"], art: "spucken", dmg: 34 }, phaseDrone: { ziel: ["ARC", "PULSE"], art: "spucken", dmg: 20 }, apexHybrid: { ziel: ["ARC", "FLAME", "PULSE"], art: "spucken", dmg: 30 }
};

export const SPECS = {
  POWER:   { key:"POWER",   name:"Overcharge",  desc:"Mehr Schaden, größere Impacts, stärkere Boss-DPS.", color:"#ffb347" },
  CONTROL: { key:"CONTROL", name:"Control Rig", desc:"Mehr Slow/Stun/DoT-Dauer, stärker gegen Rush-Waves.", color:"#76ff83" },
  MULTI:   { key:"MULTI",   name:"Multi Mount", desc:"Zusätzliche Side-Mounts, Split-Shots und Chain-Treffer.", color:"#65ddff" }
};

export const TARGET_MODES = ["FIRST", "STRONG", "CLOSE", "LAST"];

// trait: split (zerfällt in Kleine), regen (Schild lädt nach), phase (weicht Treffern zeitweise aus), summon (Boss ruft Begleiter); fly: schwebt höher
export const ENEMY = {
  aphid:{name:"Aphid Swarm",hp:42,speed:64,reward:7,r:12,color:"#9fff62",armor:0,shield:0,size:1.0},
  mite:{name:"Red Mite",hp:72,speed:84,reward:9,r:11,color:"#ff493d",armor:2,shield:0,size:1.0},
  spore:{name:"Toxic Spore",hp:118,speed:48,reward:12,r:15,color:"#c35cff",armor:1,shield:26,size:1.15,trait:"split",splitInto:"aphid",splitCount:2},
  beetle:{name:"Shield Beetle",hp:185,speed:42,reward:16,r:17,color:"#43ddff",armor:5,shield:58,size:1.3},
  thorn:{name:"Thorn Runner",hp:96,speed:104,reward:12,r:12,color:"#ffd54a",armor:1,shield:0,size:1.05},
  husk:{name:"Bark Husk",hp:285,speed:34,reward:20,r:19,color:"#b38b55",armor:8,shield:18,size:1.45},
  leech:{name:"Reactor Leech",hp:145,speed:66,reward:17,r:14,color:"#ff5ea8",armor:2,shield:38,size:1.15,trait:"regen"},
  wisp:{name:"Phase Wisp",hp:88,speed:126,reward:18,r:10,color:"#e7fbff",armor:0,shield:55,size:1.0,trait:"phase",fly:true},
  scarab:{name:"Iron Scarab",hp:390,speed:39,reward:27,r:20,color:"#8ee7ff",armor:11,shield:86,size:1.5},
  stalker:{name:"Night Stalker",hp:230,speed:76,reward:24,r:15,color:"#8a6dff",armor:4,shield:24,size:1.25,trait:"phase"},

  emberLarva:{name:"Ember Larva",hp:165,speed:72,reward:20,r:14,color:"#ff8d3a",armor:3,shield:10,size:1.2},
  glassMoth:{name:"Glass Moth",hp:135,speed:118,reward:22,r:12,color:"#b8f7ff",armor:0,shield:72,size:1.2,fly:true},
  marrowSlug:{name:"Marrow Slug",hp:520,speed:26,reward:34,r:23,color:"#e4d1a8",armor:14,shield:0,size:1.6,trait:"split",splitInto:"mite",splitCount:3},
  neonTick:{name:"Neon Tick",hp:155,speed:138,reward:26,r:11,color:"#66ffcf",armor:1,shield:34,size:1.0},
  voidSeed:{name:"Void Seed",hp:440,speed:45,reward:36,r:20,color:"#5d4dff",armor:6,shield:140,size:1.5,trait:"regen"},

  // Neue Gegner 30.11.2026 (Owner: 'nicht nur Käfer, nicht nur Bodentruppen, auch Cyberbugs, stimmig zu Thema und Story'); fx: Treffer-/Todesart
  hopper:{name:"Leaf Hopper",hp:70,speed:92,reward:9,r:12,color:"#8cff4a",armor:0,shield:0,size:1.05,trait:"sprung"},
  ladybug:{name:"Bloodspot Ladybug",hp:95,speed:50,reward:11,r:13,color:"#ff3b2f",armor:2,shield:10,size:1.05},
  dragonfly:{name:"Canopy Dragonfly",hp:60,speed:130,reward:11,r:12,color:"#4ac8ff",armor:0,shield:0,size:1.25,fly:true},
  firefly:{name:"Ember Firefly",hp:90,speed:110,reward:13,r:11,color:"#e8ff5a",armor:0,shield:10,size:1.1,fly:true},
  ashCricket:{name:"Ash Cricket",hp:150,speed:80,reward:15,r:14,color:"#a8a098",armor:3,shield:0,size:1.15,trait:"sprung"},
  mosquito:{name:"Marsh Mosquito",hp:70,speed:140,reward:13,r:10,color:"#d0c0a0",armor:0,shield:0,size:1.05,fly:true,trait:"regen"},
  centipede:{name:"Trench Centipede",hp:420,speed:52,reward:30,r:20,color:"#ff8a30",armor:6,shield:0,size:1.7,trait:"graben"},
  termite:{name:"Bone Termite",hp:160,speed:70,reward:15,r:13,color:"#f0e0c0",armor:7,shield:0,size:1.1},
  glowCentipede:{name:"Neon Centipede",hp:380,speed:60,reward:32,r:19,color:"#39ffe0",armor:4,shield:60,size:1.6,trait:"graben"},
  emberWasp:{name:"Ember Wasp",hp:170,speed:120,reward:22,r:13,color:"#ff7a18",armor:2,shield:0,size:1.3,fly:true},
  cinderMoth:{name:"Cinder Moth",hp:210,speed:98,reward:24,r:14,color:"#ffaa55",armor:0,shield:40,size:1.4,fly:true},
  cicada:{name:"Dusk Cicada",hp:260,speed:90,reward:26,r:15,color:"#6a8a50",armor:4,shield:0,size:1.35,fly:true},
  shadowMoth:{name:"Shadow Moth",hp:240,speed:104,reward:26,r:14,color:"#7a4aff",armor:0,shield:30,size:1.4,fly:true,trait:"phase"},
  fireAnt:{name:"Magma Fire Ant",hp:260,speed:96,reward:26,r:13,color:"#ff4a20",armor:6,shield:0,size:1.15},
  lavaBeetle:{name:"Lava Beetle",hp:620,speed:34,reward:40,r:21,color:"#ff6a20",armor:18,shield:60,size:1.6},
  cyberMite:{name:"Cyber Mite",hp:220,speed:92,reward:24,r:12,color:"#5ad8ff",armor:6,shield:40,size:1.1,cyber:true},
  droneFly:{name:"Drone Fly",hp:210,speed:120,reward:28,r:13,color:"#39e6ff",armor:4,shield:80,size:1.3,fly:true,cyber:true},
  mechScarab:{name:"Mech Scarab",hp:760,speed:32,reward:48,r:22,color:"#ff9a40",armor:16,shield:150,size:1.75,cyber:true},
  cyberSpider:{name:"Cyber Spider",hp:480,speed:74,reward:40,r:18,color:"#ff3040",armor:10,shield:80,size:1.6,cyber:true},
  phaseDrone:{name:"Phase Drone",hp:420,speed:112,reward:40,r:14,color:"#a070ff",armor:8,shield:180,size:1.4,fly:true,cyber:true,trait:"phase"},
  apexHybrid:{name:"Apex Hybrid",hp:860,speed:70,reward:60,r:18,color:"#a0ffb0",armor:14,shield:240,size:1.75,cyber:true,trait:"regen"},
  // 11 Endgegner, je Kapitel einer, jeder mit eigener Fähigkeit (faehig, Owner 30.11.2026: '11 Level, 11 Endgegner, 11 Szenarien')
  bossFungus:{name:"Fungus Core",hp:4200,speed:28,reward:240,r:40,color:"#f764ff",armor:12,shield:420,boss:true,size:2.7,trait:"summon",summon:"spore",faehig:"heilwolke"},
  bossStrider:{name:"Glass Strider",hp:3000,speed:46,reward:230,r:36,color:"#b8f7ff",armor:6,shield:260,boss:true,size:2.8,trait:"summon",summon:"glassMoth",faehig:"sprint"},
  bossHive:{name:"Neon Hive Queen",hp:4200,speed:32,reward:300,r:38,color:"#39dbff",armor:8,shield:500,boss:true,size:2.8,trait:"summon",summon:"wisp",faehig:"emp",fly:true},
  bossMantis:{name:"Umbral Mantis",hp:8600,speed:38,reward:420,r:44,color:"#8a6dff",armor:14,shield:600,boss:true,size:3.0,trait:"summon",summon:"stalker",faehig:"tarnung"},
  bossColossus:{name:"Magma Colossus",hp:11000,speed:20,reward:520,r:50,color:"#ff5a35",armor:26,shield:400,boss:true,size:3.2,trait:"split",splitInto:"emberLarva",splitCount:5,faehig:"beben"},
  bossOvergrowth:{name:"Overgrowth Stag",hp:1500,speed:25,reward:145,r:37,color:"#80ff3f",armor:6,shield:160,boss:true,size:2.6,trait:"summon",summon:"aphid",faehig:"wurzeln"},
  bossBrood:{name:"Brood Matriarch",hp:2200,speed:31,reward:190,r:38,color:"#ff5a83",armor:8,shield:220,boss:true,size:2.7,trait:"summon",summon:"emberLarva",faehig:"brut"},
  bossCitadel:{name:"Citadel Rhino",hp:7200,speed:22,reward:360,r:43,color:"#62e6ff",armor:20,shield:800,boss:true,size:2.9,trait:"summon",summon:"scarab",faehig:"festung"},
  bossInferno:{name:"Inferno Scorpion",hp:6400,speed:30,reward:330,r:45,color:"#ff7a18",armor:16,shield:500,boss:true,size:3.0,trait:"summon",summon:"emberLarva",faehig:"feuerball"},
  bossVoid:{name:"Void Weaver",hp:12500,speed:26,reward:560,r:48,color:"#8d6dff",armor:20,shield:1000,boss:true,size:3.1,trait:"summon",summon:"voidSeed",faehig:"blink"},
  bossApex:{name:"Apex Mantis Queen",hp:16000,speed:30,reward:750,r:54,color:"#f2fff0",armor:24,shield:1400,boss:true,size:3.4,trait:"summon",summon:"neonTick",faehig:"apex",fly:true}
};

export const GAME_SPEEDS = [1, 1.5, 2, 3];

// Reaktorfähigkeiten (aktiv, Abklingzeit in Sekunden Spielzeit)
export const ABILITIES = {
  NOVA:   { key:"NOVA",   name:"Nova Pulse", hotkey:"Q", cooldown:45, color:"#9dff6a", desc:"18 % Max-HP Schaden an allen Gegnern (Bosse 6 %)" },
  FREEZE: { key:"FREEZE", name:"Root Bloom", hotkey:"W", cooldown:60, color:"#7ff3ff", desc:"Alle Gegner 4 s stark verlangsamt" }
};

export const CHAPTERS = [
  { id:1, name:"Sprout Breach", theme:"chlorophyll", color:"#69ff66", accent:"#ff7b18", waves:[1,13], difficulty:1.00, story:"The reactor garden wakes. Forest pests swarm the river valley, drawn by the first terpene bloom.", enemyPool:["aphid","hopper","ladybug","beetle","dragonfly"], specials:["mite"], boss:"bossOvergrowth", ground:["#16301a","#244a1f","#0b170b"], path:[[30,410],[160,410],[160,160],[380,160],[380,560],[635,560],[635,245],[880,245],[880,500],[1110,500],[1110,335],[1215,335]] },
  { id:2, name:"Ashen Nursery", theme:"ember", color:"#ff8d3a", accent:"#ffe28a", waves:[14,26], difficulty:1.22, story:"Ash drifts over the nursery. Heat-mutated crickets and fireflies breed in the glowing lava channels.", enemyPool:["emberLarva","ashCricket","firefly","thorn","mite"], specials:["husk"], boss:"bossBrood", ground:["#2e1b12","#43261a","#150a06"], path:[[30,160],[210,160],[210,505],[405,505],[405,250],[650,250],[650,595],[885,595],[885,180],[1110,180],[1110,430],[1215,430]] },
  { id:3, name:"Glassroot Marsh", theme:"glass", color:"#8ee7ff", accent:"#bd63ff", waves:[27,39], difficulty:1.48, story:"Fog lies on the drowned marsh. Bloodsuckers and glass moths rise from the clear water.", enemyPool:["leech","mosquito","glassMoth","spore","wisp"], specials:["marrowSlug"], boss:"bossStrider", ground:["#10262e","#1b3e4a","#071216"], path:[[30,520],[145,520],[145,315],[335,315],[335,110],[560,110],[560,450],[785,450],[785,270],[1015,270],[1015,580],[1215,580]] },
  { id:4, name:"Rootbone Trench", theme:"bone", color:"#e4d1a8", accent:"#68ff64", waves:[40,52], difficulty:1.82, story:"Under the bleached canyon the burrowers dig. Termites and centipedes tunnel toward the core.", enemyPool:["termite","centipede","husk","scarab","thorn"], specials:["marrowSlug"], boss:"bossFungus", ground:["#2e291c","#433a27","#15120b"], path:[[30,330],[105,330],[105,590],[310,590],[310,380],[520,380],[520,170],[745,170],[745,525],[965,525],[965,335],[1215,335]] },
  { id:5, name:"Neon Sporeworks", theme:"neon", color:"#66ffcf", accent:"#39dbff", waves:[53,65], difficulty:2.25, story:"Night in the sporeworks. Everything glows, and the bioluminescent swarm hunts by your light.", enemyPool:["neonTick","glowCentipede","wisp","spore","leech"], specials:["glassMoth"], boss:"bossHive", ground:["#0c2823","#123a33","#05120f"], path:[[30,245],[180,245],[180,585],[390,585],[390,120],[610,120],[610,355],[835,355],[835,610],[1065,610],[1065,220],[1215,220]] },
  { id:6, name:"Charred Canopy", theme:"char", color:"#ff7a18", accent:"#ff493d", waves:[66,78], difficulty:2.75, story:"The canopy burns. Ember wasps and cinder moths ride the smoke above the charred trunks.", enemyPool:["husk","emberWasp","ashCricket","cinderMoth","emberLarva"], specials:["thorn"], boss:"bossInferno", ground:["#261611","#361e14","#100806"], path:[[30,600],[140,600],[140,405],[330,405],[330,205],[565,205],[565,520],[760,520],[760,120],[990,120],[990,390],[1215,390]] },
  { id:7, name:"Ironcap Citadel", theme:"iron", color:"#62e6ff", accent:"#b8f7ff", waves:[79,91], difficulty:3.30, story:"The citadel machines have been hijacked. Cyber mites and drone flies march under steel clouds.", enemyPool:["cyberMite","droneFly","mechScarab","cyberSpider","scarab"], specials:["phaseDrone"], boss:"bossCitadel", ground:["#182029","#25303c","#0a0e12"], path:[[30,120],[255,120],[255,315],[125,315],[125,560],[475,560],[475,370],[730,370],[730,185],[1050,185],[1050,535],[1215,535]] },
  { id:8, name:"Umbral Orchard", theme:"umbra", color:"#8a6dff", accent:"#ff5ea8", waves:[92,104], difficulty:4.00, story:"Dusk in the orchard. Shadow moths and cicadas strike from the violet twilight.", enemyPool:["stalker","shadowMoth","cicada","aphid","leech"], specials:["marrowSlug"], boss:"bossMantis", ground:["#1b152f","#272044","#0b0915"], path:[[30,430],[155,430],[155,230],[350,230],[350,610],[600,610],[600,300],[825,300],[825,80],[1085,80],[1085,455],[1215,455]] },
  { id:9, name:"Molten Mycelium", theme:"molten", color:"#ff5a35", accent:"#ffd54a", waves:[105,117], difficulty:4.85, story:"The volcano erupts. Fire ants and lava beetles crawl out of the molten fungus beds.", enemyPool:["fireAnt","lavaBeetle","cinderMoth","centipede","emberLarva"], specials:["spore"], boss:"bossColossus", ground:["#2e140c","#451d10","#140704"], path:[[30,275],[120,275],[120,85],[415,85],[415,305],[250,305],[250,580],[650,580],[650,210],[930,210],[930,520],[1215,520]] },
  { id:10, name:"Singularity Grove", theme:"singularity", color:"#5d4dff", accent:"#e7fbff", waves:[118,130], difficulty:5.85, story:"Reality folds in the crystal grove. Phase drones and void seeds slip between the worlds.", enemyPool:["voidSeed","phaseDrone","cyberSpider","wisp","glassMoth"], specials:["stalker"], boss:"bossVoid", ground:["#13112f","#1d1945","#070616"], path:[[30,555],[195,555],[195,135],[405,135],[405,405],[600,405],[600,205],[790,205],[790,610],[1015,610],[1015,280],[1215,280]] },
  { id:11, name:"Apex Reactor Bloom", theme:"apex", color:"#f2fff0", accent:"#69ff66", waves:[131,143], difficulty:7.05, story:"The bloom reaches the reactor. Apex hybrids of flesh and machine make their final assault.", enemyPool:["apexHybrid","mechScarab","droneFly","phaseDrone","neonTick","voidSeed"], specials:["bossOvergrowth","bossInferno"], boss:"bossApex", ground:["#1e2820","#2c3a2d","#0c110c"], path:[[30,360],[135,360],[135,155],[315,155],[315,535],[500,535],[500,285],[690,285],[690,95],[890,95],[890,460],[1085,460],[1085,245],[1215,245]] }
];

function pack(types, count, gap, title) {
  const list = Array.isArray(types) ? types : [types];
  return { enemies: list, count, gap, title };
}

function buildWaves() {
  const out = [];
  for (const chapter of CHAPTERS) {
    const chapterLen = chapter.waves[1] - chapter.waves[0] + 1;
    for (let local = 1; local <= chapterLen; local++) {
      const global = chapter.waves[0] + local - 1;
      const p = chapter.enemyPool;
      const s = chapter.specials;
      const scale = chapter.difficulty;
      const count = Math.round((16 + local * 4 + chapter.id * 3) * Math.min(2.4, .92 + scale * .18));
      const gap = Math.max(.14, .57 - local * .018 - chapter.id * .012);
      let wave;
      if (local === chapterLen) {
        wave = pack([chapter.boss, p[local % p.length], s[0] || p[0]], 1 + Math.floor(chapter.id / 4), .95, `BOSS C${chapter.id}: ${ENEMY[chapter.boss].name}`);
        wave.boss = true;
        wave.eliteAdds = Math.round(6 + chapter.id * 2.4);
      } else if (local % 6 === 0) {
        wave = pack([p[0], p[1], p[2], s[0] || p[3]], Math.round(count * 1.25), gap * .82, `C${chapter.id}.${local} Mixed Overrun`);
      } else if (local % 4 === 0) {
        wave = pack([p[local % p.length], s[0] || p[0]], Math.round(count * 1.05), gap * .92, `C${chapter.id}.${local} Elite Hybrid`);
      } else if (local % 3 === 0) {
        wave = pack([p[1], p[3] || p[0], p[4] || p[2]], Math.round(count * 1.12), gap * .88, `C${chapter.id}.${local} Cross-Breed Rush`);
      } else {
        wave = pack(p[(local - 1) % p.length], count, gap, `C${chapter.id}.${local} ${ENEMY[p[(local - 1) % p.length]].name}`);
      }
      // Einstieg (Owner 30.11.2026): die ersten drei Wellen des Spiels kleiner und lockerer, Bauzeit und Lernphase
      if (chapter.id === 1 && local === 2) { wave.enemies = [p[0], p[1], p[0]]; wave.title = `C1.2 ${ENEMY[p[0]].name} & ${ENEMY[p[1]].name}`; }   // Welle 2: Blattläuse mit ersten Zikaden
      if (chapter.id === 1 && local === 3) wave.enemies = [p[0], p[1], p[2]];   // Welle 3: nur leichte Typen, Flieger erst ab Welle 5
      if (chapter.id === 1 && local <= 3) { wave.count = Math.round(wave.count * [.5, .55, .65][local - 1]); wave.gap *= [1.35, 1.35, 1.15][local - 1]; }
      wave.chapter = chapter.id;
      wave.global = global;
      wave.difficulty = scale;
      out.push(wave);
    }
  }
  return out;
}

export const WAVES = buildWaves();

export function chapterForWave(waveIndex) {
  const waveNo = waveIndex + 1;
  return CHAPTERS.find(c => waveNo >= c.waves[0] && waveNo <= c.waves[1]) || CHAPTERS[CHAPTERS.length - 1];
}

export function firstWaveOfChapter(id) {
  const c = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, id - 1))];
  return c.waves[0] - 1;
}
