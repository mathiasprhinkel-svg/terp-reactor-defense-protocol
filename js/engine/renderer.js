/* Zenith Web3D -- WebGL2-Renderer (eigener Code). Zeichnet einen Szenengraphen aus graph.js mit Materialien aus material.js: Lichter (Umgebung, Richtung,
   Punkt, Spot, Halbkugel), Schattenkarten (Richtung, Spot), Texturen, Linien, Punkte, Sprites, Instanzen, Haut, Formziele, Nebel, Schnittebenen,
   Rendern in Textur, Nachbearbeitung (Leuchten, Vignette), Ton-Abbildung, Aussortieren am Sichtkegel. Kontextverlust und fehlendes WebGL2 werden im
   Klartext gemeldet. Matrizen kommen zeilenweise aus raum.js und werden beim Hochladen transponiert. */
import * as R from './raum.js';
import * as S from './shader.js';
import { Material, Puffergeometrie, RenderZiel, Textur } from './material.js';

export class RendererFehler extends Error {
  constructor(text) { super(text); this.name = 'RendererFehler'; }
}

const LICHTART = { umgebung: 0, richtung: 1, punkt: 2, spot: 3, halbkugel: 4 };
const TON = { keine: 0, reinhard: 1, aces: 2 };
const ORT = 0, NORMALE = 1, UV = 2, TANGENTE = 3, FARBE = 4, GELENKE = 5, GEWICHTE = 6, INST = 7, INST_FARBE = 11, ZIEL = 12;
const KARTEN = ['grund', 'normal', 'mr', 'emission', 'ao'];
const SPRITE_QUAD = { punkte: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], uv: [0, 1, 1, 1, 1, 0, 0, 0], dreiecke: [0, 1, 2, 0, 2, 3] };

/** Prüft, ob der Browser WebGL2 kann: {webgl2, grund, renderer}. */
export function unterstuetzung() {
  if (typeof document === 'undefined') return { webgl2: false, grund: 'kein Dokument (kein Browser)' };
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return { webgl2: false, grund: 'Der Browser stellt kein WebGL2 bereit (abgeschaltet, Treiber gesperrt oder zu alt).' };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { webgl2: true, grund: '', renderer };
}

function transponiert32(m) {
  const a = new Float32Array(16);
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) a[c * 4 + r] = m[r * 4 + c];
  return a;
}

export class Renderer {
  constructor(leinwand, { antialias = true, alpha = false, erhalten = false, meldung = null } = {}) {
    this.leinwand = leinwand;
    this.meldung = meldung || (() => {});
    const gl = leinwand.getContext('webgl2', { antialias, alpha, preserveDrawingBuffer: erhalten, premultipliedAlpha: false });
    if (!gl) {
      const text = 'WebGL2 ist in diesem Browser nicht verfügbar. Bitte WebGL in den Einstellungen erlauben oder einen aktuellen Browser verwenden.';
      this.meldung(text, 'fehler');
      throw new RendererFehler(text);
    }
    this.gl = gl;
    this.ton = 'keine';
    this.belichtung = 1;
    this.schnittebenen = [];
    this.nachbearbeitung = null;      // {leuchten: {schwelle, staerke}, vignette}
    this.schatten = true;
    this.info = { zeichnungen: 0, dreiecke: 0, aussortiert: 0, programme: 0, ms: 0, bild: 0 };
    this.verloren = false;
    this._neu();
    this._kontextVerloren = (e) => {
      e.preventDefault();
      this.verloren = true;
      this.meldung('Der WebGL-Kontext ist verloren (Grafiktreiber oder zu viele Ansichten). Die Ansicht wartet auf die Wiederherstellung.', 'warnung');
    };
    this._kontextZurueck = () => {
      this._neu();
      this.verloren = false;
      this.meldung('Der WebGL-Kontext ist wiederhergestellt; alle Daten werden neu hochgeladen.', 'info');
    };
    leinwand.addEventListener('webglcontextlost', this._kontextVerloren);
    leinwand.addEventListener('webglcontextrestored', this._kontextZurueck);
  }

  _neu() {
    const gl = this.gl;
    this.programme = new Map();
    this.geometrien = new WeakMap();
    this.texturen = new WeakMap();
    this.ziele = new WeakMap();
    this.instanzen = new WeakMap();
    this.alleGl = new Set();
    this.floatZiel = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.schattenKarten = [];
    this._schattenLeer = null;
    this.gelenkTexturen = new WeakMap();
    this.weisseTextur = this._datenTextur(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.gelenkLeer = this._floatTextur(new Float32Array(16), 4, 1);
    this.spriteGeometrie = new Puffergeometrie(SPRITE_QUAD);
    this.leerVao = gl.createVertexArray();
    this._zustand = { programm: null, vao: null };
  }

  groesse(breite, hoehe, pixelverhaeltnis = 1) {
    const b = Math.max(1, Math.floor(breite * pixelverhaeltnis)), h = Math.max(1, Math.floor(hoehe * pixelverhaeltnis));
    if (this.leinwand.width !== b || this.leinwand.height !== h) {
      this.leinwand.width = b;
      this.leinwand.height = h;
    }
    return this;
  }

  // -- GL-Hilfen ------------------------------------------------------------------------------------------------------
  _merken(obj) { this.alleGl.add(obj); return obj; }

  _uebersetzen(art, text) {
    const gl = this.gl;
    const s = gl.createShader(art);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new RendererFehler(`Shader nicht übersetzbar: ${log}`);
    }
    return s;
  }

  _programm(ecken, flaechen, kennung) {
    if (this.programme.has(kennung)) return this.programme.get(kennung);
    const gl = this.gl;
    const p = gl.createProgram();
    const a = this._uebersetzen(gl.VERTEX_SHADER, ecken), b = this._uebersetzen(gl.FRAGMENT_SHADER, flaechen);
    gl.attachShader(p, a);
    gl.attachShader(p, b);
    gl.linkProgram(p);
    gl.deleteShader(a);
    gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new RendererFehler(`Programm nicht bindbar: ${gl.getProgramInfoLog(p)}`);
    const eintrag = { p, orte: new Map() };
    this.programme.set(kennung, eintrag);
    this.info.programme = this.programme.size;
    return eintrag;
  }

  _ort(pr, name) {
    if (!pr.orte.has(name)) pr.orte.set(name, this.gl.getUniformLocation(pr.p, name));
    return pr.orte.get(name);
  }

  _benutzen(pr) {
    if (this._zustand.programm !== pr) {
      this.gl.useProgram(pr.p);
      this._zustand.programm = pr;
    }
  }

  _datenTextur(daten, b, h) {
    const gl = this.gl;
    const t = this._merken(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, b, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, daten);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  _floatTextur(daten, b, h) {
    const gl = this.gl;
    const t = this._merken(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, b, h, 0, gl.RGBA, gl.FLOAT, daten);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  // -- Geometrie auf der Karte ----------------------------------------------------------------------------------------
  _gpuGeometrie(geo) {
    const gl = this.gl;
    const g = geo instanceof Puffergeometrie ? geo.daten : geo;
    const stand = geo.stand || 0;
    let e = this.geometrien.get(geo);
    if (e && e.stand === stand) return e;
    if (e) this._geometrieLoeschen(e);
    // Die Bindung des Indexpuffers gehört zur gerade gebundenen Eckenbindung (VAO): vor dem Hochladen lösen, sonst überschreibt er die eines anderen Netzes
    gl.bindVertexArray(null);
    this._zustand.vao = null;
    const puffer = {};
    const lade = (name, daten, typ = Float32Array) => {
      if (!daten || !daten.length) return null;
      const b = this._merken(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, daten instanceof typ ? daten : new typ(daten), gl.STATIC_DRAW);
      puffer[name] = b;
      return b;
    };
    lade('ort', g.punkte);
    lade('normale', g.normalen);
    lade('uv', g.uv);
    lade('tangente', g.tangenten);
    lade('farbe', g.farben);
    lade('gelenke', g.gelenke);
    lade('gewichte', g.gewichte);
    const ziele = (g.formziele || []).slice(0, S.MAX_FORMZIELE).map((z, i) => lade(`ziel${i}`, z.punkte));
    let index = null;
    if (g.dreiecke && g.dreiecke.length) {
      index = this._merken(gl.createBuffer());
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.dreiecke instanceof Uint32Array ? g.dreiecke : new Uint32Array(g.dreiecke), gl.STATIC_DRAW);
    }
    const kugel = R.kugel_aus_feld(Array.from(g.punkte));
    e = { stand, puffer, index, anzahl: index ? g.dreiecke.length : g.punkte.length / 3, ecken: g.punkte.length / 3, ziele: ziele.length, kugel, vaos: new Map() };
    this.geometrien.set(geo, e);
    return e;
  }

  _geometrieLoeschen(e) {
    const gl = this.gl;
    for (const b of Object.values(e.puffer)) { gl.deleteBuffer(b); this.alleGl.delete(b); }
    if (e.index) { gl.deleteBuffer(e.index); this.alleGl.delete(e.index); }
    for (const v of e.vaos.values()) gl.deleteVertexArray(v);
  }

  _vao(e, instanz) {
    const gl = this.gl;
    const schl = instanz ? instanz.puffer : 'ohne';
    if (e.vaos.has(schl)) return e.vaos.get(schl);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const attr = (ort, puffer, groesse, konstant) => {
      if (puffer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, puffer);
        gl.enableVertexAttribArray(ort);
        gl.vertexAttribPointer(ort, groesse, gl.FLOAT, false, 0, 0);
      } else {
        gl.disableVertexAttribArray(ort);
        gl.vertexAttrib4f(ort, ...konstant);
      }
    };
    attr(ORT, e.puffer.ort, 3, [0, 0, 0, 1]);
    attr(NORMALE, e.puffer.normale, 3, [0, 0, 1, 0]);
    attr(UV, e.puffer.uv, 2, [0, 0, 0, 0]);
    attr(TANGENTE, e.puffer.tangente, 4, [1, 0, 0, 1]);
    attr(FARBE, e.puffer.farbe, 4, [1, 1, 1, 1]);
    attr(GELENKE, e.puffer.gelenke, 4, [0, 0, 0, 0]);
    attr(GEWICHTE, e.puffer.gewichte, 4, [0, 0, 0, 0]);
    for (let i = 0; i < S.MAX_FORMZIELE; i += 1) attr(ZIEL + i, e.puffer[`ziel${i}`], 3, [0, 0, 0, 0]);
    if (instanz) {
      gl.bindBuffer(gl.ARRAY_BUFFER, instanz.puffer);
      for (let k = 0; k < 4; k += 1) {
        gl.enableVertexAttribArray(INST + k);
        gl.vertexAttribPointer(INST + k, 4, gl.FLOAT, false, 64, k * 16);
        gl.vertexAttribDivisor(INST + k, 1);
      }
      if (instanz.farbpuffer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, instanz.farbpuffer);
        gl.enableVertexAttribArray(INST_FARBE);
        gl.vertexAttribPointer(INST_FARBE, 3, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(INST_FARBE, 1);
      } else {
        gl.disableVertexAttribArray(INST_FARBE);
        gl.vertexAttrib4f(INST_FARBE, 1, 1, 1, 1);
      }
    }
    if (e.index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e.index);
    gl.bindVertexArray(null);
    e.vaos.set(schl, vao);
    return vao;
  }

  _gpuInstanzen(knoten) {
    const gl = this.gl;
    let e = this.instanzen.get(knoten);
    if (e && e.stand === knoten.stand && e.anzahl === knoten.anzahl) return e;
    if (!e) e = { puffer: this._merken(gl.createBuffer()), farbpuffer: null };
    const spalten = new Float32Array(knoten.anzahl * 16);
    let box = null;
    for (let i = 0; i < knoten.anzahl; i += 1) {
      const m = knoten.matrizen.subarray(i * 16, i * 16 + 16);
      spalten.set(transponiert32(m), i * 16);
      box = R.box_vereinigen(box, { min: [m[3], m[7], m[11]], max: [m[3], m[7], m[11]] });
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, e.puffer);
    gl.bufferData(gl.ARRAY_BUFFER, spalten, gl.DYNAMIC_DRAW);
    if (knoten.farben) {
      if (!e.farbpuffer) {
        e.farbpuffer = this._merken(gl.createBuffer());
        const ge = this.geometrien.get(knoten.geometrie);           // die Bindung ohne Farben gilt nicht mehr
        if (ge && ge.vaos.has(e.puffer)) { gl.deleteVertexArray(ge.vaos.get(e.puffer)); ge.vaos.delete(e.puffer); }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, e.farbpuffer);
      gl.bufferData(gl.ARRAY_BUFFER, knoten.farben, gl.DYNAMIC_DRAW);
    }
    let gross = 0;
    for (let i = 0; i < knoten.anzahl; i += 1) {
      const m = knoten.matrizen.subarray(i * 16, i * 16 + 16);
      for (let c = 0; c < 3; c += 1) gross = Math.max(gross, m[c] * m[c] + m[4 + c] * m[4 + c] + m[8 + c] * m[8 + c]);
    }
    Object.assign(e, { stand: knoten.stand, anzahl: knoten.anzahl, box, skala: Math.sqrt(gross) });
    this.instanzen.set(knoten, e);
    return e;
  }

  // -- Texturen ---------------------------------------------------------------------------------------------------------
  _gpuTextur(t) {
    if (!t) return this.weisseTextur;
    if (t.quelle instanceof RenderZiel) return this._gpuZiel(t.quelle).farbe;
    const gl = this.gl;
    let e = this.texturen.get(t);
    if (e && e.stand === t.stand) return e.tex;
    const tex = e ? e.tex : this._merken(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const intern = t.farbe ? gl.SRGB8_ALPHA8 : gl.RGBA8;
    if (ArrayBuffer.isView(t.quelle)) gl.texImage2D(gl.TEXTURE_2D, 0, intern, t.breite, t.hoehe, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.quelle);
    else gl.texImage2D(gl.TEXTURE_2D, 0, intern, gl.RGBA, gl.UNSIGNED_BYTE, t.quelle);
    const wrap = t.wiederholen ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const lin = t.filter === 'linear';
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST);
    if (t.mipmaps) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lin ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lin ? gl.LINEAR : gl.NEAREST);
    }
    this.texturen.set(t, { tex, stand: t.stand });
    return tex;
  }

  _gpuZiel(z) {
    const gl = this.gl;
    let e = this.ziele.get(z);
    if (e && e.stand === z.stand) return e;
    if (e) this._zielLoeschen(e);
    const fmt = z.float && this.floatZiel ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    const farbe = this._merken(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, farbe);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt[0], z.breite, z.hoehe, 0, fmt[1], fmt[2], null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = this._merken(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, farbe, 0);
    let tiefe = null, msFb = null, msFarbe = null;
    if (z.msaa > 0) {
      const proben = Math.min(z.msaa, gl.getParameter(gl.MAX_SAMPLES));
      msFb = this._merken(gl.createFramebuffer());
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFb);
      msFarbe = this._merken(gl.createRenderbuffer());
      gl.bindRenderbuffer(gl.RENDERBUFFER, msFarbe);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, proben, fmt[0], z.breite, z.hoehe);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msFarbe);
      if (z.tiefe) {
        tiefe = this._merken(gl.createRenderbuffer());
        gl.bindRenderbuffer(gl.RENDERBUFFER, tiefe);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, proben, gl.DEPTH_COMPONENT24, z.breite, z.hoehe);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, tiefe);
      }
    } else if (z.tiefe) {
      tiefe = this._merken(gl.createRenderbuffer());
      gl.bindRenderbuffer(gl.RENDERBUFFER, tiefe);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, z.breite, z.hoehe);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, tiefe);
    }
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new RendererFehler(`Renderziel unvollständig (Status ${status})`);
    e = { stand: z.stand, farbe, fb, tiefe, msFb, msFarbe, breite: z.breite, hoehe: z.hoehe };
    this.ziele.set(z, e);
    return e;
  }

  _zielLoeschen(e) {
    const gl = this.gl;
    for (const [obj, art] of [[e.farbe, 't'], [e.fb, 'f'], [e.tiefe, 'r'], [e.msFb, 'f'], [e.msFarbe, 'r']]) {
      if (!obj) continue;
      if (art === 't') gl.deleteTexture(obj); else if (art === 'f') gl.deleteFramebuffer(obj); else gl.deleteRenderbuffer(obj);
      this.alleGl.delete(obj);
    }
  }

  // -- Schatten --------------------------------------------------------------------------------------------------------
  _schattenKarte(i, groesse) {
    const gl = this.gl;
    let k = this.schattenKarten[i];
    if (k && k.groesse === groesse) return k;
    if (k) { gl.deleteTexture(k.tex); gl.deleteFramebuffer(k.fb); }
    const tex = this._merken(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, groesse, groesse, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fb = this._merken(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    k = { tex, fb, groesse };
    this.schattenKarten[i] = k;
    return k;
  }

  _schattenMatrix(licht, box) {
    const s = licht.schatten;
    if (licht.lichtart === 'richtung') {
      const mitte = s.mitte || (box ? R.box_mitte(box) : [0, 0, 0]);
      const halb = s.ausdehnung || (box ? 0.5 * R.v_laenge(R.box_groesse(box)) + 1e-3 : 10);
      const d = licht.weltRichtung();
      const oben = Math.abs(d[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
      const auge = R.v_plus(mitte, R.v_skal(d, halb * 2));
      return R.m_mal(R.ortho(-halb, halb, -halb, halb, halb * 0.01, halb * 4), R.blick_auf(auge, mitte, oben));
    }
    const ort = licht.weltPosition();
    const achse = licht.weltRichtung();
    const oben = Math.abs(achse[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    return R.m_mal(R.perspektive(Math.min(170, licht.winkel * 2), 1, s.nah, s.fern), R.blick_auf(ort, R.v_minus(ort, achse), oben));
  }

  // -- Zeichnen --------------------------------------------------------------------------------------------------------
  _merkmale(knoten, material, schattenpass, linear) {
    const m = schattenpass ? {} : material.merkmale();
    if (schattenpass && material.alpha_schwelle > 0 && material.karten.grund) { m.alpha_maske = true; m.karte_grund = true; }   // Ausschnitt wirft passenden Schatten
    m.wind = material.wind > 0;
    const geo = knoten.geometrie instanceof Puffergeometrie ? knoten.geometrie.daten : knoten.geometrie;
    m.instanzen = knoten.art === 'instanzen';
    m.instanzfarben = knoten.art === 'instanzen' && !!knoten.farben;
    m.haut = !!knoten.skelett;
    m.formziele = Math.min((geo && geo.formziele ? geo.formziele.length : 0), S.MAX_FORMZIELE);
    m.sprite = knoten.art === 'sprite';
    m.punkte = knoten.art === 'punkte';
    if (!schattenpass) {
      m.nebel = !!this._szene?.nebel && material.nebel;
      m.linear_ausgabe = linear;
      if (knoten.art === 'linien' || knoten.art === 'punkte') m.licht = m.phong = m.physikalisch = false;
    }
    return m;
  }

  _programmFuer(m, schattenpass) {
    const kennung = (schattenpass ? 'schatten|' : '') + S.schluessel(m);
    return this._programm(S.eckenShader(m), schattenpass ? S.schattenFlaechenShader(m) : S.flaechenShader(m), kennung);
  }

  _knotenUniforms(pr, knoten, material) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this._ort(pr, 'u_modell'), true, new Float32Array(knoten.welt));
    if (knoten.skelett) {
      const n = knoten.skelett.gelenke.length;
      const daten = new Float32Array(n * 16);
      knoten.skelett.gelenke.forEach((g, i) => daten.set(transponiert32(R.m_mal(g.welt, knoten.skelett.invers[i] || R.m_einheit())), i * 16));
      if (!this.gelenkTexturen.has(knoten)) this.gelenkTexturen.set(knoten, this._floatTextur(daten, n * 4, 1));
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, this.gelenkTexturen.get(knoten));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n * 4, 1, 0, gl.RGBA, gl.FLOAT, daten);
    } else {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, this.gelenkLeer);
    }
    gl.uniform1i(this._ort(pr, 'u_gelenktextur'), 7);
    const w = knoten.formgewichte || [0, 0, 0, 0];
    gl.uniform4f(this._ort(pr, 'u_formgewichte'), w[0] || 0, w[1] || 0, w[2] || 0, w[3] || 0);
    gl.uniform4fv(this._ort(pr, 'u_farbe'), material.farbe);
    gl.uniform1f(this._ort(pr, 'u_alpha_schwelle'), material.alpha_schwelle);
    if (knoten.art === 'sprite') {
      const sx = R.v_laenge([knoten.welt[0], knoten.welt[4], knoten.welt[8]]), sy = R.v_laenge([knoten.welt[1], knoten.welt[5], knoten.welt[9]]);
      gl.uniform2f(this._ort(pr, 'u_anker'), knoten.anker[0], knoten.anker[1]);
      gl.uniform1f(this._ort(pr, 'u_sprite_winkel'), knoten.winkel);
      gl.uniform2f(this._ort(pr, 'u_sprite_groesse'), material.groesse * sx, material.groesse * sy);
    }
    gl.uniform1f(this._ort(pr, 'u_punktgroesse'), material.groesse);
    gl.uniform1f(this._ort(pr, 'u_zeit'), this.zeit || 0);
    if (material.wind > 0) gl.uniform1f(this._ort(pr, 'u_wind'), material.wind * (this.wind ?? 1));
  }

  _materialUniforms(pr, material, rahmen) {
    const gl = this.gl;
    gl.uniform3fv(this._ort(pr, 'u_emission'), material.emission);
    gl.uniform3fv(this._ort(pr, 'u_spiegel'), material.spiegel);
    gl.uniform1f(this._ort(pr, 'u_glanz'), material.glanz);
    gl.uniform1f(this._ort(pr, 'u_metall'), material.metall);
    gl.uniform1f(this._ort(pr, 'u_rauheit'), material.rauheit);
    gl.uniform1f(this._ort(pr, 'u_normal_staerke'), material.normal_staerke);
    gl.uniform1f(this._ort(pr, 'u_ao_staerke'), material.ao_staerke);
    if (material.kante) { gl.uniform3fv(this._ort(pr, 'u_kante'), material.kante); gl.uniform1f(this._ort(pr, 'u_kante_exp'), material.kante_exp); }
    KARTEN.forEach((k, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this._gpuTextur(material.karten[k]));
      gl.uniform1i(this._ort(pr, `u_karte_${k}`), i);
    });
    if (material.triplanar || material.relief_karte) { gl.uniform1f(this._ort(pr, 'u_tri_skala'), material.tri_skala); gl.uniform1f(this._ort(pr, 'u_relief'), material.relief); }
    if (material.belaege) {
      const einheiten = [5, 6, 12, 13, 14, 15];
      for (let i = 0; i < 6; i += 1) {
        gl.activeTexture(gl.TEXTURE0 + einheiten[i]);
        gl.bindTexture(gl.TEXTURE_2D, this._gpuTextur(material.belaege[i] || material.belaege[0]));
        gl.uniform1i(this._ort(pr, `u_belag${i}`), einheiten[i]);
      }
      gl.uniform1fv(this._ort(pr, 'u_belag_skala[0]'), new Float32Array(material.belag_skala));
      gl.uniform1f(this._ort(pr, 'u_relief'), material.relief);
      gl.uniform1fv(this._ort(pr, 'u_belag_hell[0]'), new Float32Array(material.belag_hell || [1, 1, 1, 1, 1, 1]));
    }
    if (pr._rahmen === rahmen.nr) return;
    pr._rahmen = rahmen.nr;
    gl.uniformMatrix4fv(this._ort(pr, 'u_blick'), true, new Float32Array(rahmen.blick));
    gl.uniformMatrix4fv(this._ort(pr, 'u_projektion'), true, new Float32Array(rahmen.projektion));
    gl.uniform3fv(this._ort(pr, 'u_kamera'), rahmen.kameraOrt);
    gl.uniform1f(this._ort(pr, 'u_nah'), rahmen.nah);
    gl.uniform1f(this._ort(pr, 'u_fern'), rahmen.fern);
    gl.uniform1i(this._ort(pr, 'u_lichter'), rahmen.lichter.length);
    rahmen.lichter.forEach((l, i) => {
      gl.uniform4fv(this._ort(pr, `u_licht[${i}].farbe`), l.farbe);
      gl.uniform4fv(this._ort(pr, `u_licht[${i}].ort`), l.ort);
      gl.uniform4fv(this._ort(pr, `u_licht[${i}].richtung`), l.richtung);
      gl.uniform4fv(this._ort(pr, `u_licht[${i}].extra`), l.extra);
      gl.uniform4fv(this._ort(pr, `u_licht[${i}].boden`), l.boden);
    });
    for (let i = 0; i < 4; i += 1) {
      const k = rahmen.schatten[i];
      gl.activeTexture(gl.TEXTURE8 + i);
      gl.bindTexture(gl.TEXTURE_2D, k ? k.tex : this.schattenLeer());
      gl.uniform1i(this._ort(pr, `u_schatten${i}`), 8 + i);
      if (k) {
        gl.uniformMatrix4fv(this._ort(pr, `u_schatten_matrix[${i}]`), true, new Float32Array(k.matrix));
        gl.uniform1f(this._ort(pr, `u_schatten_weich[${i}]`), k.weich);
        gl.uniform1f(this._ort(pr, `u_schatten_versatz[${i}]`), k.versatz);
      }
    }
    const nb = rahmen.nebel;
    gl.uniform4f(this._ort(pr, 'u_nebel'), ...(nb ? nb.farbe : [0, 0, 0]), nb ? (nb.art === 'linear' ? 1 : 2) : 0);
    gl.uniform2f(this._ort(pr, 'u_nebel_werte'), nb ? (nb.art === 'linear' ? nb.nah : nb.dichte) : 0, nb && nb.art === 'linear' ? nb.fern : 0);
    gl.uniform1f(this._ort(pr, 'u_belichtung'), this.belichtung);
    gl.uniform1i(this._ort(pr, 'u_ton'), TON[this.ton] ?? 0);
    const sk = this.sicht;   // { a: Kamera, b: Blickpunkt, r }
    gl.uniform3fv(this._ort(pr, 'u_sicht_a'), sk ? sk.a : [0, 0, 0]);
    gl.uniform4f(this._ort(pr, 'u_sicht_b'), sk ? sk.b[0] : 0, sk ? sk.b[1] : 0, sk ? sk.b[2] : 0, sk ? sk.r : 0);
    const wk = this.wolken;   // { deckung, dichte, hoehe, skala, zug:[x,z], schatten, hell, dunkel, sonne }
    gl.uniform4f(this._ort(pr, 'u_wolken'), wk ? wk.deckung : 0, wk ? wk.dichte : 0, wk ? wk.hoehe : 80, wk ? wk.skala : 40);
    gl.uniform4f(this._ort(pr, "u_wolken_zug"), wk ? wk.zug[0] : 0, wk ? wk.zug[1] : 0, wk ? wk.schatten : 0, 0);
    gl.uniform3fv(this._ort(pr, 'u_wolke_hell'), wk ? wk.hell : [1, 1, 1]);
    gl.uniform3fv(this._ort(pr, 'u_wolke_dunkel'), wk ? wk.dunkel : [.5, .5, .5]);
    gl.uniform3fv(this._ort(pr, 'u_wolke_sonne'), wk ? wk.sonne : [0, 1, 0]);
    gl.uniform1i(this._ort(pr, 'u_ebenen_zahl'), rahmen.ebenen.length);
    rahmen.ebenen.forEach((e, i) => gl.uniform4f(this._ort(pr, `u_ebenen[${i}]`), e.normale[0], e.normale[1], e.normale[2], e.d));
  }

  schattenLeer() {
    if (!this._schattenLeer) this._schattenLeer = this._schattenKarte(4, 1).tex;
    return this._schattenLeer;
  }

  _zeichnen(eintrag, rahmen, schattenpass) {
    const gl = this.gl;
    const { knoten, material } = eintrag;
    const geo = knoten.art === 'sprite' ? this.spriteGeometrie : knoten.geometrie;
    const e = this._gpuGeometrie(geo);
    const inst = knoten.art === 'instanzen' ? this._gpuInstanzen(knoten) : null;
    const m = this._merkmale(knoten, material, schattenpass, rahmen.linear);
    const pr = this._programmFuer(m, schattenpass);
    this._benutzen(pr);
    if (schattenpass) {
      if (pr._rahmen !== rahmen.nr) {
        pr._rahmen = rahmen.nr;
        gl.uniformMatrix4fv(this._ort(pr, 'u_blick'), true, new Float32Array(rahmen.blick));
        gl.uniformMatrix4fv(this._ort(pr, 'u_projektion'), true, new Float32Array(rahmen.projektion));
      }
      if (m.karte_grund) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this._gpuTextur(material.karten.grund)); gl.uniform1i(this._ort(pr, 'u_karte_grund'), 0); }
    } else {
      this._materialUniforms(pr, material, rahmen);
    }
    this._knotenUniforms(pr, knoten, material);
    const vao = this._vao(e, inst);
    if (this._zustand.vao !== vao) { gl.bindVertexArray(vao); this._zustand.vao = vao; }
    // Seiten: Spiegelung der Weltmatrix dreht die Umlaufrichtung
    const doppel = material.doppelseitig || knoten.art !== 'netz' && knoten.art !== 'instanzen';
    if (doppel) gl.disable(gl.CULL_FACE);
    else {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(schattenpass ? gl.FRONT : gl.BACK);          // Schattenkarte aus den Rückseiten: keine Streifen (Akne) auf beleuchteten Flächen
      gl.frontFace(R.m_determinante3(knoten.welt) < 0 ? gl.CW : gl.CCW);
    }
    let modus = gl.TRIANGLES;
    if (knoten.art === 'linien') modus = { strecken: gl.LINES, zug: gl.LINE_STRIP, ring: gl.LINE_LOOP }[knoten.modus];
    if (knoten.art === 'punkte') modus = gl.POINTS;
    const indexiert = !!e.index && modus === gl.TRIANGLES;
    const anzahl = indexiert ? e.anzahl : e.ecken;
    if (inst) {
      if (indexiert) gl.drawElementsInstanced(modus, anzahl, gl.UNSIGNED_INT, 0, knoten.anzahl);
      else gl.drawArraysInstanced(modus, 0, anzahl, knoten.anzahl);
    } else if (indexiert) gl.drawElements(modus, anzahl, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(modus, 0, anzahl);
    this.info.zeichnungen += 1;
    if (modus === gl.TRIANGLES) this.info.dreiecke += (anzahl / 3) * (inst ? knoten.anzahl : 1);
  }

  _sichtbarImKegel(knoten, kegel) {
    if (!knoten.aussortieren || knoten.skelett || knoten.art === 'sprite') return true;
    const e = this._gpuGeometrie(knoten.geometrie);
    if (!e.kugel) return false;
    if (knoten.art === 'instanzen') {
      const inst = this._gpuInstanzen(knoten);
      if (!inst.box) return false;
      const b = R.box_transformieren(inst.box, knoten.welt);
      const r = e.kugel.radius * inst.skala * Math.sqrt(Math.max(knoten.welt[0] ** 2 + knoten.welt[4] ** 2 + knoten.welt[8] ** 2, knoten.welt[1] ** 2 + knoten.welt[5] ** 2 + knoten.welt[9] ** 2,
        knoten.welt[2] ** 2 + knoten.welt[6] ** 2 + knoten.welt[10] ** 2)) + R.v_laenge(e.kugel.mitte) * inst.skala;
      return R.kegel_box(kegel, { min: b.min.map((v) => v - r), max: b.max.map((v) => v + r) });
    }
    return R.kegel_kugel(kegel, R.kugel_transformieren(e.kugel, knoten.welt));
  }

  _sammeln(szene, kamera) {
    const lichter = [], zeichnen = [];
    szene.aktualisieren();
    const ort = kamera.weltPosition();
    szene.durchlaufen((k) => { if (k.art === 'detailstufen') k.waehlen(ort); });
    szene.durchlaufenSichtbar((k) => {
      if (k.art === 'licht') lichter.push(k);
      else if ((k.geometrie || k.art === 'sprite') && k.material && (k.ebenen & kamera.maske) !== 0) zeichnen.push({ knoten: k, material: k.material });
    });
    return { lichter, zeichnen };
  }

  /** Zeichnet die Szene aus Sicht der Kamera in das Ziel (RenderZiel) oder auf die Leinwand. Gibt false zurück, solange der Kontext verloren ist. */
  rendern(szene, kamera, ziel = null) {
    if (this.verloren || this.gl.isContextLost()) return false;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const gl = this.gl;
    this.info.zeichnungen = 0;
    this.info.dreiecke = 0;
    this.info.aussortiert = 0;
    this.info.bild += 1;
    // GPU-Zeitmessung (falls verfügbar): Ergebnis eines früheren Bildes abholen, neue Messung starten
    if (this._tq === undefined) this._tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') || null;
    if (this._tq) {
      this._tqListe = this._tqListe || [];
      while (this._tqListe.length && gl.getQueryParameter(this._tqListe[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = this._tqListe.shift();
        if (!gl.getParameter(this._tq.GPU_DISJOINT_EXT)) { this.info.gpu_ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; (this.gpuListe = this.gpuListe || []).push(this.info.gpu_ms); if (this.gpuListe.length > 400) this.gpuListe.shift(); }
        gl.deleteQuery(q);
      }
      if (this._tqListe.length < 4 && !this._tqLaeuft) { this._tqAktiv = gl.createQuery(); gl.beginQuery(this._tq.TIME_ELAPSED_EXT, this._tqAktiv); this._tqLaeuft = true; }
    }
    this._szene = szene;
    this._zustand = { programm: null, vao: null };
    if (!kamera.eltern || !this._inSzene(szene, kamera)) kamera.weltAktualisieren();
    const { lichter, zeichnen } = this._sammeln(szene, kamera);
    const breite = ziel ? ziel.breite : this.leinwand.width, hoehe = ziel ? ziel.hoehe : this.leinwand.height;
    const mats = kamera.matrizen(breite / hoehe);
    // Schatten
    const schatten = [];
    const werfer = zeichnen.filter((z) => z.knoten.schattenWerfen && !z.material.transparent && (z.knoten.art === 'netz' || z.knoten.art === 'instanzen'));
    let box = null;
    for (const z of werfer) {
      const e = this._gpuGeometrie(z.knoten.geometrie);
      if (e.kugel) {
        const k = R.kugel_transformieren(e.kugel, z.knoten.welt);
        box = R.box_vereinigen(box, { min: k.mitte.map((v) => v - k.radius), max: k.mitte.map((v) => v + k.radius) });
      }
    }
    const gepackt = [];
    for (const l of lichter.slice(0, S.MAX_LICHTER)) {
      const farbe = [l.farbe[0] * l.intensitaet, l.farbe[1] * l.intensitaet, l.farbe[2] * l.intensitaet, LICHTART[l.lichtart]];
      const welt = l.weltPosition();
      const richtung = l.lichtart === 'halbkugel' || l.lichtart === 'richtung' || l.lichtart === 'spot' ? l.weltRichtung() : [0, 1, 0];
      const aussen = Math.cos(R.grad_zu_bogen(l.winkel)), innen0 = Math.cos(R.grad_zu_bogen(l.winkel * (1 - l.rand)));
      const innen = innen0 > aussen ? innen0 : aussen + 1e-6;
      let karte = -1;
      if (this.schatten && l.schattenWerfen && (l.lichtart === 'richtung' || l.lichtart === 'spot') && schatten.length < 4 && werfer.length) {
        const i = schatten.length;
        const k = this._schattenKarte(i, l.schatten.groesse);
        k.matrix = this._schattenMatrix(l, box);
        k.weich = l.schatten.weich;
        k.versatz = l.schatten.versatz;
        schatten.push(k);
        karte = i;
      }
      gepackt.push({ farbe, ort: [...welt, l.reichweite], richtung: [...richtung, 0], extra: [aussen, innen, karte, 0], boden: [...l.boden.map((c) => c * l.intensitaet), 0] });
    }
    const rahmenSchatten = { nr: `s${this.info.bild}`, linear: false };
    schatten.forEach((k, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, k.fb);
      gl.viewport(0, 0, k.groesse, k.groesse);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      Object.assign(rahmenSchatten, { nr: `s${this.info.bild}-${i}`, blick: R.m_einheit(), projektion: k.matrix });
      for (const z of werfer) this._zeichnen(z, rahmenSchatten, true);
    });
    // Hauptdurchgang
    // In ein Renderziel wird linear gezeichnet (als Textur wiederverwendbar), ohne Nachbearbeitung und Ton-Abbildung
    const nach = this.nachbearbeitung && this.floatZiel && !ziel;
    if (this.nachbearbeitung && !this.floatZiel && !this._nachGemeldet) {
      this._nachGemeldet = true;
      this.meldung('Nachbearbeitung abgeschaltet: der Browser kann nicht in Gleitkomma-Texturen rendern (EXT_color_buffer_float fehlt).', 'warnung');
    }
    let zielEintrag = null;
    if (nach) {
      this._nachZiel = (this._nachZiel || new RenderZiel(breite, hoehe, { float: true, msaa: this.nachMsaa ?? 4 })).groesse(breite, hoehe);   // Spiel: nachMsaa (Füllrate, Messung 30.11.2026)
      zielEintrag = this._gpuZiel(this._nachZiel);
    } else if (ziel) zielEintrag = this._gpuZiel(ziel);
    gl.bindFramebuffer(gl.FRAMEBUFFER, zielEintrag ? (zielEintrag.msFb || zielEintrag.fb) : null);
    gl.viewport(0, 0, breite, hoehe);
    const linear = !!nach || !!ziel;
    const hg = szene.hintergrund;
    if (hg) {
      const c = linear ? hg : [R.linear_zu_srgb(hg[0]), R.linear_zu_srgb(hg[1]), R.linear_zu_srgb(hg[2])];
      gl.clearColor(c[0], c[1], c[2], hg.length > 3 ? hg[3] : 1);
    } else gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const kegel = R.kegel_aus_matrix(mats.blick_projektion);
    const rahmen = { nr: `h${this.info.bild}`, blick: mats.blick, projektion: mats.projektion, kameraOrt: kamera.weltPosition(), nah: kamera.nah, fern: kamera.fern,
      lichter: gepackt, schatten, nebel: szene.nebel, ebenen: this.schnittebenen.slice(0, S.MAX_SCHNITTEBENEN), linear };
    const sichtbar = [];
    for (const z of zeichnen) {
      if (this._sichtbarImKegel(z.knoten, kegel)) {
        const p = z.knoten.weltPosition();
        z.tiefe = -R.m_punkt(mats.blick, p)[2];
        sichtbar.push(z);
      } else this.info.aussortiert += 1;
    }
    const deckend = sichtbar.filter((z) => !z.material.transparent).sort((a, b) => a.knoten.reihenfolge - b.knoten.reihenfolge || a.material.id - b.material.id || a.tiefe - b.tiefe);
    const durch = sichtbar.filter((z) => z.material.transparent).sort((a, b) => a.knoten.reihenfolge - b.knoten.reihenfolge || b.tiefe - a.tiefe);
    gl.disable(gl.BLEND);
    for (const z of deckend) {
      this._tiefe(z.material);
      this._zeichnen(z, rahmen, false);
    }
    gl.enable(gl.BLEND);
    for (const z of durch) {
      if (z.material.additiv) gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
      else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this._tiefe(z.material, true);
      this._zeichnen(z, rahmen, false);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    if (zielEintrag && zielEintrag.msFb) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, zielEintrag.msFb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, zielEintrag.fb);
      gl.blitFramebuffer(0, 0, breite, hoehe, 0, 0, breite, hoehe, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    if (nach) this._nachbearbeiten(zielEintrag, null, breite, hoehe);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    this._zustand.vao = null;
    if (this._tqLaeuft) { gl.endQuery(this._tq.TIME_ELAPSED_EXT); this._tqListe.push(this._tqAktiv); this._tqLaeuft = false; }
    this.info.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return true;
  }

  _inSzene(szene, k) {
    for (let v = k; v; v = v.eltern) if (v === szene) return true;
    return false;
  }

  _tiefe(material, durch = false) {
    const gl = this.gl;
    if (material.tiefe_test) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(material.tiefe_schreiben && !durch);
  }

  _nachbearbeiten(quelle, ziel, breite, hoehe) {
    const gl = this.gl;
    const nb = this.nachbearbeitung;
    const hb = Math.max(1, breite >> 1), hh = Math.max(1, hoehe >> 1);
    this._nachA = (this._nachA || new RenderZiel(hb, hh, { tiefe: false, float: true })).groesse(hb, hh);
    this._nachB = (this._nachB || new RenderZiel(hb, hh, { tiefe: false, float: true })).groesse(hb, hh);
    const a = this._gpuZiel(this._nachA), b = this._gpuZiel(this._nachB);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.leerVao);
    const pass = (art, eingang, ausgang, w, h, setzen) => {
      const pr = this._programm(S.VOLLBILD_ECKEN, S.nachShader(art), `nach|${art}`);
      this._benutzen(pr);
      gl.bindFramebuffer(gl.FRAMEBUFFER, ausgang ? ausgang.fb : null);
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, eingang);
      gl.uniform1i(this._ort(pr, 'u_bild'), 0);
      setzen(pr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const leuchten = nb.leuchten || null;
    if (leuchten) {
      pass('hell', quelle.farbe, a, hb, hh, (pr) => gl.uniform1f(this._ort(pr, 'u_schwelle'), leuchten.schwelle ?? 1));
      for (let i = 0; i < 2; i += 1) {
        pass('weich', a.farbe, b, hb, hh, (pr) => gl.uniform2f(this._ort(pr, 'u_richtung'), 1, 0));
        pass('weich', b.farbe, a, hb, hh, (pr) => gl.uniform2f(this._ort(pr, 'u_richtung'), 0, 1));
      }
    }
    pass('abschluss', quelle.farbe, ziel, breite, hoehe, (pr) => {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, leuchten ? a.farbe : this.weisseTextur);
      gl.uniform1i(this._ort(pr, 'u_leuchten'), 1);
      gl.uniform1f(this._ort(pr, 'u_staerke'), leuchten ? (leuchten.staerke ?? 1) : 0);
      gl.uniform1f(this._ort(pr, 'u_vignette'), nb.vignette || 0);
      gl.uniform1f(this._ort(pr, 'u_belichtung'), this.belichtung);
      gl.uniform1i(this._ort(pr, 'u_ton'), TON[this.ton] ?? 0);
    });
  }

  /** RGBA8 des gerade gezeichneten Bildes (Zeile 0 unten, wie readPixels); Ziel: ein RenderZiel oder die Leinwand. */
  lesen(x, y, b, h, ziel = null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel ? this._gpuZiel(ziel).fb : null);
    const aus = new Uint8Array(b * h * 4);
    gl.readPixels(x, y, b, h, gl.RGBA, gl.UNSIGNED_BYTE, aus);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return aus;
  }

  /** Gibt die Kartendaten einer Geometrie oder Textur frei (die Daten im Arbeitsspeicher bleiben). */
  freigebenGeometrie(geo) {
    const e = this.geometrien.get(geo);
    if (e) { this._geometrieLoeschen(e); this.geometrien.delete(geo); }
  }

  freigebenTextur(t) {
    const e = this.texturen.get(t);
    if (e) { this.gl.deleteTexture(e.tex); this.alleGl.delete(e.tex); this.texturen.delete(t); }
  }

  /** Gibt die Kartendaten aller Geometrien und Texturen eines Teilbaums frei. */
  entsorgen(wurzel) {
    wurzel.durchlaufen((k) => {
      if (k.geometrie) this.freigebenGeometrie(k.geometrie);
      if (k.material) for (const t of Object.values(k.material.karten)) if (t) this.freigebenTextur(t);
    });
  }

  /** Das zuletzt gezeichnete Bild der Leinwand als PNG (Blob); nach `rendern` im selben Durchlauf aufrufen oder `erhalten: true` setzen. */
  bild(typ = 'image/png') {
    return new Promise((fertig, fehlt) => {
      if (!this.leinwand.toBlob) { fehlt(new RendererFehler('Leinwand kann kein Bild liefern')); return; }
      this.leinwand.toBlob((b) => (b ? fertig(b) : fehlt(new RendererFehler('kein Bild'))), typ);
    });
  }

  /** Alles freigeben; der Renderer ist danach nicht mehr benutzbar. */
  freigeben() {
    const gl = this.gl;
    for (const pr of this.programme.values()) gl.deleteProgram(pr.p);
    for (const obj of this.alleGl) {
      if (obj instanceof WebGLTexture) gl.deleteTexture(obj);
      else if (obj instanceof WebGLBuffer) gl.deleteBuffer(obj);
      else if (obj instanceof WebGLFramebuffer) gl.deleteFramebuffer(obj);
      else if (obj instanceof WebGLRenderbuffer) gl.deleteRenderbuffer(obj);
    }
    gl.deleteVertexArray(this.leerVao);
    this.programme.clear();
    this.alleGl.clear();
    this.leinwand.removeEventListener('webglcontextlost', this._kontextVerloren);
    this.leinwand.removeEventListener('webglcontextrestored', this._kontextZurueck);
    this.verloren = true;
  }

  /** Kennung der Zeichenschicht (Renderer-Zeichenkette) für Belege. */
  kennung() {
    const gl = this.gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), version: gl.getParameter(gl.VERSION),
      float_ziel: this.floatZiel, max_textur: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
  }
}

export { Material, Puffergeometrie, RenderZiel, Textur };
