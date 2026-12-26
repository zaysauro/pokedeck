import * as THREE from "three";
import { GAME_FONT } from "@/lib/mesa/font";
import { CARD_H, CARD_W } from "./card";
import { DESK, type Pose } from "./layout";

/** Surroundings (sky, floor, dust). Lives in world space and is hidden in AR, where the real room shows. */
export function createRoom() {
  const g = new THREE.Group();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(14, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `varying vec3 d;
        float n(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 v = normalize(d);
          vec3 c = mix(vec3(0.008, 0.007, 0.008), vec3(0.016, 0.012, 0.011), smoothstep(-0.4, 0.5, v.y));
          float glow = pow(max(dot(v, normalize(vec3(0.0, 0.12, -1.0))), 0.0), 5.0);
          c += vec3(0.085, 0.027, 0.008) * glow + vec3(0.06, 0.045, 0.018) * pow(max(dot(v, normalize(vec3(0.8, 0.3, 0.4))), 0.0), 6.0);
          c += (n(gl_FragCoord.xy) - 0.5) * 0.004;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.renderOrder = -10;
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(5, 64).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: "varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `varying vec2 p;
        void main(){
          float r = length(p);
          float ring = 1.0 - smoothstep(0.0, fwidth(r) * 1.5 + 0.004, abs(fract(r * 1.6) - 0.5) / 1.6);
          vec3 c = vec3(0.014, 0.010, 0.009) + vec3(0.45, 0.30, 0.12) * ring * 0.28;
          gl_FragColor = vec4(c, smoothstep(5.0, 1.2, r));
          #include <colorspace_fragment>
        }`,
    }),
  );
  const N = 150, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.9 + Math.random() * 3.2;
    pos.set([Math.cos(a) * r, 0.2 + Math.random() * 2.4, Math.sin(a) * r], i * 3);
  }
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ color: 0xd9b56a, size: 0.007, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  g.add(sky, floor, dust);
  return { group: g, dust };
}

/** Curved desk hugging the user, with a warm light line on both edges. */
export function createDesk() {
  const g = new THREE.Group();
  const s = Math.PI / 2 - DESK.arc, e = Math.PI / 2 + DESK.arc;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, DESK.outer, s, e, false);
  shape.absarc(0, 0, DESK.inner, e, s, true);
  const top = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.024, bevelEnabled: false, curveSegments: 72 }).rotateX(-Math.PI / 2).translate(0, -0.024, 0),
    new THREE.MeshStandardMaterial({ color: 0x241a15, roughness: 0.62, metalness: 0.08 }),
  );
  g.add(top);
  for (const [r, color] of [[DESK.outer, 0xff7a2f], [DESK.inner, 0xd9b56a]] as const) {
    const pts = Array.from({ length: 73 }, (_, i) => {
      const a = -DESK.arc + (i / 72) * DESK.arc * 2;
      return new THREE.Vector3(Math.sin(a) * r, 0.001, -Math.cos(a) * r);
    });
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.0014, 6), new THREE.MeshBasicMaterial({ color })));
  }
  return g;
}

/** Soft contact shadows, one per card: the main cue for how far a card is from the desk. */
export class Shadows {
  mesh: THREE.InstancedMesh;
  private alpha: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private q = new THREE.Quaternion();
  constructor(max: number) {
    const geo = new THREE.PlaneGeometry(CARD_W * 1.5, CARD_H * 1.4).rotateX(-Math.PI / 2);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    geo.setAttribute("aAlpha", this.alpha);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: "attribute float aAlpha; varying float a; varying vec2 u; void main(){ a = aAlpha; u = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying float a; varying vec2 u; void main(){ vec2 d = abs(u - 0.5) * 2.0; float s = smoothstep(1.0, 0.35, d.x) * smoothstep(1.0, 0.35, d.y); gl_FragColor = vec4(0.0, 0.0, 0.0, s * a); }",
    }), max);
    this.mesh.frustumCulled = false;
  }
  set(i: number, p: THREE.Vector3, q: THREE.Quaternion, visible: boolean) {
    this.v.set(0, 1, 0).applyQuaternion(q);
    this.q.setFromAxisAngle(this.up, Math.atan2(-this.v.x, -this.v.z));
    const k = 1 + Math.max(0, p.y) * 2.5;
    this.m.compose(new THREE.Vector3(p.x, 0.0012, p.z), this.q, new THREE.Vector3(k, 1, k));
    this.mesh.setMatrixAt(i, this.m);
    this.alpha.setX(i, visible && p.y > -0.01 ? 0.62 / (1 + Math.max(0, p.y) * 14) : 0);
  }
  commit(n: number) {
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}

/** Text plate drawn on a canvas: desk buttons and the deck title. */
export function createPlate(w: number, h: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void, anisotropy: number) {
  const el = document.createElement("canvas");
  const px = 6000; // pixels per metre
  el.width = Math.round(w * px); el.height = Math.round(h * px);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
  const redraw = (d = draw) => {
    const c = el.getContext("2d")!;
    c.clearRect(0, 0, el.width, el.height);
    d(c, el.width, el.height);
    t.needsUpdate = true;
  };
  redraw();
  return { mesh, redraw };
}

export type ButtonId = "prev" | "next" | "fan" | "tidy" | "center" | "up" | "down" | "deck" | "sleeve" | "exit"
  // match table
  | "draw" | "go" | "coin" | "search" | "shuffle" | "rules" | "less" | "more" | "mark" | "attack0" | "attack1" | "attack2" | "book-prev" | "book-next";
export interface DeskButton { id: ButtonId; mesh: THREE.Mesh; pose: Pose; hover: number; press: number }
export const BUTTON_W = 0.06, BUTTON_H = 0.026;

export function createButtons(anisotropy: number): DeskButton[] {
  const defs: [ButtonId, string][] = [
    ["down", "Mesa ↓"], ["up", "Mesa ↑"], ["prev", "‹ Voltar"], ["fan", "Leque"], ["next", "Avançar ›"],
    ["tidy", "Arrumar"], ["center", "Centralizar"], ["deck", "Outro deck"], ["sleeve", "Sleeve"], ["exit", "Sair"],
  ];
  return defs.map(([id, label], i) => {
    const { mesh } = createPlate(BUTTON_W, BUTTON_H, (c, W, H) => {
      c.fillStyle = id === "fan" ? "#ff7a2f" : "#2b201a";
      c.strokeStyle = id === "fan" ? "#ffb489" : "rgba(217,181,106,.65)"; c.lineWidth = 4;
      c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 34); c.fill(); c.stroke();
      c.fillStyle = id === "fan" ? "#15110e" : "#f3f1ee";
      c.font = `600 52px ${GAME_FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(label, W / 2, H / 2 + 2, W - 36);
    }, anisotropy);
    const a = (i - (defs.length - 1) / 2) * 0.198, r = 0.333;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -THREE.MathUtils.degToRad(48)));
    return { id, mesh, pose: { p: new THREE.Vector3(Math.sin(a) * r, 0.012, -Math.cos(a) * r), q }, hover: 0, press: 0 };
  });
}

/* ------------------------------------------------------------------ hands & controllers */

const FINGERS = [
  ["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"],
  ["wrist", "index-finger-metacarpal", "index-finger-phalanx-proximal", "index-finger-phalanx-intermediate", "index-finger-phalanx-distal", "index-finger-tip"],
  ["wrist", "middle-finger-metacarpal", "middle-finger-phalanx-proximal", "middle-finger-phalanx-intermediate", "middle-finger-phalanx-distal", "middle-finger-tip"],
  ["wrist", "ring-finger-metacarpal", "ring-finger-phalanx-proximal", "ring-finger-phalanx-intermediate", "ring-finger-phalanx-distal", "ring-finger-tip"],
  ["wrist", "pinky-finger-metacarpal", "pinky-finger-phalanx-proximal", "pinky-finger-phalanx-intermediate", "pinky-finger-phalanx-distal", "pinky-finger-tip"],
];
const BONES = FINGERS.flatMap((f) => f.slice(1).map((b, i) => [f[i], b] as const));

/** Hands built from the tracked joints: a tube per bone and a ball per joint, no downloaded models. */
export class HandView {
  mesh = new THREE.Group();
  private bones: THREE.InstancedMesh; private balls: THREE.InstancedMesh;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private d = new THREE.Vector3(); private s = new THREE.Vector3();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private y = new THREE.Vector3(0, 1, 0);
  constructor() {
    const skin = new THREE.MeshStandardMaterial({ color: 0xb9aa9b, roughness: 0.9 });
    this.bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), skin, BONES.length);
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), skin, BONES.length);
    this.bones.frustumCulled = this.balls.frustumCulled = false;
    this.mesh.add(this.bones, this.balls);
    this.mesh.visible = false;
  }
  update(joints: Partial<Record<string, THREE.Object3D & { jointRadius?: number }>>, parentInverse: THREE.Matrix4) {
    BONES.forEach(([from, to], i) => {
      const j = joints[from], k = joints[to];
      if (!j || !k) return;
      this.a.setFromMatrixPosition(j.matrixWorld).applyMatrix4(parentInverse);
      this.b.setFromMatrixPosition(k.matrixWorld).applyMatrix4(parentInverse);
      // the bones inside the palm are drawn thicker so they merge into one solid shape
      const palm = to.endsWith("metacarpal") || (to.endsWith("phalanx-proximal") && !to.startsWith("thumb"));
      const r = palm ? 0.0125 : THREE.MathUtils.clamp(k.jointRadius ?? 0.008, 0.006, 0.0095);
      this.balls.setMatrixAt(i, this.m.compose(this.b, this.q.identity(), this.s.setScalar(r)));
      this.d.subVectors(this.b, this.a);
      const len = Math.max(this.d.length(), 1e-4);
      this.q.setFromUnitVectors(this.y, this.d.divideScalar(len));
      this.bones.setMatrixAt(i, this.m.compose(this.a.add(this.b).multiplyScalar(0.5), this.q, this.s.set(r, len, r)));
    });
    this.bones.instanceMatrix.needsUpdate = this.balls.instanceMatrix.needsUpdate = true;
  }
}

export function createControllerView() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.062, 6, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.5 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0016, 8, 28).translate(0, 0, -0.03), new THREE.MeshBasicMaterial({ color: 0xff7a2f }));
  g.add(body, ring);
  return g;
}

export function createRay() {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
  geo.setAttribute("color", new THREE.Float32BufferAttribute([1, 0.62, 0.36, 0.25, 0.1, 0.03], 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffb489 }));
  return { line, dot };
}
