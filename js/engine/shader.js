/* Zenith Web3D -- Shader (GLSL ES 3.00, eigener Code). Die Formeln der Beleuchtung, des Nebels und der Ton-Abbildung stehen als Python-Referenz in
   `zenith.engine.licht`; ein Programm entsteht aus einem Schlüssel (Merkmale), damit nur benutzte Teile übersetzt werden. */

export const MAX_LICHTER = 8;
export const MAX_SCHNITTEBENEN = 4;
export const MAX_FORMZIELE = 4;

/** Kennung eines Programms aus den Merkmalen (stabile Reihenfolge). */
export function schluessel(m) {
  return Object.keys(m).sort().map((k) => `${k}=${m[k]}`).join(';');
}

/** Alle Merkmale, die ein Shader abfragt; fehlende gelten als 0 (ein undefinierter Name in #if wäre ein Übersetzungsfehler). */
export const MERKMALE = ['licht', 'phong', 'physikalisch', 'normalen_als_farbe', 'tiefe_als_farbe', 'flach', 'eckfarben', 'alpha_maske', 'punkte', 'punkt_rund',
  'sprite', 'karte_grund', 'karte_normal', 'karte_mr', 'karte_emission', 'karte_ao', 'instanzen', 'instanzfarben', 'haut', 'formziele', 'nebel', 'linear_ausgabe', 'kante', 'punkt_weich', 'gelaende', 'triplanar', 'reliefkarte', 'wind', 'wasser', 'wolken', 'durchsicht'];

function definitionen(m) {
  for (const k of Object.keys(m)) if (!MERKMALE.includes(k)) throw new Error(`unbekanntes Shader-Merkmal ${k}`);
  return MERKMALE.map((k) => `#define ${k.toUpperCase()} ${m[k] === true ? 1 : (Number(m[k]) || 0)}`).join('\n');
}

export function eckenShader(m) {
  return `#version 300 es
precision highp float;
precision highp int;
${definitionen(m)}
layout(location = 0) in vec3 a_ort;
layout(location = 1) in vec3 a_normale;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in vec4 a_tangente;
layout(location = 4) in vec4 a_farbe;
layout(location = 5) in vec4 a_gelenke;
layout(location = 6) in vec4 a_gewichte;
layout(location = 7) in vec4 a_inst0;
layout(location = 8) in vec4 a_inst1;
layout(location = 9) in vec4 a_inst2;
layout(location = 10) in vec4 a_inst3;
layout(location = 11) in vec3 a_inst_farbe;
layout(location = 12) in vec3 a_ziel0;
layout(location = 13) in vec3 a_ziel1;
layout(location = 14) in vec3 a_ziel2;
layout(location = 15) in vec3 a_ziel3;
uniform mat4 u_modell;
uniform mat4 u_blick;
uniform mat4 u_projektion;
uniform float u_punktgroesse;
uniform vec4 u_formgewichte;
uniform vec2 u_anker;
uniform float u_sprite_winkel;
uniform vec2 u_sprite_groesse;
uniform highp sampler2D u_gelenktextur;
uniform float u_zeit;
uniform float u_wind;
out vec3 v_ort;
out vec3 v_normale;
out vec2 v_uv;
out vec4 v_tangente;
out vec4 v_farbe;
out float v_tiefe;
mat4 gelenk(float i) {
  int z = int(i) * 4;
  return mat4(texelFetch(u_gelenktextur, ivec2(z, 0), 0), texelFetch(u_gelenktextur, ivec2(z + 1, 0), 0),
              texelFetch(u_gelenktextur, ivec2(z + 2, 0), 0), texelFetch(u_gelenktextur, ivec2(z + 3, 0), 0));
}
void main() {
  vec3 ort = a_ort;
  vec3 nrm = a_normale;
#if FORMZIELE > 0
  ort += u_formgewichte.x * a_ziel0;
#endif
#if FORMZIELE > 1
  ort += u_formgewichte.y * a_ziel1;
#endif
#if FORMZIELE > 2
  ort += u_formgewichte.z * a_ziel2;
#endif
#if FORMZIELE > 3
  ort += u_formgewichte.w * a_ziel3;
#endif
  mat4 modell = u_modell;
#if INSTANZEN
  modell = modell * mat4(a_inst0, a_inst1, a_inst2, a_inst3);
#endif
#if HAUT
  mat4 haut = a_gewichte.x * gelenk(a_gelenke.x) + a_gewichte.y * gelenk(a_gelenke.y) + a_gewichte.z * gelenk(a_gelenke.z) + a_gewichte.w * gelenk(a_gelenke.w);
  modell = haut;
#endif
#if SPRITE
  vec4 mitte = u_blick * modell * vec4(0.0, 0.0, 0.0, 1.0);
  vec2 ecke = (a_ort.xy - (u_anker - 0.5)) * u_sprite_groesse;
  float c = cos(u_sprite_winkel), s = sin(u_sprite_winkel);
  ecke = vec2(c * ecke.x - s * ecke.y, s * ecke.x + c * ecke.y);
  vec4 kamera = mitte + vec4(ecke, 0.0, 0.0);
  v_ort = (inverse(u_blick) * kamera).xyz;
  v_normale = vec3(0.0, 0.0, 1.0);
  gl_Position = u_projektion * kamera;
#else
  vec4 welt = modell * vec4(ort, 1.0);
#if WIND
  {   // Schwanken: Auslenkung wächst quadratisch mit der Höhe über dem Fuß der Instanz; Böen wandern über die Karte
    vec3 fuss = (modell * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float hh = max(welt.y - fuss.y, 0.0);
    float ph = dot(fuss.xz, vec2(0.37, 0.23));
    float boe = 0.55 + 0.45 * sin(u_zeit * 0.45 - fuss.x * 0.05 - fuss.z * 0.035) * (0.6 + 0.4 * sin(u_zeit * 0.23 + fuss.z * 0.02));
    float s = (sin(u_zeit * 0.85 + ph) * 0.7 + sin(u_zeit * 1.45 + ph * 1.3) * 0.3) * boe;   // ganzer Baum schwingt (keine Phase je Eckpunkt)
    vec2 d = vec2(0.8, 0.6) * (s * 0.55 + 0.45 * boe) * u_wind * hh * hh;
    welt.xz += d;
    welt.y -= dot(d, d) / max(hh * 2.0, 0.2);
  }
#endif
  v_ort = welt.xyz;
  mat3 nm = transpose(inverse(mat3(modell)));
  v_normale = nm * nrm;
  v_tangente = vec4(mat3(modell) * a_tangente.xyz, a_tangente.w);
  vec4 kamera = u_blick * welt;
  gl_Position = u_projektion * kamera;
#endif
  v_tiefe = -kamera.z;
  v_uv = a_uv;
  v_farbe = vec4(1.0);
#if GELAENDE
  v_farbe = a_farbe;
#endif
#if ECKFARBEN
  v_farbe = a_farbe;
#endif
#if INSTANZEN && INSTANZFARBEN
  v_farbe.rgb *= a_inst_farbe;
#endif
#if PUNKTE
  gl_PointSize = u_punktgroesse;
#endif
}
`;
}

const LICHT = `
struct Licht { vec4 farbe; vec4 ort; vec4 richtung; vec4 extra; vec4 boden; };
// farbe.rgb*intensitaet, farbe.w = Art (0 Umgebung, 1 Richtung, 2 Punkt, 3 Spot, 4 Halbkugel); ort.w = Reichweite; richtung = zum Licht hin (Spot: Achse);
// extra = (cos außen, cos innen, Schattenkarte oder -1, frei); boden.rgb = Bodenfarbe der Halbkugel
`;

export function flaechenShader(m) {
  return `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
${definitionen(m)}
${LICHT}
in vec3 v_ort;
in vec3 v_normale;
in vec2 v_uv;
in vec4 v_tangente;
in vec4 v_farbe;
in float v_tiefe;
out vec4 ausgabe;
uniform vec4 u_farbe;
uniform vec3 u_emission;
uniform vec3 u_spiegel;
uniform float u_glanz;
uniform float u_metall;
uniform float u_rauheit;
uniform float u_alpha_schwelle;
uniform float u_normal_staerke;
uniform float u_ao_staerke;
uniform vec3 u_kamera;
uniform vec3 u_kante;           // Kantenleuchten (Fresnel): Farbe, mit der Eck-/Instanzfarbe gewichtet
uniform float u_kante_exp;
uniform int u_lichter;
uniform Licht u_licht[${MAX_LICHTER}];
uniform mat4 u_schatten_matrix[4];
uniform highp sampler2DShadow u_schatten0;
uniform highp sampler2DShadow u_schatten1;
uniform highp sampler2DShadow u_schatten2;
uniform highp sampler2DShadow u_schatten3;
uniform float u_schatten_weich[4];
uniform float u_schatten_versatz[4];
uniform vec4 u_nebel;            // rgb Farbe, w Art (0 aus, 1 linear, 2 exponentiell)
uniform vec2 u_nebel_werte;      // linear: nah, fern; exponentiell: dichte
uniform float u_belichtung;
uniform int u_ton;               // 0 keine, 1 Reinhard, 2 ACES
uniform vec4 u_ebenen[${MAX_SCHNITTEBENEN}];
uniform int u_ebenen_zahl;
uniform float u_nah;
uniform float u_fern;
uniform sampler2D u_karte_grund;
uniform sampler2D u_karte_normal;
uniform sampler2D u_karte_mr;
uniform sampler2D u_karte_emission;
uniform sampler2D u_karte_ao;
uniform float u_tri_skala;
uniform float u_relief;
uniform float u_zeit;
// Wolken (30.11.2026): x Bedeckung (0 = aus), y Dichte, z Höhe der Wolkenebene, w Maßstab; zug: xy Versatz, z Schattenstärke
uniform vec4 u_wolken;
uniform vec3 u_sicht_a;      // Sichtkanal: Kamera
uniform vec4 u_sicht_b;      // Blickpunkt, w Radius (0 = aus)
uniform vec4 u_wolken_zug;
uniform vec3 u_wolke_hell;
uniform vec3 u_wolke_dunkel;
uniform vec3 u_wolke_sonne;
float wk_h(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float wk_n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wk_h(i), wk_h(i + vec2(1, 0)), f.x), mix(wk_h(i + vec2(0, 1)), wk_h(i + vec2(1, 1)), f.x), f.y); }
float wk_dichte(vec2 xz, int okt) {
  vec2 p = (xz + u_wolken_zug.xy) / u_wolken.w;
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 6; i++) { if (i >= okt) break; s += a * wk_n(p); n += a; p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + 1.7; a *= 0.5; }
  float sw = 0.66 - 0.32 * u_wolken.x;   // Rauschen: Mittel 0,5, Streuung ~0,1 -> Bedeckung ~ Flächenanteil
  return smoothstep(sw, sw + 0.09, s / n);
}
#if WASSER
float wh21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh21(i), wh21(i + vec2(1, 0)), f.x), mix(wh21(i + vec2(0, 1)), wh21(i + vec2(1, 1)), f.x), f.y); }
// Wellenhöhe: drei Oktaven, gegeneinander gedreht, dazu ein langsam laufendes Kräuseln (stehendes Wasser bewegt sich auch)
float welle(vec2 p, float t) {
  return wn(p * 0.9) * 0.5 + wn(mat2(0.8, 0.6, -0.6, 0.8) * p * 2.1 + 3.7) * 0.3 + wn(mat2(0.6, -0.8, 0.8, 0.6) * p * 4.7 + 9.1) * 0.2
       + wn(p * 1.7 + vec2(t * 0.21, -t * 0.17)) * 0.35;
}
#endif
#if GELAENDE
uniform sampler2D u_belag0;
uniform sampler2D u_belag1;
uniform sampler2D u_belag2;
uniform sampler2D u_belag3;
uniform sampler2D u_belag4;
uniform sampler2D u_belag5;
uniform float u_belag_skala[6];
uniform float u_belag_hell[6];
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wrausch(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
// Kachelbrechung: zwei Maßstäbe, der zweite gedreht und versetzt, über weiches Rauschen gemischt
vec4 belagProbe(sampler2D t, vec2 w, float s, float m) {
  vec2 a = w / s;
  vec2 b = mat2(0.8, 0.6, -0.6, 0.8) * w / (s * 2.7) + vec2(0.37, 0.71);
  return mix(texture(t, a), texture(t, b), m);
}
#endif
const float PI = 3.14159265358979;

float glatte_stufe(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float daempfung(float d, float reichweite) {
  d = max(d, 0.01);
  float f = 1.0 / (d * d);
  if (reichweite > 0.0) { float q = d / reichweite; float w = clamp(1.0 - q * q * q * q, 0.0, 1.0); f *= w * w; }
  return f;
}
float schatten_probe(int i, vec3 ort, vec3 n, vec3 l) {
  vec4 p = u_schatten_matrix[i] * vec4(ort, 1.0);
  p.xyz = p.xyz / p.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float versatz = u_schatten_versatz[i];
  float z = p.z - versatz;
  float r = u_schatten_weich[i];
  float summe = 0.0;
  vec2 schritt;
  if (i == 0) schritt = 1.0 / vec2(textureSize(u_schatten0, 0));
  else if (i == 1) schritt = 1.0 / vec2(textureSize(u_schatten1, 0));
  else if (i == 2) schritt = 1.0 / vec2(textureSize(u_schatten2, 0));
  else schritt = 1.0 / vec2(textureSize(u_schatten3, 0));
  for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
    vec3 q = vec3(p.xy + vec2(float(dx), float(dy)) * schritt * r, z);
    if (i == 0) summe += texture(u_schatten0, q);
    else if (i == 1) summe += texture(u_schatten1, q);
    else if (i == 2) summe += texture(u_schatten2, q);
    else summe += texture(u_schatten3, q);
  }
  return summe / 9.0;
}
vec3 ggx(vec3 n, vec3 v, vec3 l, vec3 grund, float metall, float rauheit) {
  float nl = dot(n, l);
  if (nl <= 0.0) return vec3(0.0);
  float nv = max(dot(n, v), 1e-4);
  vec3 h = normalize(l + v);
  float nh = max(dot(n, h), 0.0);
  float vh = max(dot(v, h), 0.0);
  float a = max(rauheit, 0.045); a = a * a;
  float a2 = a * a;
  float dd = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd);
  float V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  vec3 f0 = mix(vec3(0.04), grund, metall);
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  vec3 diffus = (1.0 - F) * (1.0 - metall) * grund / PI;
  return (diffus + D * V * F) * nl * PI;
}
vec3 srgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec3 ton(vec3 c) {
  vec3 x = c * u_belichtung;
  if (u_ton == 1) x = x / (1.0 + x);
  else if (u_ton == 2) x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return clamp(x, 0.0, 1.0);
}
void main() {
  for (int i = 0; i < ${MAX_SCHNITTEBENEN}; i++) {
    if (i >= u_ebenen_zahl) break;
    if (dot(u_ebenen[i].xyz, v_ort) + u_ebenen[i].w < 0.0) discard;
  }
#if DURCHSICHT
  if (u_sicht_b.w > 0.0) {   // Sichtkanal (Owner 30.11.: Blick auf die Spielfläche muss gegeben sein)
    vec3 s_ab = u_sicht_b.xyz - u_sicht_a;
    float s_t = clamp(dot(v_ort - u_sicht_a, s_ab) / max(dot(s_ab, s_ab), 1e-4), 0.0, 1.0);
    float s_d = length(v_ort - (u_sicht_a + s_ab * s_t)), s_r = u_sicht_b.w * mix(1.3, 0.85, s_t);
    float s_k = (1.0 - smoothstep(s_r * 0.82, s_r, s_d)) * (1.0 - smoothstep(0.86, 0.97, s_t));
    if (s_k > 0.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < s_k) discard;
  }
#endif
  vec4 grund = u_farbe * v_farbe;
#if KARTE_GRUND && !WASSER
  grund *= texture(u_karte_grund, v_uv);
#endif
  float b_hoehe = 0.0;
  float b_texel = 0.0;   // Weltgröße eines Texels der Reliefquelle (0 = über UV gemessen)
  float b_ts = 1.0;      // Texturbreite der Reliefquelle
#if TRIPLANAR && KARTE_GRUND
  {
    vec3 nb = abs(normalize(v_normale)); nb = nb * nb * nb * nb; nb /= (nb.x + nb.y + nb.z + 1e-5);
    vec3 q = v_ort / u_tri_skala;
    vec4 t = texture(u_karte_grund, q.zy) * nb.x + texture(u_karte_grund, q.xz + vec2(0.31, 0.17)) * nb.y + texture(u_karte_grund, q.xy + vec2(0.53, 0.71)) * nb.z;
    grund = u_farbe * v_farbe * t;
    // Reliefhöhe in Welteinheiten: Amplitude proportional zur Kachelgröße (sonst Körnung bei kleiner Skala, 30.11.2026)
    b_hoehe = dot(t.rgb, vec3(0.299, 0.587, 0.114)) * u_tri_skala * 0.025;
    b_texel = u_tri_skala / float(textureSize(u_karte_grund, 0).x);
  }
#endif
#if RELIEFKARTE && KARTE_GRUND
  // Relief aus der Helligkeit der UV-Grundkarte (Gegnerhaut): Höhe in Welteinheiten = Helligkeit * u_tri_skala (30.11.2026)
  b_hoehe = dot(texture(u_karte_grund, v_uv).rgb, vec3(0.299, 0.587, 0.114)) * u_tri_skala;
  b_texel = 0.0; b_ts = float(textureSize(u_karte_grund, 0).x);
#endif
#if GELAENDE
  {
    vec2 w = v_ort.xz;
    float m = smoothstep(0.25, 0.75, wrausch(w * 0.045) * 0.65 + wrausch(w * 0.19) * 0.35);
    vec4 t0 = belagProbe(u_belag0, w, u_belag_skala[0], m) * vec4(vec3(u_belag_hell[0]), 1.0);
    vec4 t1 = belagProbe(u_belag1, w, u_belag_skala[1], m) * vec4(vec3(u_belag_hell[1]), 1.0);
    vec4 t2 = belagProbe(u_belag2, w, u_belag_skala[2], m) * vec4(vec3(u_belag_hell[2]), 1.0);
    vec4 t3 = belagProbe(u_belag3, w, u_belag_skala[3], m) * vec4(vec3(u_belag_hell[3]), 1.0);
    vec4 t4 = belagProbe(u_belag4, w, u_belag_skala[4], m) * vec4(vec3(u_belag_hell[4]), 1.0);
    vec4 t5 = belagProbe(u_belag5, w, u_belag_skala[5], m) * vec4(vec3(u_belag_hell[5]), 1.0);
    float g[6] = float[6](v_farbe.r, v_farbe.g, v_farbe.b, v_farbe.a, v_uv.x, v_uv.y);
    vec3 lum = vec3(0.299, 0.587, 0.114);
    float hh[6] = float[6](dot(t0.rgb, lum), dot(t1.rgb, lum), dot(t2.rgb, lum), dot(t3.rgb, lum), dot(t4.rgb, lum), dot(t5.rgb, lum));
    // Höhenmischung: an Übergängen setzt sich der hellere (höhere) Belag durch -> Steine ragen aus Erde, Gras über Erde
    float mx = 0.0;
    for (int i = 0; i < 6; i++) { g[i] = g[i] + hh[i] * 0.35 * step(0.001, g[i]); mx = max(mx, g[i]); }
    float summe = 0.0;
    for (int i = 0; i < 6; i++) { g[i] = max(g[i] - (mx - 0.22), 0.0); summe += g[i]; }
    summe = max(summe, 1e-4);
    vec3 c = (t0.rgb * g[0] + t1.rgb * g[1] + t2.rgb * g[2] + t3.rgb * g[3] + t4.rgb * g[4] + t5.rgb * g[5]) / summe;
    b_hoehe = (hh[0] * g[0] + hh[1] * g[1] + hh[2] * g[2] + hh[3] * g[3] + hh[4] * g[4] + hh[5] * g[5]) / summe;
    b_texel = (u_belag_skala[0] * g[0] + u_belag_skala[1] * g[1] + u_belag_skala[2] * g[2] + u_belag_skala[3] * g[3] + u_belag_skala[4] * g[4] + u_belag_skala[5] * g[5]) / summe / float(textureSize(u_belag0, 0).x);
    // großflächige Helligkeits- und Farbschwankung
    float makro = wrausch(w * 0.012) * 0.6 + wrausch(w * 0.031) * 0.4;
    c *= mix(0.78, 1.18, makro);
    grund = vec4(c * u_farbe.rgb, 1.0);
  }
#endif
#if PUNKTE && PUNKT_RUND
  vec2 pk = gl_PointCoord * 2.0 - 1.0;
  if (dot(pk, pk) > 1.0) discard;
#endif
#if PUNKTE && PUNKT_WEICH
  vec2 pw = gl_PointCoord * 2.0 - 1.0;
  float rw = dot(pw, pw);
  if (rw > 1.0) discard;
  grund.a *= (1.0 - rw) * (1.0 - rw);
#endif
#if ALPHA_MASKE
  if (grund.a < u_alpha_schwelle) discard;
#endif
#if TIEFE_ALS_FARBE
  float t = clamp((v_tiefe - u_nah) / (u_fern - u_nah), 0.0, 1.0);
  ausgabe = vec4(vec3(1.0 - t), 1.0);
  return;
#else
  vec3 n = normalize(v_normale);
#if FLACH
  n = normalize(cross(dFdx(v_ort), dFdy(v_ort)));
#endif
  if (!gl_FrontFacing) n = -n;
#if WASSER
  // Wasser (30.11.2026): Datenkarte R Tiefe/2 (Welteinheiten), GB Strömung, A Schaum
  vec4 wd = texture(u_karte_grund, v_uv);
  float w_tiefe = wd.r * 2.0;
  vec2 w_fl = wd.gb * 2.0 - 1.0;
  float w_ph0 = fract(u_zeit * 0.18), w_ph1 = fract(u_zeit * 0.18 + 0.5), w_mix = abs(1.0 - 2.0 * w_ph0);
  vec2 w_p = v_ort.xz * 1.4;
  vec2 w_o0 = -w_fl * w_ph0 * 3.0, w_o1 = -w_fl * w_ph1 * 3.0 + vec2(0.43, 0.71);
  float w_e = 0.06;
  float w_h0 = mix(welle(w_p + w_o0, u_zeit), welle(w_p + w_o1, u_zeit), w_mix);
  float w_hx = mix(welle(w_p + w_o0 + vec2(w_e, 0.0), u_zeit), welle(w_p + w_o1 + vec2(w_e, 0.0), u_zeit), w_mix);
  float w_hz = mix(welle(w_p + w_o0 + vec2(0.0, w_e), u_zeit), welle(w_p + w_o1 + vec2(0.0, w_e), u_zeit), w_mix);
  float w_amp = 0.025 + 0.045 * clamp(length(w_fl), 0.0, 1.0) + wd.a * 0.09;   // Neigung ~0.1-0.2 (vorher bis 1: milchig)
  // Fernbereich: Wellen ausblenden, sonst Pixelrauschen (Fußabdruck wie beim Relief)
  float w_fp = max(length(dFdx(v_ort)), length(dFdy(v_ort)));
  w_amp *= 1.0 - smoothstep(0.08, 0.6, w_fp);
  n = normalize(vec3(-(w_hx - w_h0) / w_e * w_amp, 1.0, -(w_hz - w_h0) / w_e * w_amp));
  float w_rand = 1.0 - smoothstep(0.0, 0.6, w_tiefe);              // Uferband: trüb (aufgewirbeltes Sediment)
  vec3 w_koerper = mix(u_farbe.rgb, u_spiegel, w_rand * 0.9);
  float w_alpha = mix(u_farbe.a, 0.9, w_rand) * smoothstep(0.0, 0.07, w_tiefe);   // weicher Rand am Ufer
  float w_schaum = wd.a * smoothstep(0.35, 0.75, wn(v_ort.xz * 3.0 - w_fl * u_zeit * 1.2 + vec2(u_zeit * 0.4, 0.0)) + wd.a * 0.35);
  w_schaum += smoothstep(0.1, 0.0, abs(w_tiefe - 0.08)) * 0.35 * smoothstep(0.55, 0.8, wn(v_ort.xz * 4.0 + u_zeit * 0.3));   // feiner Saum
  grund = vec4(w_koerper, w_alpha);
#endif
#if GELAENDE || TRIPLANAR || RELIEFKARTE
  {
    // Relief aus der Belaghelligkeit (Oberflächengradient über Bildschirm-Ableitungen)
    vec3 dpdx = dFdx(v_ort), dpdy = dFdy(v_ort);
    float dhx = dFdx(b_hoehe), dhy = dFdy(b_hoehe);
    vec3 r1 = cross(dpdy, n), r2 = cross(n, dpdx);
    float det = dot(dpdx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    // Fußabdruck: Texel je Pixel. Ab ~1 Texel/Pixel ist die Ableitung Pixelrauschen und flimmert bei Bewegung -> Relief ausblenden (30.11.2026)
    float fp = b_texel > 0.0 ? max(length(dpdx), length(dpdy)) / b_texel : max(length(dFdx(v_uv)), length(dFdy(v_uv))) * b_ts;
    float rk = 1.0 - smoothstep(0.35, 1.0, fp);
    n = normalize(abs(det) * n - grad * u_relief * rk);
  }
#endif
#if KARTE_NORMAL
  vec3 t = normalize(v_tangente.xyz - n * dot(n, v_tangente.xyz));
  vec3 b = cross(n, t) * v_tangente.w;
  vec3 kn = texture(u_karte_normal, v_uv).xyz * 2.0 - 1.0;
  kn.xy *= u_normal_staerke;
  n = normalize(mat3(t, b, n) * kn);
#endif
#if NORMALEN_ALS_FARBE
  ausgabe = vec4(n * 0.5 + 0.5, 1.0);
  return;
#endif
  vec3 farbe = u_emission;
#if KARTE_EMISSION
  farbe *= texture(u_karte_emission, v_uv).rgb;
#endif
#if LICHT
  float metall = u_metall, rauheit = u_rauheit;
#if KARTE_MR
  vec4 mr = texture(u_karte_mr, v_uv);
  rauheit *= mr.g;
  metall *= mr.b;
#endif
  float ao = 1.0;
#if KARTE_AO
  ao = 1.0 + u_ao_staerke * (texture(u_karte_ao, v_uv).r - 1.0);
#endif
  vec3 v = normalize(u_kamera - v_ort);
  for (int i = 0; i < ${MAX_LICHTER}; i++) {
    if (i >= u_lichter) break;
    Licht li = u_licht[i];
    int art = int(li.farbe.w + 0.5);
    vec3 lf = li.farbe.rgb;
    if (art == 0) { farbe += lf * grund.rgb * ao; continue; }
    if (art == 4) { float w = 0.5 * dot(n, normalize(li.richtung.xyz)) + 0.5; farbe += mix(li.boden.rgb, lf, w) * grund.rgb * ao; continue; }
    vec3 l;
    float staerke = 1.0;
    if (art == 1) { l = normalize(li.richtung.xyz); }
    else {
      vec3 zum = li.ort.xyz - v_ort;
      float d = length(zum);
      l = zum / max(d, 1e-6);
      staerke = daempfung(d, li.ort.w);
      if (art == 3) staerke *= glatte_stufe(li.extra.x, li.extra.y, dot(l, normalize(li.richtung.xyz)));
    }
    if (li.extra.z >= 0.0) staerke *= schatten_probe(int(li.extra.z + 0.5), v_ort, n, l);
    if (art == 1 && u_wolken_zug.z > 0.0 && l.y > 0.05) staerke *= 1.0 - u_wolken_zug.z * wk_dichte(v_ort.xz + l.xz / l.y * (u_wolken.z - v_ort.y), 3);   // Wolkenschatten
    float nl = dot(n, l);
#if PHYSIKALISCH
    farbe += ggx(n, v, l, grund.rgb, metall, rauheit) * lf * staerke;
#else
    farbe += grund.rgb * lf * max(nl, 0.0) * staerke;
#if PHONG
    if (nl > 0.0) farbe += u_spiegel * lf * pow(max(dot(n, normalize(l + v)), 0.0), u_glanz) * staerke;
#endif
#endif
  }
#else
  farbe += grund.rgb;
#endif
#if WASSER && LICHT
  {   // Spiegelung: Himmel aus der Nebel-/Horizontfarbe zum Zenit hin, Ufer spiegeln dunkel (Bäume, Böschung), Sonnenglanz
    vec3 wv = normalize(u_kamera - v_ort);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, wv), 0.0), 5.0);
    vec3 wr = reflect(-wv, n);
    vec3 hor = u_nebel.w > 0.5 ? u_nebel.rgb : vec3(0.55, 0.65, 0.72);
    vec3 himmel = mix(hor * 0.95, hor * vec3(0.4, 0.55, 0.9), clamp(wr.y * 1.4, 0.0, 1.0));
    himmel = mix(hor * 0.2 + vec3(0.01, 0.03, 0.012), himmel, smoothstep(0.12, 0.55, wr.y));   // flache Strahlen treffen Ufer und Bäume: dunkel
    if (u_wolken.x > 0.0 && wr.y > 0.08) {   // Wolken spiegeln sich (derselbe Wolkenzug wie Himmel und Schatten)
      float dk = wk_dichte(v_ort.xz + wr.xz / wr.y * (u_wolken.z - v_ort.y), 4);
      himmel = mix(himmel, mix(u_wolke_dunkel, u_wolke_hell, 0.65), dk * u_wolken.y * smoothstep(0.12, 0.5, wr.y));
    }
    float ufer = 1.0 - smoothstep(0.15, 1.4, w_tiefe);
    himmel = mix(himmel, hor * 0.25 + vec3(0.01, 0.025, 0.01), ufer * 0.75);
    vec3 glanz = vec3(0.0);
    for (int i = 0; i < ${MAX_LICHTER}; i++) {
      if (i >= u_lichter) break;
      if (int(u_licht[i].farbe.w + 0.5) != 1) continue;
      vec3 l = normalize(u_licht[i].richtung.xyz);
      float sch = u_licht[i].extra.z >= 0.0 ? schatten_probe(int(u_licht[i].extra.z + 0.5), v_ort, n, l) : 1.0;
      glanz += u_licht[i].farbe.rgb * (pow(max(dot(wr, l), 0.0), 600.0) * 6.0 + pow(max(dot(wr, l), 0.0), 60.0) * 0.25) * sch;
    }
    farbe = mix(farbe, himmel, fres * (1.0 - w_rand * 0.4)) + glanz * (1.0 - w_rand * 0.7);
    grund.a = max(grund.a, fres * smoothstep(0.0, 0.07, w_tiefe));
    vec3 sl = vec3(0.0);
    for (int i = 0; i < ${MAX_LICHTER}; i++) { if (i >= u_lichter) break; sl += u_licht[i].farbe.rgb * (int(u_licht[i].farbe.w + 0.5) == 1 ? 0.8 : 0.5); }
    farbe = mix(farbe, vec3(0.85, 0.9, 0.92) * min(sl, vec3(1.6)), clamp(w_schaum, 0.0, 1.0) * 0.85);
    grund.a = max(grund.a, clamp(w_schaum, 0.0, 1.0) * smoothstep(0.0, 0.05, w_tiefe));
  }
#endif
#if WOLKEN
  if (u_wolken.x > 0.0) {   // Strahl von der Kamera trifft die Wolkenebene
    vec3 wd = normalize(v_ort - u_kamera);
    if (wd.y > 0.0) {
      vec2 xz = u_kamera.xz + wd.xz / max(wd.y, 0.03) * (u_wolken.z - u_kamera.y);
      float dk = wk_dichte(xz, 5);
      vec2 zs = normalize(u_wolke_sonne.xz + vec2(1e-4)) * u_wolken.w * 0.3;
      float dk2 = wk_dichte(xz + zs, 4);
      float hell = clamp(0.62 + (dk - dk2) * 1.6 - dk * 0.3, 0.0, 1.0);
      vec3 wc = mix(u_wolke_dunkel, u_wolke_hell, hell);
      float sn = max(dot(wd, normalize(u_wolke_sonne)), 0.0);
      wc += u_wolke_hell * (pow(sn, 10.0) * 0.9 * (1.0 - dk) * dk * 2.0 + pow(sn, 3.0) * 0.15);   // Silberrand, Streulicht um die Sonne
      float fern = 1.0 - smoothstep(0.02, 0.4, wd.y);
      wc = mix(wc, farbe, fern * 0.65);
      farbe = mix(farbe, wc, dk * u_wolken.y * smoothstep(0.0, 0.12, wd.y));
    }
  }
#endif
#if KANTE
  float kf = pow(1.0 - abs(dot(normalize(v_normale), normalize(u_kamera - v_ort))), u_kante_exp);
  farbe += u_kante * v_farbe.rgb * kf;
  grund.a = max(grund.a, clamp(kf, 0.0, 1.0));
#endif
#if NEBEL
  float nf = 1.0;
  if (u_nebel.w < 1.5) nf = clamp((u_nebel_werte.y - v_tiefe) / (u_nebel_werte.y - u_nebel_werte.x), 0.0, 1.0);
  else { float q = u_nebel_werte.x * v_tiefe; nf = exp(-q * q); }
  farbe = mix(u_nebel.rgb, farbe, nf);
#endif
#if LINEAR_AUSGABE
  ausgabe = vec4(farbe, grund.a);
#else
  ausgabe = vec4(srgb(ton(farbe)), grund.a);
#endif
#endif
}
`;
}

/** Schattenkarte: nur Tiefe (Alpha-Maske beachtet). */
export function schattenFlaechenShader(m = {}) {
  const tex = !!(m.alpha_maske && m.karte_grund);
  return `#version 300 es
precision highp float;
uniform vec4 u_farbe;
uniform float u_alpha_schwelle;
${tex ? 'uniform sampler2D u_karte_grund;' : ''}
in vec2 v_uv;
out vec4 ausgabe;
void main() { float a = u_farbe.a${tex ? ' * texture(u_karte_grund, v_uv).a' : ''}; if (a < u_alpha_schwelle) discard; ausgabe = vec4(1.0); }
`;
}

/** Vollbild-Dreieck der Nachbearbeitung. */
export const VOLLBILD_ECKEN = `#version 300 es
precision highp float;
const vec2 p[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 v_uv;
void main() { v_uv = p[gl_VertexID] * 0.5 + 0.5; gl_Position = vec4(p[gl_VertexID], 0.0, 1.0); }
`;

/** Nachbearbeitung: art 'hell' (Helligkeit über Schwelle), 'weich' (Gauß 9 Proben in richtung), 'abschluss' (Bild + Leuchten, Vignette, Ton-Abbildung, sRGB). */
export function nachShader(art) {
  const kopf = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 ausgabe;
uniform sampler2D u_bild;
uniform sampler2D u_leuchten;
uniform vec2 u_richtung;
uniform float u_schwelle;
uniform float u_staerke;
uniform float u_vignette;
uniform float u_belichtung;
uniform int u_ton;
`;
  if (art === 'hell') return `${kopf}void main() { vec3 c = texture(u_bild, v_uv).rgb; float h = max(c.r, max(c.g, c.b)); ausgabe = vec4(c * step(u_schwelle, h), 1.0); }\n`;
  if (art === 'weich') {
    return `${kopf}const float g[5] = float[5](0.2270270270, 0.1945945946, 0.1216216216, 0.0540540541, 0.0162162162);
void main() {
  vec2 px = u_richtung / vec2(textureSize(u_bild, 0));
  vec3 s = texture(u_bild, v_uv).rgb * g[0];
  for (int i = 1; i < 5; i++) { s += texture(u_bild, v_uv + px * float(i)).rgb * g[i]; s += texture(u_bild, v_uv - px * float(i)).rgb * g[i]; }
  ausgabe = vec4(s, 1.0);
}
`;
  }
  return `${kopf}vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
void main() {
  vec4 b = texture(u_bild, v_uv);
  vec3 c = b.rgb + texture(u_leuchten, v_uv).rgb * u_staerke;
  vec2 d = v_uv - 0.5;
  c *= 1.0 - u_vignette * dot(d, d) * 2.0;
  vec3 x = c * u_belichtung;
  if (u_ton == 1) x = x / (1.0 + x);
  else if (u_ton == 2) x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  ausgabe = vec4(srgb(clamp(x, 0.0, 1.0)), b.a);
}
`;
}
