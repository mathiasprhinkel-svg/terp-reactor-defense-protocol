/* Zenith Web3D -- Materialien, Texturen, Renderziele. Farben linear (0..1); Texturen mit Farbinhalt (Grundfarbe, Emission) sind sRGB, Datenkarten linear. */

export class MaterialFehler extends Error {
  constructor(text) { super(text); this.name = 'MaterialFehler'; }
}

const ARTEN = ['ohne_licht', 'lambert', 'phong', 'physikalisch', 'normalen', 'tiefe', 'linien', 'punkte', 'sprite'];
let laufnummer = 0;

function farbe4(f, was) {
  const c = f.length === 3 ? [...f, 1] : f;
  if (c.length !== 4 || c.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) throw new MaterialFehler(`${was}: drei oder vier Zahlen >= 0 erwartet`);
  return c.map(Number);
}

/** art: ohne_licht | lambert | phong | physikalisch | normalen | tiefe | linien | punkte | sprite. */
export class Material {
  constructor(art = 'physikalisch', werte = {}) {
    if (!ARTEN.includes(art)) throw new MaterialFehler(`material: eine von ${ARTEN.join(', ')}`);
    laufnummer += 1;
    this.id = laufnummer;
    this.art = art;
    this.farbe = [1, 1, 1, 1];
    this.emission = [0, 0, 0];
    this.spiegel = [0.2, 0.2, 0.2];
    this.glanz = 30;
    this.metall = 0;
    this.rauheit = 1;
    this.transparent = false;       // Mischen (sortiert, ohne Tiefe schreiben)
    this.alpha_schwelle = 0;        // > 0: Maske
    this.doppelseitig = false;
    this.tiefe_test = true;
    this.tiefe_schreiben = true;
    this.additiv = false;
    this.nebel = true;
    this.eckfarben = false;
    this.flach = false;
    this.normal_staerke = 1;
    this.ao_staerke = 1;
    this.groesse = 4;                // Punkte: Pixel; Sprite: Weltgröße
    this.rund = false;               // runde Punkte
    this.weich = false;              // Punkte mit weichem Rand (Bokeh, Dunst)
    this.kante = null;               // Kantenleuchten (Fresnel) [r, g, b] linear, mit der Eck-/Instanzfarbe gewichtet; null = aus
    this.kante_exp = 2.5;
    this.karten = { grund: null, normal: null, mr: null, emission: null, ao: null };
    this.belaege = null;              // Gelände: bis zu sechs Beläge (Textur, wiederholend); Gewichte je Ecke in farben (rgba) und uv (xy)
    this.belag_skala = [6, 6, 6, 6, 6, 6];
    this.relief = 0.6;
    this.belag_hell = [1, 1, 1, 1, 1, 1];
    this.triplanar = false;           // Grundtextur über die Weltlage (ohne UV)
    this.tri_skala = 1.5;
    this.relief_karte = false;        // Relief aus der UV-Grundkarte (Amplitude tri_skala)
    this.wind = 0;                    // Schwanken im Wind: Auslenkung = wind * (Höhe über Fuß)^2 (Gras ~0.4, Bäume ~0.006)
    this.durchsicht = false;          // im Sichtkanal Kamera -> Blickpunkt ausgespart (renderer.sicht)
    this.wolken = false;              // Himmelskuppel mit Wolkenschicht (Werte aus renderer.wolken)
    this.wasser = false;              // Wasseroberfläche: karten.grund = Datenkarte (R Tiefe/2, GB Strömung, A Schaum), spiegel = trübe Uferfarbe
    for (const [k, v] of Object.entries(werte)) {
      if (k === 'karten') Object.assign(this.karten, v);
      else if (!(k in this)) throw new MaterialFehler(`material: unbekannter Schlüssel ${k}`);
      else this[k] = v;
    }
    this.farbe = farbe4(this.farbe, 'farbe');
    for (const k of ['metall', 'rauheit']) if (!(this[k] >= 0 && this[k] <= 1)) throw new MaterialFehler(`${k}: 0..1`);
    if (!(this.glanz > 0)) throw new MaterialFehler('glanz: > 0');
    this.stand = 0;
  }

  /** Merkmale für den Programmschlüssel (ohne Werte, die nur Uniforms sind). */
  merkmale() {
    const licht = ['lambert', 'phong', 'physikalisch'].includes(this.art);
    return {
      licht, phong: this.art === 'phong', physikalisch: this.art === 'physikalisch', normalen_als_farbe: this.art === 'normalen',
      tiefe_als_farbe: this.art === 'tiefe', flach: this.flach, eckfarben: this.eckfarben, alpha_maske: this.alpha_schwelle > 0,
      punkte: this.art === 'punkte', punkt_rund: this.art === 'punkte' && this.rund, punkt_weich: this.art === 'punkte' && this.weich, kante: !!this.kante, sprite: this.art === 'sprite',
      karte_grund: !!this.karten.grund, karte_normal: !!this.karten.normal && licht, karte_mr: !!this.karten.mr && this.art === 'physikalisch',
      karte_emission: !!this.karten.emission, karte_ao: !!this.karten.ao && licht, gelaende: !!this.belaege, triplanar: !!this.triplanar && !!this.karten.grund, reliefkarte: !!this.relief_karte && !this.triplanar && !!this.karten.grund, wasser: !!this.wasser && !!this.karten.grund, wolken: !!this.wolken, durchsicht: !!this.durchsicht,
    };
  }

  geaendert() { this.stand += 1; return this; }
}

/** Textur aus RGBA8-Daten (Uint8Array, Zeile 0 oben), einem Bild/einer Leinwand oder einem Renderziel. farbe: true = sRGB-Inhalt. */
export class Textur {
  constructor(quelle, { breite = 0, hoehe = 0, farbe = true, wiederholen = true, filter = 'linear', mipmaps = true, float = false } = {}) {
    if (!['linear', 'naechster'].includes(filter)) throw new MaterialFehler('textur: filter linear oder naechster');
    if (ArrayBuffer.isView(quelle)) {
      if (!(Number.isInteger(breite) && Number.isInteger(hoehe) && breite > 0 && hoehe > 0 && breite <= 8192 && hoehe <= 8192)) throw new MaterialFehler('textur: breite und hoehe 1..8192');
      if (quelle.length !== breite * hoehe * 4) throw new MaterialFehler(`textur: ${breite * hoehe * 4} Werte erwartet`);
    }
    laufnummer += 1;
    this.id = laufnummer;
    Object.assign(this, { quelle, breite, hoehe, farbe, wiederholen, filter, mipmaps, float });
    this.stand = 0;
  }

  geaendert() { this.stand += 1; return this; }
}

/** Ziel zum Rendern in eine Textur; `textur` ist danach als Karte benutzbar. msaa: Zahl der Abtastungen (0 = aus). */
export class RenderZiel {
  constructor(breite, hoehe, { tiefe = true, msaa = 0, float = false } = {}) {
    if (!(Number.isInteger(breite) && Number.isInteger(hoehe) && breite > 0 && hoehe > 0 && breite <= 8192 && hoehe <= 8192)) throw new MaterialFehler('renderziel: breite und hoehe 1..8192');
    if (!Number.isInteger(msaa) || msaa < 0 || msaa > 16) throw new MaterialFehler('renderziel: msaa 0..16');
    Object.assign(this, { breite, hoehe, tiefe, msaa, float });
    this.textur = new Textur(this, { breite, hoehe, farbe: false, wiederholen: false, mipmaps: false, float });
    this.stand = 0;
  }

  groesse(breite, hoehe) {
    if (breite !== this.breite || hoehe !== this.hoehe) {
      this.breite = breite;
      this.hoehe = hoehe;
      this.textur.breite = breite;
      this.textur.hoehe = hoehe;
      this.stand += 1;
    }
    return this;
  }
}

/** Geometrie für den Renderer: flache Felder wie `geometrie.js`, dazu wahlweise farben (rgba je Ecke), tangenten (xyzw), gelenke/gewichte (je 4), formziele [{punkte}]. */
export class Puffergeometrie {
  constructor(g) {
    if (!g || !g.punkte) throw new MaterialFehler('geometrie: punkte erwartet');
    laufnummer += 1;
    this.id = laufnummer;
    this.daten = g;
    this.stand = 0;
    this.box = null;
  }

  geaendert() { this.stand += 1; this.box = null; return this; }
}
