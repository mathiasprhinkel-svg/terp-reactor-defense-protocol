// InfernoHarvest TD -- Treffer- und Todeseffekte je Gegnerart (Owner 30.11.2026: „Je Gegner verschiedene hurt und kill Animationen und Effekte“).
// Art aus dem Typ: blut (Insekten, Hämolymphe in Typfarbe), mech (Cyberbugs: Funken, Rauch, Trümmer, Explosion), glut (Glut-/Lavawesen: Funkenregen,
// Asche), kristall (Glas/Leere: Splitter), schleim (Egel, Schnecken: Spritzer, Schleimfleck), schatten (Schattenwesen: dunkler Rauch), neon (Leuchtwesen:
// Lichtblitz, Leuchtsporen), sporen (Pilzwesen: Sporenwolke). Die Körperanimation (umkippen, zerfallen, schmelzen, abstürzen …) macht insekten3d.js.
import { S } from "./state.js";
import { burst, smoke, addDecal, ring, fxSprite } from "./fx.js";
import { blitz } from "./scene3d.js";
import { AudioBus } from "./audio/bus.js";

const ART = {
  cyberMite: "mech", droneFly: "mech", mechScarab: "mech", cyberSpider: "mech", phaseDrone: "mech", apexHybrid: "mech", bossCitadel: "mech",
  emberLarva: "glut", firefly: "glut", emberWasp: "glut", cinderMoth: "glut", fireAnt: "glut", lavaBeetle: "glut", ashCricket: "glut", bossInferno: "glut", bossColossus: "glut", bossBrood: "glut",
  glassMoth: "kristall", wisp: "kristall", voidSeed: "kristall", bossVoid: "kristall", bossStrider: "kristall",
  leech: "schleim", marrowSlug: "schleim", mosquito: "blut",
  stalker: "schatten", shadowMoth: "schatten", bossMantis: "schatten",
  neonTick: "neon", glowCentipede: "neon", bossHive: "neon", bossApex: "neon",
  spore: "sporen", bossFungus: "sporen"
};
/** Hämolymphe: grünlich-gelb für die meisten Insekten, sonst Typfarbe abgedunkelt. */
const BLUT = { aphid: "#9adf3a", ladybug: "#e8c040", hopper: "#9adf3a", dragonfly: "#7adfa0", beetle: "#b8d050", thorn: "#d8c040", husk: "#c0a050", mite: "#c03020", termite: "#e0d0a0", centipede: "#d09030", scarab: "#a0c060", cicada: "#a0d060", mosquito: "#b02018", bossOvergrowth: "#9adf3a" };
export const fxArt = (e) => ART[e.type] || "blut";
/** Dauer der Todesanimation je Art (Flieger fallen erst herab). */
export function sterbeDauer(e) {
  const d = { blut: .9, mech: .9, glut: .9, kristall: .4, schleim: 1.1, schatten: 1.0, neon: .55, sporen: .7 }[fxArt(e)];
  return (e.boss ? 1.6 : 1) * (d + (e.def.fly ? .55 : 0));
}
const hoehe = (e) => e.def.fly ? 62 : e.r * .8;

/** Treffer: Spritzer/Funken in Art und Farbe; der Körper zuckt (e.treffer, ausgewertet in insekten3d.js). */
export function trefferFx(e, kind) {
  const h = hoehe(e), a = fxArt(e);
  e.treffer = .16; e.trefferKind = kind;
  switch (a) {
    case "mech": burst(e.x, e.y, 5, Math.random() < .5 ? "#ffd27a" : "#9fe8ff", .7, 170, h); if (Math.random() < .25) smoke(e.x, e.y, 1, "#3a3a3a", h); break;
    case "glut": burst(e.x, e.y, 5, Math.random() < .5 ? "#ff8a30" : "#ffd040", .7, 120, h); break;
    case "kristall": burst(e.x, e.y, 4, "#d8f4ff", .6, 150, h); break;
    case "schleim": burst(e.x, e.y, 4, e.color, .5, 70, h * .6); break;
    case "schatten": smoke(e.x, e.y, 2, "#1a1028", h); break;
    case "neon": burst(e.x, e.y, 4, e.color, .6, 110, h); break;
    case "sporen": smoke(e.x, e.y, 1, "#8a4aa0", h); burst(e.x, e.y, 3, "#c35cff", .5, 60, h); break;
    default: burst(e.x, e.y, 4, BLUT[e.type] || "#9adf3a", .55, 90, h);
  }
}

/** Tod: Effekte je Art; Größe nach Gegnerradius, Endgegner deutlich größer. */
export function todFx(e) {
  const h = hoehe(e), a = fxArt(e), g = e.boss ? 3 : e.r > 18 ? 1.6 : 1;
  e.fxArt = a;
  switch (a) {
    case "mech":
      fxSprite("fx-1-5", e.x, e.y, h, 1.1 * g, .55, { wachs: 1.8 }); burst(e.x, e.y, 26 * g, "#ffd27a", 1.2, 230, h); burst(e.x, e.y, 10 * g, "#9fe8ff", 1, 200, h);
      smoke(e.x, e.y, 8 * g, "#2a2a2a", h); blitz(e.x, e.y, "#ffb060", 6 * g, .25, 30); addDecal(e.x, e.y, "#1a1a1a", e.r * 1.4);
      AudioBus.sfx("explode", e.x, e.y); break;
    case "glut":
      burst(e.x, e.y, 30 * g, "#ff8a30", 1.1, 160, h); burst(e.x, e.y, 12 * g, "#ffe080", .9, 120, h); smoke(e.x, e.y, 6 * g, "#3a3028", h);
      fxSprite("fx-1-7", e.x, e.y, 2, .9 * g, 1.2, { boden: true, wachs: 1.3 }); blitz(e.x, e.y, "#ff7a18", 5 * g, .3, 20); addDecal(e.x, e.y, "#2a1a10", e.r * 1.3); break;
    case "kristall":
      burst(e.x, e.y, 34 * g, "#e0f6ff", 1.2, 240, h); burst(e.x, e.y, 10 * g, e.color, 1, 180, h); ring(e.x, e.y, "#bff0ff", 4, 60 * g, .35);
      blitz(e.x, e.y, "#cfefff", 5 * g, .2, 30); AudioBus.sfx("pulsecrit", e.x, e.y); break;
    case "schleim":
      burst(e.x, e.y, 18 * g, e.color, .8, 90, h * .5); addDecal(e.x, e.y, e.color, e.r * 1.8); break;
    case "schatten":
      smoke(e.x, e.y, 14 * g, "#140c22", h); smoke(e.x, e.y, 6 * g, "#3a2060", h); ring(e.x, e.y, "#6a4aff", 30 * g, 4, .5); break;
    case "neon":
      burst(e.x, e.y, 26 * g, e.color, 1.1, 200, h); ring(e.x, e.y, e.color, 6, 90 * g, .45); blitz(e.x, e.y, e.color, 8 * g, .3, 30); addDecal(e.x, e.y, e.color, e.r * 1.2); break;
    case "sporen":
      smoke(e.x, e.y, 12 * g, "#7a3a90", h); smoke(e.x, e.y, 6 * g, "#c070e0", h); burst(e.x, e.y, 14 * g, "#c35cff", .8, 90, h); addDecal(e.x, e.y, "#4a2060", e.r * 1.5); break;
    default:
      burst(e.x, e.y, 20 * g, BLUT[e.type] || "#9adf3a", .9, 120, h);
      addDecal(e.x, e.y, BLUT[e.type] || "#6a8a20", e.r * 1.3);
  }
  if (e.def.fly) e.absturz = true;
  if (S.particles.length > 1500) S.particles.splice(0, S.particles.length - 1500);
}
