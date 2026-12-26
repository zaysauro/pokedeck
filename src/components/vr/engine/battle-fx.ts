import * as THREE from "three";
import { GAME_FONT } from "@/lib/mesa/font";
import { CARD_H, CARD_W, GONE_GLSL } from "./card";
import type { Pose } from "./layout";

/** Particle colour of each energy type. */
export const TYPE_COLOR: Record<string, number> = {
  Fogo: 0xff6a2a, "Água": 0x4db8ff, Planta: 0x67d15a, "Elétrico": 0xffd83a, "Psíquico": 0xc77dff, Lutador: 0xd98a4a,
  Sombrio: 0x8a7bd8, Metal: 0xb9c6d2, "Dragão": 0xe0b84a, Fada: 0xff9ad5, Incolor: 0xf0e6d8,
};
export const DISSOLVE = 1.25; // seconds for a card to be eaten away
const LIFE = 1.15; // seconds each grain stays in the air

/** A one-shot cloud of points; `done` tells when it can be thrown away. */
export class Cloud {
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private t = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, private total: number) {
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  tick(dt: number, height: number) {
    this.t += dt;
    const u = this.points.material.uniforms;
    u.uT.value = this.t; u.uH.value = height;
    return this.t < this.total;
  }
  dispose() { this.points.geometry.dispose(); this.points.material.dispose(); }
}

/** Grains that carry the card's own picture and leave exactly where the card is being eaten away. */
export function ashes(at: Pose, front: THREE.Texture, tint: number) {
  const cols = 44, rows = 60, n = cols * rows;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), seed = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = (i % cols + Math.random()) / cols, v = (Math.floor(i / cols) + Math.random()) / rows;
    pos.set([(u - 0.5) * CARD_W, (v - 0.5) * CARD_H, 0.0006], i * 3); uv.set([u, v], i * 2);
    seed.set([Math.random(), Math.random(), Math.random()], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3));
  const cloud = new Cloud(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uH: { value: 800 }, uFront: { value: front }, uTint: { value: new THREE.Color(tint) } },
    vertexShader: /* glsl */ `attribute vec3 aSeed; uniform float uT, uH; varying vec2 vUv; varying float vLife;
      ${GONE_GLSL}
      void main() {
        vUv = uv;
        float t = (uT - goneAt(uv) * ${DISSOLVE.toFixed(2)}) / (${LIFE.toFixed(2)} * (0.6 + 0.4 * aSeed.x));
        vLife = t;
        vec4 w = modelMatrix * vec4(position, 1.0);
        float k = max(t, 0.0);
        w.y += k * (0.035 + 0.075 * aSeed.y);
        w.x += sin(k * 5.0 + aSeed.z * 6.28) * 0.014 * k + (aSeed.x - 0.5) * 0.05 * k;
        w.z += cos(k * 4.0 + aSeed.x * 6.28) * 0.014 * k + (aSeed.z - 0.5) * 0.05 * k;
        vec4 mv = viewMatrix * w;
        gl_Position = t < 0.0 || t > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        gl_PointSize = max(1.0, (0.0021 + 0.0016 * aSeed.z) * (1.0 - 0.75 * k) * uH * projectionMatrix[1][1] * 0.5 / -mv.z);
      }`,
    fragmentShader: /* glsl */ `uniform sampler2D uFront; uniform vec3 uTint; varying vec2 vUv; varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float hot = 1.0 - smoothstep(0.0, 0.35, vLife);
        vec3 c = mix(texture2D(uFront, vUv).rgb, uTint, 0.25 + 0.6 * hot) * (1.0 + hot);
        gl_FragColor = vec4(c, (1.0 - smoothstep(0.45, 1.0, vLife)) * smoothstep(0.5, 0.3, d));
        #include <colorspace_fragment>
      }`,
  }), DISSOLVE + LIFE + 0.1);
  cloud.points.position.copy(at.p); cloud.points.quaternion.copy(at.q);
  return cloud;
}

/** Sparks thrown up by a hit; more of them for more damage. */
export function sparks(at: THREE.Vector3, color: number, power: number) {
  const n = Math.round(40 + 110 * power), pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, out = 0.05 + Math.random() * 0.17 * (0.6 + power);
    vel.set([Math.cos(a) * out, 0.06 + Math.random() * 0.2, Math.sin(a) * out], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aVel", new THREE.BufferAttribute(vel, 3));
  const cloud = new Cloud(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uH: { value: 800 }, uTint: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `attribute vec3 aVel; uniform float uT, uH; varying float vLife;
      void main() {
        vLife = uT / (0.45 + fract(aVel.x * 91.0) * 0.35);
        float s = uT * (1.0 - 0.5 * min(vLife, 1.0));
        vec4 w = modelMatrix * vec4(position + aVel * s - vec3(0.0, 0.42 * uT * uT, 0.0), 1.0), mv = viewMatrix * w;
        gl_Position = vLife > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        gl_PointSize = max(1.0, 0.0042 * (1.0 - vLife) * uH * projectionMatrix[1][1] * 0.5 / -mv.z);
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uTint; varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85), uTint, smoothstep(0.0, 0.4, vLife)), smoothstep(0.5, 0.1, d));
        #include <colorspace_fragment>
      }`,
  }), 0.9);
  cloud.points.position.copy(at);
  return cloud;
}

/** Text that jumps out of a card, floats up and fades. Always faces the viewer. */
export class Shout {
  sprite: THREE.Sprite;
  private t = 0;
  constructor(private from: THREE.Vector3, text: string, o: { color: string; small?: string; size?: number; life?: number; calm?: boolean }) {
    const el = document.createElement("canvas"), W = (el.width = 768), H = (el.height = 320), c = el.getContext("2d")!;
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    const write = (t: string, y: number, px: number, fill: string) => {
      c.font = `800 ${px}px ${GAME_FONT}`; c.lineWidth = px * 0.17; c.strokeStyle = "rgba(12,8,6,.92)";
      c.strokeText(t, W / 2, y, W - 40); c.fillStyle = fill; c.fillText(t, W / 2, y, W - 40);
    };
    write(text, o.small ? 118 : H / 2, text.length > 7 ? 104 : 190, o.color);
    if (o.small) write(o.small, 266, 64, "#ffe2b8");
    const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.sprite.renderOrder = 20; this.size = o.size ?? 1; this.life = o.life ?? 1.5; this.calm = Boolean(o.calm);
    this.sprite.position.copy(from); this.sprite.scale.setScalar(0.0001);
  }
  private size: number; private life: number; private calm: boolean;
  tick(dt: number) {
    this.t += dt;
    const k = Math.min(this.t / this.life, 1), pop = this.calm ? 1 : this.t < 0.16 ? (this.t / 0.16) * 1.25 : 1 + 0.25 * Math.max(0, 1 - (this.t - 0.16) / 0.14);
    this.sprite.scale.set(0.12 * this.size * pop, 0.05 * this.size * pop, 1);
    this.sprite.position.copy(this.from); this.sprite.position.y += this.calm ? 0.03 : 0.018 + 0.06 * (1 - (1 - k) ** 3);
    this.sprite.material.opacity = 1 - THREE.MathUtils.smoothstep(k, 0.65, 1);
    return k < 1;
  }
  dispose() { this.sprite.material.map?.dispose(); this.sprite.material.dispose(); }
}
