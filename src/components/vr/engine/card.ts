import * as THREE from "three";
import { cardImage, type RarityTier } from "@/lib/tcg/constants";

/** Real trading-card size, in metres: in the headset a card is exactly as big as one in your hand. */
export const CARD_W = 0.063;
export const CARD_H = 0.088;
export const CARD_T = 0.0007;

/** One geometry for front, back and edge, told apart by `aFace` (0/1/2), so each card is one draw call. */
export function createCardGeometry(): THREE.BufferGeometry {
  const w = CARD_W / 2, h = CARD_H / 2, r = 0.0031;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  const g = new THREE.ExtrudeGeometry(s, { depth: CARD_T, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -CARD_T / 2);
  g.clearGroups();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2), face = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const nz = nor.getZ(i);
    const u = pos.getX(i) / CARD_W + 0.5;
    face[i] = nz > 0.5 ? 0 : nz < -0.5 ? 1 : 2;
    uv[i * 2] = face[i] === 1 ? 1 - u : u;
    uv[i * 2 + 1] = pos.getY(i) / CARD_H + 0.5;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("aFace", new THREE.BufferAttribute(face, 1));
  g.computeBoundingSphere();
  return g;
}

/** When each spot of a card disappears (0 = first, 1 = last). The particles use the same map. */
export const GONE_GLSL = /* glsl */ `
float ghash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ghash(i), ghash(i + vec2(1.0, 0.0)), f.x), mix(ghash(i + vec2(0.0, 1.0)), ghash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float goneAt(vec2 u) { return clamp(gnoise(u * vec2(5.0, 7.0)) * 0.42 + gnoise(u * vec2(19.0, 26.0)) * 0.2 + u.y * 0.38, 0.0, 1.0); }`;

const VERT = /* glsl */ `
attribute float aFace;
varying vec2 vUv; varying float vFace; varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec3 vView;
void main() {
  vUv = uv; vFace = aFace;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  mat3 m = mat3(modelMatrix);
  vN = normalize(m * normal); vT = normalize(m * vec3(1.0, 0.0, 0.0)); vB = normalize(m * vec3(0.0, 1.0, 0.0));
  vView = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uFront; uniform sampler2D uBack;
uniform float uReady, uFoil, uHover, uDim, uTime, uSleeve, uBackFoil, uGone;
uniform vec3 uFilm;
varying vec2 vUv; varying float vFace; varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec3 vView;
${GONE_GLSL}
vec3 rainbow(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
void main() {
  float gone = uGone > 0.0 ? goneAt(vUv) - uGone * 1.04 : 1.0;
  if (gone < 0.0) discard;
  vec3 N = normalize(vN), V = normalize(vView);
  vec3 col;
  float gloss = 0.0;
  if (vFace < 0.5) {
    vec3 tex = texture2D(uFront, vUv).rgb;
    float sweep = 0.5 + 0.5 * sin(uTime * 2.4 - vUv.x * 3.0 - vUv.y * 2.0);
    col = mix(mix(vec3(0.035, 0.032, 0.03), vec3(0.09, 0.075, 0.06), sweep), tex, uReady);
    // foil: hue depends on the viewing angle across the card, so it moves as you tilt it
    vec2 a = vec2(dot(V, normalize(vT)), dot(V, normalize(vB)));
    float band = dot(a, vec2(1.7, 1.1)) + vUv.x * 0.55 + vUv.y * 0.35;
    float streak = smoothstep(0.25, 1.0, 0.5 + 0.5 * sin((band + vUv.x * 0.4) * 9.0));
    float lum = dot(tex, vec3(0.299, 0.587, 0.114));
    col += rainbow(band) * streak * uFoil * uReady * (0.25 + 0.75 * lum);
    gloss = 0.10 + uFoil * 0.35 + uSleeve * 0.10;
    // the coloured edge of the sleeve film shows around the front of the card
    vec2 s = min(vUv, 1.0 - vUv) * vec2(63.0, 88.0);
    col = mix(col, uFilm, uSleeve * (1.0 - smoothstep(0.9, 1.15, min(s.x, s.y))));
  } else if (vFace < 1.5) {
    col = texture2D(uBack, vUv).rgb; gloss = 0.12 + uSleeve * 0.08;
    vec2 a = vec2(dot(V, normalize(vT)), dot(V, normalize(vB)));
    float band = dot(a, vec2(1.6, 1.2)) + vUv.x * 0.6 - vUv.y * 0.4;
    col += rainbow(band) * smoothstep(0.1, 1.0, 0.5 + 0.5 * sin(band * 8.0)) * uBackFoil * (0.3 + 0.7 * dot(col, vec3(0.299, 0.587, 0.114)));
  } else {
    col = mix(vec3(0.72, 0.70, 0.66), uFilm, uSleeve);
  }
  vec3 L = normalize(vec3(0.25, 1.0, 0.45));
  col *= 0.80 + 0.20 * max(dot(N, L), 0.0);
  col += pow(max(dot(N, normalize(L + V)), 0.0), 46.0) * gloss;
  vec2 e = min(vUv, 1.0 - vUv) * vec2(${CARD_W.toFixed(4)}, ${CARD_H.toFixed(4)});
  float rim = 1.0 - smoothstep(0.0, 0.0034, min(e.x, e.y));
  col = mix(col, vec3(1.0, 0.36, 0.09), uHover * (rim * 0.9 + 0.04));
  col *= 1.0 - uDim * 0.72;
  col = mix(col, vec3(1.0, 0.52, 0.16) * 1.6, 1.0 - smoothstep(0.0, 0.07, gone));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const FOIL: Record<RarityTier, number> = { 0: 0, 1: 0.12, 2: 0.24, 3: 0.36 };

export type CardMaterial = THREE.ShaderMaterial & {
  uniforms: Record<"uFront" | "uBack" | "uReady" | "uFoil" | "uHover" | "uDim" | "uTime" | "uSleeve" | "uFilm" | "uBackFoil" | "uGone", THREE.IUniform>;
};

export function createCardMaterial(back: THREE.Texture, blank: THREE.Texture, tier: RarityTier): CardMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      uFront: { value: blank }, uBack: { value: back }, uReady: { value: 0 }, uFoil: { value: FOIL[tier] },
      uHover: { value: 0 }, uDim: { value: 0 }, uTime: { value: 0 },
      uSleeve: { value: 0 }, uFilm: { value: new THREE.Color() }, uBackFoil: { value: 0 }, uGone: { value: 0 },
    },
  }) as unknown as CardMaterial;
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, anisotropy: number) {
  const el = document.createElement("canvas");
  el.width = w; el.height = h;
  draw(el.getContext("2d")!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

/** Card back: PokéDeck's own design (three fanned cards on a guilloche of concentric lines). */
export function createBackTexture(anisotropy: number) {
  return canvasTexture(630, 880, (c) => {
    c.fillStyle = "#efe6d6"; c.fillRect(0, 0, 630, 880);
    c.fillStyle = "#15110e"; c.beginPath(); c.roundRect(26, 26, 578, 828, 22); c.fill();
    c.save(); c.clip();
    const g = c.createRadialGradient(315, 440, 20, 315, 440, 520);
    g.addColorStop(0, "#5a2410"); g.addColorStop(0.55, "#24140d"); g.addColorStop(1, "#110d0b");
    c.fillStyle = g; c.fillRect(0, 0, 630, 880);
    c.lineWidth = 1.6;
    for (let i = 0; i < 46; i++) {
      c.strokeStyle = i % 5 === 0 ? "rgba(217,181,106,.42)" : "rgba(255,122,47,.13)";
      c.save(); c.translate(315, 440); c.rotate((i * Math.PI) / 23); c.beginPath(); c.ellipse(0, 0, 90 + i * 9, 300 + i * 4, 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
    c.restore();
    c.strokeStyle = "#d9b56a"; c.lineWidth = 3; c.beginPath(); c.roundRect(44, 44, 542, 792, 14); c.stroke();
    for (const [rot, fill] of [[-0.32, "#2b1a12"], [0.32, "#2b1a12"], [0, "#ff7a2f"]] as const) {
      c.save(); c.translate(315, 520); c.rotate(rot); c.fillStyle = fill; c.strokeStyle = "#d9b56a"; c.lineWidth = 4;
      c.beginPath(); c.roundRect(-62, -176, 124, 174, 12); c.fill(); c.stroke(); c.restore();
    }
    c.fillStyle = "#15110e"; c.font = "italic 104px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("D", 313, 434);
  }, anisotropy);
}

/** Shown for the cards that have no scan in the catalogue. */
function createNameTexture(name: string, anisotropy: number) {
  return canvasTexture(315, 440, (c) => {
    c.fillStyle = "#1b1613"; c.fillRect(0, 0, 315, 440);
    c.strokeStyle = "#d9b56a"; c.lineWidth = 3; c.strokeRect(16, 16, 283, 408);
    c.fillStyle = "#f3f1ee"; c.font = "34px Georgia, serif"; c.textAlign = "center";
    const lines: string[] = [];
    for (const word of name.split(" ")) {
      const last = lines[lines.length - 1];
      if (last && c.measureText(`${last} ${word}`).width < 250) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    lines.slice(0, 6).forEach((l, i, a) => c.fillText(l, 157, 210 + (i - (a.length - 1) / 2) * 42, 260));
    c.fillStyle = "#8b8a93"; c.font = "15px sans-serif"; c.fillText("Imagem indisponível", 157, 392);
  }, anisotropy);
}

/**
 * Card scans. The table shows the small version of every card; the large one is only fetched for cards
 * being looked at, and at most `HIGH_LIMIT` stay in memory (each costs ~2.6 MB of GPU memory).
 */
const HIGH_LIMIT = 14;
export class CardTextures {
  private low = new Map<string, THREE.Texture>();
  private high = new Map<string, THREE.Texture>();
  private pending = new Set<string>();
  private abort = new AbortController();
  constructor(private anisotropy: number) {}

  private async fetchTexture(url: string) {
    const res = await fetch(url, { signal: this.abort.signal });
    if (!res.ok) throw new Error(String(res.status));
    const bmp = await createImageBitmap(await res.blob(), { imageOrientation: "flipY" });
    const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.anisotropy;
    t.needsUpdate = true;
    return t;
  }

  async loadLow(key: string, name: string, image: string | null, apply: (t: THREE.Texture) => void) {
    const hit = this.low.get(key);
    if (hit) return apply(hit);
    let t: THREE.Texture;
    try {
      const url = cardImage(image, "low");
      if (!url) throw new Error("no scan");
      t = await this.fetchTexture(url);
    } catch {
      if (this.abort.signal.aborted) return;
      t = createNameTexture(name, this.anisotropy);
    }
    if (this.abort.signal.aborted) return t.dispose();
    this.low.set(key, t);
    apply(t);
  }

  /** `release` puts the card back on its small texture when the large one is evicted. */
  async loadHigh(key: string, image: string | null, apply: (t: THREE.Texture) => void, release: (key: string, low: THREE.Texture) => void) {
    const hit = this.high.get(key);
    if (hit) {
      this.high.delete(key); this.high.set(key, hit); // most recently used last
      return apply(hit);
    }
    const url = cardImage(image, "high");
    if (!url || this.pending.has(key)) return;
    this.pending.add(key);
    try {
      const t = await this.fetchTexture(url);
      if (this.abort.signal.aborted) return t.dispose();
      this.high.set(key, t);
      apply(t);
      while (this.high.size > HIGH_LIMIT) {
        const [old, tex] = this.high.entries().next().value!;
        const low = this.low.get(old);
        if (!low) break;
        this.high.delete(old);
        release(old, low);
        tex.dispose();
      }
    } catch { /* the small version stays on screen */ } finally { this.pending.delete(key); }
  }

  dispose() {
    this.abort.abort();
    for (const t of [...this.low.values(), ...this.high.values()]) t.dispose();
    this.low.clear(); this.high.clear();
  }
}
