// Gemeinsamer Spielzustand. Positionen in Kartenpunkten (1280 x 720), Zeiten in Sekunden Spielzeit.
export const S = {
  scale: 1, ox: 0, oy: 0, time: 0, realTime: 0, last: 0, dt: 0.016,
  scene: "intro", money: 300, score: 0, wave: 0, chapter: 1, xp: 0,
  introProgress: 0, reactorMax: 30, reactorHp: 30,
  shopLevels: { reactor: 0, dmg: 0, speed: 0, eco: 0 },
  bestChapter: 1, bestWave: 0,
  running: false, paused: false, autoWave: false, spawnLeft: 0, spawnTypes: ["aphid"], spawnGap: .5, spawnTimer: 0, spawnIndex: 0, spawnBossesLeft: 0, spawnEliteAdds: 0,
  selectedBuild: "ROOT", selectedTower: null, hover: null, mouse: { x: 0, y: 0, sx: 0, sy: 0, down: false, onMap: false },
  level: null, portalIndex: 0, spikes: [], fx: [], towers: [], enemies: [], shots: [], shells: [], particles: [], floaters: [], beams: [], buttons: [], decals: [], pending: [], rings: [],
  shake: 0, flash: 0, audioReady: false, musicEnabled: true, sfxEnabled: true, musicVol: .55, sfxVol: .8,
  gameSpeed: 1, gameSpeedIndex: 0, lastRelocationRefund: 0,
  abilities: { NOVA: 0, FREEZE: 0 },
  stats: { kills: 0, leaks: 0, built: 0, dmg: 0 },
  toast: null, assetsReady: false, loadProgress: 0, loadText: "",
  version3d: 0
};

export function resetRuntimeArrays() {
  for (const k of ["towers", "enemies", "shots", "shells", "particles", "floaters", "beams", "decals", "buttons", "pending", "rings", "spikes", "fx"]) S[k].length = 0;
  S.version3d++;
}
