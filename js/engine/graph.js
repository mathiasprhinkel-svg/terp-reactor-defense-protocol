/* Zenith Web3D -- Szenengraph. Browser-Seite von `zenith.engine.graph` (Weltmatrizen, Sichtbarkeit, Ebenen, Kameramatrizen) und die Knotenarten,
   die der Renderer zeichnet. Weltmatrix = Eltern * Lokal, Lokal = feste Matrix oder Verschiebung * Drehung * Skalierung; alle Matrizen zeilenweise. */
import * as R from './raum.js';

let laufnummer = 0;
export const MAX_TIEFE = 256;

export class Knoten {
  constructor(id = null) {
    laufnummer += 1;
    this.id = id === null ? `knoten-${laufnummer}` : String(id);
    this.art = 'knoten';
    this.name = this.id;
    this.eltern = null;
    this.kinder = [];
    this.verschiebung = [0, 0, 0];
    this.drehung = [0, 0, 0, 1];
    this.skalierung = [1, 1, 1];
    this.fest = null;                 // feste lokale Matrix (zeilenweise) statt Verschiebung/Drehung/Skalierung
    this.lokal = R.m_einheit();
    this.welt = R.m_einheit();
    this.sichtbar = true;
    this.ebenen = 1;
    this.reihenfolge = 0;             // Zeichenreihenfolge (kleiner zuerst), vor der Sortierung nach Tiefe
    this.schattenWerfen = false;
    this.schattenEmpfangen = false;
    this.aussortieren = true;         // am Sichtkegel
    this.daten = {};
  }

  anhaengen(...kinder) {
    for (const k of kinder) {
      if (!(k instanceof Knoten)) throw new R.RaumFehler('anhaengen: Knoten erwartet');
      let tiefe = 0;
      for (let v = this; v; v = v.eltern) {
        if (v === k) throw new R.RaumFehler(`anhaengen: Zyklus (${k.id} ist Vorfahre von ${this.id})`);
        tiefe += 1;
        if (tiefe >= MAX_TIEFE) throw new R.RaumFehler(`anhaengen: tiefer als ${MAX_TIEFE} Ebenen`);
      }
      if (k.eltern) k.loesen();
      k.eltern = this;
      this.kinder.push(k);
    }
    return this;
  }

  /** Wie anhaengen, aber die Weltlage des Kindes bleibt (als Verschiebung/Drehung/Skalierung; Scherung wird nicht dargestellt). */
  uebernehmen(k) {
    k.weltAktualisieren();
    this.weltAktualisieren();
    const t = R.m_zerlegen(R.m_mal(R.m_invers(this.welt), k.welt));
    this.anhaengen(k);
    k.fest = null;
    [k.verschiebung, k.drehung, k.skalierung] = [t.translation, t.rotation, t.scale];
    return this;
  }

  loesen() {
    if (this.eltern) {
      const i = this.eltern.kinder.indexOf(this);
      if (i >= 0) this.eltern.kinder.splice(i, 1);
      this.eltern = null;
    }
    return this;
  }

  durchlaufen(tun) {
    const stapel = [this];
    while (stapel.length) {
      const k = stapel.pop();
      tun(k);
      for (let i = k.kinder.length - 1; i >= 0; i -= 1) stapel.push(k.kinder[i]);
    }
  }

  /** Nur sichtbare Knoten (ein unsichtbarer Knoten verdeckt seinen ganzen Teilbaum). */
  durchlaufenSichtbar(tun) {
    if (!this.sichtbar) return;
    tun(this);
    for (const k of this.kinder) k.durchlaufenSichtbar(tun);
  }

  suche(id) {
    let fund = null;
    this.durchlaufen((k) => { if (fund === null && k.id === id) fund = k; });
    return fund;
  }

  lokaleMatrix() {
    return this.fest ? this.fest.slice() : R.m_trs(this.verschiebung, this.drehung, this.skalierung);
  }

  /** Welt- und lokale Matrizen dieses Teilbaums (die Eltern gelten als aktuell). */
  aktualisieren() {
    const stapel = [this];
    while (stapel.length) {
      const k = stapel.pop();
      k.lokal = k.lokaleMatrix();
      k.welt = R.m_mal(k.eltern ? k.eltern.welt : R.m_einheit(), k.lokal);
      for (let i = k.kinder.length - 1; i >= 0; i -= 1) stapel.push(k.kinder[i]);
    }
    return this;
  }

  /** Nur die eigene Weltmatrix samt Vorfahren. */
  weltAktualisieren() {
    if (this.eltern) this.eltern.weltAktualisieren();
    this.lokal = this.lokaleMatrix();
    this.welt = R.m_mal(this.eltern ? this.eltern.welt : R.m_einheit(), this.lokal);
    return this;
  }

  weltPosition() { return [this.welt[3], this.welt[7], this.welt[11]]; }
  lokalZuWelt(p) { return R.m_punkt(this.welt, p); }
  weltZuLokal(p) { return R.m_punkt(R.m_invers(this.welt), p); }

  drehen(achse, winkel) {
    this.drehung = R.q_normiert(R.q_mal(this.drehung, R.q_aus_achse(achse, winkel)));
    return this;
  }

  euler(x, y, z, ordnung = 'XYZ') {
    this.drehung = R.q_aus_euler([x, y, z], ordnung);
    return this;
  }

  _weltDrehungSetzen(m) {
    let q = R.q_aus_matrix(m);
    if (this.eltern) q = R.q_mal(R.q_konjugiert(R.m_zerlegen(this.eltern.welt).rotation), q);
    this.drehung = R.q_normiert(q);
    this.weltAktualisieren();
    return this;
  }

  /** +Z des Knotens zeigt auf das Ziel (Weltpunkt); Eltern ohne Scherung vorausgesetzt. */
  blickAuf(ziel, oben = [0, 1, 0]) {
    this.weltAktualisieren();
    return this._weltDrehungSetzen(R.kamera_welt(ziel, this.weltPosition(), oben));
  }

  /** Tiefe Kopie des Teilbaums; Geometrien und Materialien werden geteilt, Skelettverweise bleiben auf die alten Gelenke gerichtet. */
  kopieren() {
    const neu = Object.assign(Object.create(Object.getPrototypeOf(this)), this);
    laufnummer += 1;
    neu.id = `${this.id}~${laufnummer}`;
    neu.eltern = null;
    for (const f of ['verschiebung', 'drehung', 'skalierung', 'lokal', 'welt']) neu[f] = this[f].slice();
    neu.fest = this.fest ? this.fest.slice() : null;
    neu.daten = { ...this.daten };
    for (const f of ['matrizen', 'farben', 'formgewichte']) if (this[f]) neu[f] = this[f].slice();
    neu.kinder = [];
    const paare = new Map();
    for (const k of this.kinder) {
      const kopie = k.kopieren();
      paare.set(k, kopie);
      neu.anhaengen(kopie);
    }
    if (this.stufen) neu.stufen = this.stufen.map((s) => ({ knoten: paare.get(s.knoten), abstand: s.abstand }));
    return neu;
  }
}

export class Gruppe extends Knoten {
  constructor(id = null) { super(id); this.art = 'gruppe'; }
}

/** Wurzel: Hintergrund (linear [r, g, b, a] oder null), Nebel {art: 'linear', farbe, nah, fern} oder {art: 'exponentiell', farbe, dichte}. */
export class Szene extends Knoten {
  constructor(id = 'szene') {
    super(id);
    this.art = 'szene';
    this.hintergrund = null;
    this.nebel = null;
    this.animationen = {};
  }
}

class Zeichenbar extends Knoten {
  constructor(geometrie, material, id) {
    super(id);
    this.geometrie = geometrie;
    this.material = material;
  }
}

export class Netz extends Zeichenbar {
  constructor(geometrie, material, id = null) {
    super(geometrie, material, id);
    this.art = 'netz';
    this.skelett = null;              // {gelenke: [Knoten], invers: [Matrix]}
    this.formgewichte = null;         // Gewichte der Formziele der Geometrie
  }
}

/** modus: 'strecken' (je zwei Punkte), 'zug' (offen), 'ring' (geschlossen). */
export class Linien extends Zeichenbar {
  constructor(geometrie, material, id = null, modus = 'strecken') {
    super(geometrie, material, id);
    if (!['strecken', 'zug', 'ring'].includes(modus)) throw new R.RaumFehler('linien: modus strecken, zug oder ring');
    this.art = 'linien';
    this.modus = modus;
  }
}

export class Punkte extends Zeichenbar {
  constructor(geometrie, material, id = null) { super(geometrie, material, id); this.art = 'punkte'; }
}

/** Zur Kamera gedrehtes Rechteck 1 x 1 um den Anker (0..1, Mitte 0.5). */
export class Sprite extends Zeichenbar {
  constructor(material, id = null) {
    super(null, material, id);
    this.art = 'sprite';
    this.anker = [0.5, 0.5];
    this.winkel = 0;
  }
}

/** Dieselbe Geometrie n-mal; je Instanz eine Matrix (zeilenweise abgelegt) und wahlweise eine Farbe (linear rgb). */
export class InstanzNetz extends Netz {
  constructor(geometrie, material, anzahl, id = null) {
    super(geometrie, material, id);
    if (!Number.isInteger(anzahl) || anzahl < 0 || anzahl > 1000000) throw new R.RaumFehler('instanzen: 0..1000000');
    this.art = 'instanzen';
    this.anzahl = anzahl;
    this.matrizen = new Float32Array(anzahl * 16);
    for (let i = 0; i < anzahl; i += 1) this.matrizen.set(R.m_einheit(), i * 16);
    this.farben = null;
    this.stand = 0;
  }

  setzen(i, matrix, farbe = null) {
    if (!Number.isInteger(i) || i < 0 || i >= this.anzahl) throw new R.RaumFehler(`instanz ${i}: 0..${this.anzahl - 1}`);
    this.matrizen.set(matrix, i * 16);
    if (farbe) {
      if (!this.farben) this.farben = new Float32Array(this.anzahl * 3).fill(1);
      this.farben.set(farbe, i * 3);
    }
    this.stand += 1;
    return this;
  }

  matrix(i) { return Array.from(this.matrizen.subarray(i * 16, i * 16 + 16)); }
}

/** art: 'perspektive' (spanne = vertikaler Winkel in Grad) oder 'ortho' (spanne = Höhe); Blick entlang -Z des Knotens (Kamerakonvention 2). */
export class Kamera extends Knoten {
  constructor(art = 'perspektive', { spanne = 50, nah = 0.1, fern = 1000, id = null } = {}) {
    super(id);
    if (art !== 'perspektive' && art !== 'ortho') throw new R.RaumFehler('kamera: perspektive oder ortho');
    this.art = 'kamera';
    this.projektionsart = art;
    Object.assign(this, { spanne, nah, fern });
    this.maske = 1;                   // gezeichnete Ebenen
  }

  projektion(aspekt) {
    if (this.projektionsart === 'perspektive') return R.perspektive(this.spanne, aspekt, this.nah, this.fern);
    const halb_h = this.spanne / 2.0;
    const halb_b = halb_h * aspekt;
    return R.ortho(-halb_b, halb_b, -halb_h, halb_h, this.nah, this.fern);
  }

  blick() { return R.m_invers(this.welt); }

  matrizen(aspekt) {
    const blick = this.blick();
    const projektion = this.projektion(aspekt);
    return { blick, projektion, blick_projektion: R.m_mal(projektion, blick) };
  }

  /** -Z zeigt zum Ziel. */
  blickAuf(ziel, oben = [0, 1, 0]) {
    this.weltAktualisieren();
    return this._weltDrehungSetzen(R.kamera_welt(this.weltPosition(), ziel, oben));
  }
}

export const LICHT_ARTEN = ['umgebung', 'richtung', 'punkt', 'spot', 'halbkugel'];
/** farbe linear rgb; richtung zeigt ZUM Licht hin (Vertrag der Kernszene), ein Spot strahlt nach -richtung. winkel: halber Öffnungswinkel des Spots in Grad,
    rand 0..1 weicher Anteil; reichweite 0 = unbegrenzt; boden: Bodenfarbe der Halbkugel. */
export class Licht extends Knoten {
  constructor(art, { farbe = [1, 1, 1], intensitaet = 1, richtung = [0, 1, 0], reichweite = 0, winkel = 30, rand = 0, boden = [0, 0, 0], id = null } = {}) {
    super(id);
    if (!LICHT_ARTEN.includes(art)) throw new R.RaumFehler(`licht: eine von ${LICHT_ARTEN.join(', ')}`);
    this.art = 'licht';
    this.lichtart = art;
    Object.assign(this, { farbe, intensitaet, richtung, reichweite, winkel, rand, boden });
    this.schatten = { groesse: 1024, nah: 0.1, fern: 100, ausdehnung: 10, versatz: 0.002, weich: 1 };
  }

  /** Einheitsrichtung zum Licht hin in der Welt. */
  weltRichtung() { return R.v_normiert(R.m_richtung(this.welt, this.richtung)); }
}

/** Stufen aufsteigend nach Abstand; gezeichnet wird die letzte Stufe, deren Abstand nicht größer als der Kameraabstand ist (sonst die erste). */
export class Detailstufen extends Knoten {
  constructor(id = null) { super(id); this.art = 'detailstufen'; this.stufen = []; }

  stufe(knoten, abstand) {
    if (!(abstand >= 0)) throw new R.RaumFehler('detailstufe: Abstand >= 0');
    this.stufen.push({ knoten, abstand });
    this.stufen.sort((a, b) => a.abstand - b.abstand);
    this.anhaengen(knoten);
    return this;
  }

  waehlen(kameraOrt) {
    const d = R.v_abstand(kameraOrt, this.weltPosition());
    let wahl = -1;
    this.stufen.forEach((s, i) => { if (s.abstand <= d) wahl = i; });
    if (wahl < 0 && this.stufen.length) wahl = 0;
    this.stufen.forEach((s, i) => { s.knoten.sichtbar = i === wahl; });
    return wahl;
  }
}

// -- Szene `zenith.engine.szene` als Daten (Gegenstücke zu zenith.engine.graph) ----------------------------------------------------------
export function lokaleMatrixAusDaten(k) {
  if (k.matrix) return R.m_transponiert(k.matrix);
  return R.m_trs(k.translation || [0, 0, 0], k.rotation || [0, 0, 0, 1], k.scale || [1, 1, 1]);
}

export function knotenReihenfolge(szene) {
  const kinder = new Map();
  for (const k of szene.knoten) {
    const e = k.eltern ?? null;
    if (!kinder.has(e)) kinder.set(e, []);
    kinder.get(e).push(k);
  }
  const aus = [];
  const stapel = (kinder.get(null) || []).slice().reverse();
  while (stapel.length) {
    const k = stapel.pop();
    aus.push(k);
    stapel.push(...(kinder.get(k.id) || []).slice().reverse());
  }
  return aus;
}

export function weltmatrizen(szene) {
  const aus = {};
  for (const k of knotenReihenfolge(szene)) {
    const eltern = k.eltern === null || k.eltern === undefined ? R.m_einheit() : aus[k.eltern];
    aus[k.id] = R.m_mal(eltern, lokaleMatrixAusDaten(k));
  }
  return aus;
}

export function zeichenliste(szene, maske = 1) {
  const sichtbar = {};
  const aus = [];
  for (const k of knotenReihenfolge(szene)) {
    sichtbar[k.id] = k.sichtbar !== false && (k.eltern === null || k.eltern === undefined || sichtbar[k.eltern]);
    if ((k.meshes || []).length && sichtbar[k.id] && ((k.ebenen ?? 1) & maske) !== 0) aus.push(k.id);
  }
  return aus;
}

export function szenenBox(szene, maske = 1) {
  const welt = weltmatrizen(szene);
  const index = new Map(szene.knoten.map((k) => [k.id, k]));
  let box = null;
  for (const id of zeichenliste(szene, maske)) {
    for (const nid of index.get(id).meshes) {
      const b = R.box_aus_feld(szene.meshes[nid].punkte.flat());
      if (b !== null) box = R.box_vereinigen(box, R.box_transformieren(b, welt[id]));
    }
  }
  return box;
}
