import * as THREE from "three";
import { rarityTier } from "@/lib/tcg/constants";
import { VR_MAX_CARDS, type VrCard, type VrDeck } from "@/lib/vr/types";
import {
  CARD_H, CARD_W, CardTextures, createBackTexture, createCardGeometry, createCardMaterial, type CardMaterial,
} from "./card";
import { drawSleeve, sleeveOf, type SleeveChoice } from "@/lib/vr/sleeves";
import { FAN_SIZE, deskLayout, fanOffset, onDesk, pose, type Pose } from "./layout";
import {
  BUTTON_H, BUTTON_W, HandView, Shadows, createButtons, createControllerView, createDesk, createPlate, createRay, createRoom,
  type ButtonId, type DeskButton,
} from "./room";

export type XrMode = "immersive-vr" | "immersive-ar";

export interface EngineEvents {
  /** card being examined in the browser view (null = none) */
  onInspect(index: number | null): void;
  onSession(mode: XrMode | null): void;
  /** the "Outro deck" button was pressed inside the headset */
  onNextDeck(): void;
  /** the "Sleeve" button was pressed inside the headset */
  onNextSleeve(): void;
}

export interface SleeveSkin { texture: THREE.Texture; film: THREE.Color; holo: boolean }
export type Place = "home" | "held" | "desk" | "air";
export interface Card {
  data: VrCard; key: string; mesh: THREE.Mesh<THREE.BufferGeometry, CardMaterial>;
  home: Pose; rest: Pose; place: Place;
  /** pose of the card relative to the hand holding it */
  grip: Pose; since: number;
  flipT: number; flip: number; zoomT: number; hover: number; fanned: boolean;
}

export interface Hand {
  i: number; ray: THREE.Object3D; gripSpace: THREE.Object3D; joints: THREE.XRHandSpace;
  source: XRInputSource | null; active: boolean; isHand: boolean;
  p: THREE.Vector3; q: THREE.Quaternion; tip: THREE.Vector3; o: THREE.Vector3; d: THREE.Vector3;
  held: Card | null; hoverCard: Card | null; hoverButton: DeskButton | null; near: boolean; hit: number;
  view: THREE.Group; handView: HandView; line: THREE.Line; dot: THREE.Mesh;
  buttons: boolean[]; stick: number; poked: DeskButton | null;
}

const Y = new THREE.Vector3(0, 1, 0);
const TABLE_BELOW_EYES = 0.5;
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/**
 * The card table. One scene serves the browser (mouse/touch), VR and AR.
 *
 * All card logic runs in "stage" space (user at the origin, desk top at y = 0). Entering the headset only
 * moves the stage to where the person is; hands are converted into stage space every frame. Cards are
 * never re-parented: each frame computes where a card should be and eases it there, so any change of
 * owner (desk → hand → other hand → desk) is continuous.
 */
export class CardTableEngine {
  protected renderer: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected camera = new THREE.PerspectiveCamera(50, 1, 0.01, 40);
  protected stage = new THREE.Group();
  protected room = createRoom();
  protected desk = createDesk();
  protected shadows = new Shadows(170);
  protected buttons: DeskButton[];
  protected plate: ReturnType<typeof createPlate>;
  protected geometry = createCardGeometry();
  protected back: THREE.Texture;
  /** null = bare cards, showing PokéDeck's own back */
  protected sleeve: SleeveSkin | null = null;
  protected sleeveJob = 0;
  protected blank = new THREE.DataTexture(new Uint8Array([20, 18, 16, 255]), 1, 1);
  protected textures: CardTextures;
  protected cards: Card[] = [];
  protected hands: Hand[] = [];
  protected fan: { hand: Hand; grip: Pose; page: number; since: number } | null = null;
  protected fanPage = 0;
  protected ro: ResizeObserver;
  protected last = 0;
  protected time = 0;
  protected deckTop = 0;
  protected mode: XrMode | null = null;
  protected needsCenter = false;
  /** false when the headset only reports poses relative to the starting eye position */
  protected floorTracked = true;
  protected head = pose();
  protected disposed = false;
  protected anisotropy: number;
  protected calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* browser view */
  protected look = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0 };
  protected base = { pitch: -0.7 };
  protected inspected: Card | null = null;
  protected view = { yaw: 0, yawT: 0, pitch: 0, pitchT: 0, zoom: 1, zoomT: 1, panX: 0, panY: 0 };
  protected pointers = new Map<number, { x: number; y: number }>();
  protected drag: { x: number; y: number; moved: boolean; vx: number; vy: number; t: number } | null = null;
  protected taken = false;
  protected pinch = 0;
  protected ndc = new THREE.Vector2(0, 0);
  protected hoverCard: Card | null = null;

  /* scratch objects (no allocations per frame) */
  protected inv = new THREE.Matrix4();
  protected invQ = new THREE.Quaternion();
  protected t1 = pose();
  protected t2 = pose();
  protected v1 = new THREE.Vector3();
  protected v2 = new THREE.Vector3();
  protected q1 = new THREE.Quaternion();

  constructor(protected host: HTMLElement, protected events: EngineEvents) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.xr.enabled = true;
    this.renderer.xr.setFramebufferScaleFactor(1.2);
    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const el = this.renderer.domElement;
    el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;outline:none";
    host.appendChild(el);

    this.back = createBackTexture(this.anisotropy);
    this.blank.needsUpdate = true;
    this.textures = new CardTextures(this.anisotropy);
    this.buttons = this.makeButtons();
    this.plate = createPlate(0.46, 0.1, () => undefined, this.anisotropy);
    this.plate.mesh.position.set(0, 0.3, -1.05);
    this.plate.mesh.scale.setScalar(1.7);

    this.stage.position.y = 0.75;
    this.stage.add(this.desk, this.shadows.mesh, this.plate.mesh, ...this.buttons.map((b) => b.mesh));
    for (const b of this.buttons) b.mesh.visible = false;
    this.plate.mesh.visible = false; // the page shows the title as text outside the headset
    const key = new THREE.DirectionalLight(0xffe2c4, 2.1);
    key.position.set(0.6, 2, 0.9);
    this.scene.add(new THREE.HemisphereLight(0xffe9d6, 0x2a1d18, 1.5), key, this.room.group, this.stage);
    this.camera.rotation.order = "YXZ";
    for (const i of [0, 1]) this.hands.push(this.createHand(i));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.bindPointer(el);
    // fires after three.js has restored its own state, so the browser view can be resized safely
    this.renderer.xr.addEventListener("sessionend", () => this.leave());
    this.renderer.setAnimationLoop((t, frame) => this.tick(t, frame));
  }

  /* hooks for scenes built on top of this one */
  protected makeButtons(): DeskButton[] { return createButtons(this.anisotropy); }
  /** Browser: a press began. Returning true takes over the drag. */
  protected dragStart(): boolean { return false; }
  protected dragEnd(_moved: boolean) {}
  protected tapped() {
    if (this.inspected) { if (this.cameraHits(this.inspected)) this.flipInspected(); else this.inspect(null); }
    else { const c = this.pickFromCamera(); if (c) this.inspect(this.cards.indexOf(c)); }
  }

  /* ================================================================== decks */

  setDeck(deck: VrDeck) {
    this.inspect(null);
    for (const h of this.hands) h.held = null;
    for (const c of this.cards) { this.stage.remove(c.mesh); c.mesh.material.dispose(); }
    this.textures.dispose();
    this.textures = new CardTextures(this.anisotropy);
    this.fanPage = 0; this.deckTop = 0;
    const list = deck.cards.slice(0, VR_MAX_CARDS);
    const homes = deskLayout(list.length);
    this.cards = list.map((data, i) => {
      const mesh = new THREE.Mesh(this.geometry, createCardMaterial(this.back, this.blank, rarityTier(data.rarity)));
      // dealt from a face-down pile in the middle of the desk
      mesh.position.set(0, 0.003 + (list.length - i) * 0.0008, -0.5);
      mesh.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, Math.PI, 0));
      this.applySleeve(mesh.material);
      this.stage.add(mesh);
      const c: Card = {
        data, key: `${i}:${data.id}`, mesh, home: homes[i], rest: pose(), place: "home", grip: pose(),
        since: -i * 0.022 - 0.15, flipT: 0, flip: 0, zoomT: 1, hover: 0, fanned: false,
      };
      if (this.calm) { mesh.position.copy(c.home.p); mesh.quaternion.copy(c.home.q); }
      void this.textures.loadLow(c.key, data.name, data.image, (t) => {
        const u = mesh.material.uniforms;
        if (u.uReady.value === 0) u.uFront.value = t; // a large version may already be showing
        u.uReady.value = 1;
      });
      return c;
    });
    this.plate.redraw((c, W, H) => {
      c.textAlign = "center"; c.fillStyle = "#f3f1ee"; c.font = "210px Georgia, serif"; c.textBaseline = "middle";
      c.fillText(deck.title, W / 2, H * 0.4, W - 80);
      c.fillStyle = "#d9b56a"; c.font = "78px system-ui, sans-serif"; c.fillText(deck.subtitle, W / 2, H * 0.82, W - 80);
    });
    const small = list.length <= 9;
    const pos = small ? [0.4, 0.06] : [0.62, 0.34];
    this.camera.userData.home = new THREE.Vector3(0, pos[0], pos[1]);
    this.base.pitch = -Math.atan2(pos[0], pos[1] + (small ? 0.5 : 0.52));
    this.look = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0 };
  }

  protected async makeSleeve(choice: SleeveChoice, custom: string | null): Promise<SleeveSkin | null> {
    if (choice.id === "none") return null;
    const el = document.createElement("canvas");
    await drawSleeve(el, choice.id, custom);
    const texture = new THREE.CanvasTexture(el);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = this.anisotropy;
    return { texture, film: new THREE.Color(sleeveOf(choice.id).color), holo: choice.holo };
  }
  async setSleeve(choice: SleeveChoice, custom: string | null) {
    const job = ++this.sleeveJob;
    const next = await this.makeSleeve(choice, custom);
    if (this.disposed || job !== this.sleeveJob) { next?.texture.dispose(); return; } // a newer choice was made meanwhile
    const old = this.sleeve;
    this.sleeve = next;
    for (const c of this.cards) this.applySleeve(c.mesh.material);
    old?.texture.dispose();
  }
  protected applySleeve(m: CardMaterial, s = this.sleeve) {
    const u = m.uniforms;
    u.uBack.value = s?.texture ?? this.back;
    u.uSleeve.value = s ? 1 : 0;
    u.uBackFoil.value = s?.holo ? 0.55 : 0;
    if (s) (u.uFilm.value as THREE.Color).copy(s.film);
  }

  protected highRes(c: Card) {
    void this.textures.loadHigh(c.key, c.data.image,
      (t) => { c.mesh.material.uniforms.uFront.value = t; c.mesh.material.uniforms.uReady.value = 1; },
      (key, low) => { const old = this.cards.find((x) => x.key === key); if (old) old.mesh.material.uniforms.uFront.value = low; });
  }

  /* ================================================================== browser view */

  inspect(index: number | null) {
    const c = index === null ? null : this.cards[index] ?? null;
    if (this.inspected === c) return;
    this.inspected = c;
    this.view = { yaw: 0, yawT: 0, pitch: 0, pitchT: 0, zoom: 1, zoomT: 1, panX: 0, panY: 0 };
    if (c) this.highRes(c);
    this.renderer.domElement.style.touchAction = c ? "none" : "pan-y"; // vertical swipes still scroll the page
    this.events.onInspect(c ? this.cards.indexOf(c) : null);
  }
  flipInspected() { this.view.yawT = (Math.round(this.view.yawT / Math.PI) + 1) * Math.PI; this.view.pitchT = 0; }
  /** Browser only: turns the card in hand (or the middle one) face down, to look at its sleeve. */
  showBack() {
    if (this.renderer.xr.isPresenting || !this.cards.length) return;
    if (!this.inspected) this.inspect(Math.floor((this.cards.length - 1) / 2));
    if (Math.abs(Math.round(this.view.yawT / Math.PI)) % 2 === 0) this.flipInspected();
  }
  step(d: number) {
    if (!this.cards.length) return;
    const i = this.inspected ? this.cards.indexOf(this.inspected) : d > 0 ? -1 : 0;
    this.inspect((i + d + this.cards.length) % this.cards.length);
  }
  zoomBy(f: number) { this.view.zoomT = THREE.MathUtils.clamp(this.view.zoomT * f, 1, 3.4); }

  protected resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    if (this.renderer.xr.isPresenting) return;
    this.camera.aspect = w / h;
    // keep a usable horizontal view on phones held upright
    this.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(27)) / this.camera.aspect)), 46, 76);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  protected bindPointer(el: HTMLCanvasElement) {
    const at = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    const spread = () => { const [a, b] = [...this.pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      at(e);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) this.pinch = spread();
      this.taken = this.pointers.size === 1 && this.dragStart();
      this.drag = { x: e.clientX, y: e.clientY, moved: this.pointers.size > 1, vx: 0, vy: 0, t: e.timeStamp };
    });
    el.addEventListener("pointermove", (e) => {
      at(e);
      const prev = this.pointers.get(e.pointerId);
      if (!prev) { if (e.pointerType === "mouse") this.hoverCard = this.inspected ? null : this.pickFromCamera(); return; }
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const s = spread();
        if (this.inspected) {
          this.zoomBy(s / Math.max(this.pinch, 1));
          this.view.panX += (dx / el.clientHeight) * 0.09; this.view.panY -= (dy / el.clientHeight) * 0.09;
        }
        this.pinch = s;
        return;
      }
      const d = this.drag;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === "mouse" ? 4 : 9)) d.moved = true;
      if (!d.moved || this.taken) return;
      const dt = Math.max(1, e.timeStamp - d.t); d.t = e.timeStamp;
      d.vx = d.vx * 0.6 + (dx / dt) * 0.4; d.vy = d.vy * 0.6 + (dy / dt) * 0.4;
      if (this.inspected) {
        this.view.yawT += dx * 0.0085;
        this.view.pitchT = THREE.MathUtils.clamp(this.view.pitchT + dy * 0.0065, -1.25, 1.25);
      } else {
        this.look.yawT = THREE.MathUtils.clamp(this.look.yawT + dx * 0.0022, -1.05, 1.05);
        this.look.pitchT = THREE.MathUtils.clamp(this.look.pitchT + dy * 0.0018, -0.35, 0.5);
      }
    });
    const up = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      const d = this.drag;
      if (this.pointers.size) { if (d) d.moved = true; return; }
      this.drag = null;
      if (this.taken) { this.taken = false; at(e); this.dragEnd(Boolean(d?.moved) && e.type !== "pointercancel"); if (d?.moved || e.type === "pointercancel") return; }
      if (!d || e.type === "pointercancel") return;
      if (d.moved) {
        if (e.timeStamp - d.t > 60) return; // finger stopped before lifting: no throw
        if (this.inspected) { this.view.yawT += d.vx * 0.9; } else { this.look.yawT = THREE.MathUtils.clamp(this.look.yawT + d.vx * 0.25, -1.05, 1.05); }
        return;
      }
      at(e);
      this.tapped();
      this.hoverCard = null;
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", () => { this.hoverCard = null; });
    el.addEventListener("wheel", (e) => {
      if (!this.inspected) return; // let the page scroll
      e.preventDefault(); at(e);
      this.zoomBy(Math.exp(-e.deltaY * 0.0016));
    }, { passive: false });
  }

  protected cameraRay() {
    this.v1.set(this.ndc.x, this.ndc.y, 0.5).unproject(this.camera);
    this.v2.copy(this.camera.position);
    this.v1.sub(this.v2).normalize();
    this.v2.sub(this.stage.position); // the stage is never rotated in the browser view
    return { o: this.v2.clone(), d: this.v1.clone() };
  }
  protected pickFromCamera(): Card | null {
    const { o, d } = this.cameraRay();
    return this.pickByRay(o, d, () => true).card;
  }
  protected cameraHits(c: Card) {
    const { o, d } = this.cameraRay();
    return this.rayQuad(o, d, c.mesh.position, c.mesh.quaternion, CARD_W, CARD_H) !== null;
  }

  /* ================================================================== picking (stage space) */

  protected rayQuad(o: THREE.Vector3, d: THREE.Vector3, p: THREE.Vector3, q: THREE.Quaternion, w: number, h: number): number | null {
    this.q1.copy(q).invert();
    const lo = this.t1.p.copy(o).sub(p).applyQuaternion(this.q1);
    const ld = this.t2.p.copy(d).applyQuaternion(this.q1);
    if (Math.abs(ld.z) < 1e-5) return null;
    const t = -lo.z / ld.z;
    if (t <= 0 || Math.abs(lo.x + ld.x * t) > w / 2 || Math.abs(lo.y + ld.y * t) > h / 2) return null;
    return t;
  }
  protected quadDistance(pt: THREE.Vector3, p: THREE.Vector3, q: THREE.Quaternion, w: number, h: number) {
    this.q1.copy(q).invert();
    const l = this.t1.p.copy(pt).sub(p).applyQuaternion(this.q1);
    return Math.hypot(Math.max(0, Math.abs(l.x) - w / 2), Math.max(0, Math.abs(l.y) - h / 2), l.z);
  }
  protected pickByRay(o: THREE.Vector3, d: THREE.Vector3, ok: (c: Card) => boolean) {
    let card: Card | null = null, best = 2.5;
    for (const c of this.cards) {
      if (!ok(c)) continue;
      const t = this.rayQuad(o, d, c.mesh.position, c.mesh.quaternion, CARD_W * 1.08, CARD_H * 1.06);
      if (t !== null && t < best) { best = t; card = c; }
    }
    return { card, t: best };
  }

  /* ================================================================== headset session */

  static async supported(): Promise<Record<XrMode, boolean>> {
    const xr = typeof navigator !== "undefined" ? navigator.xr : undefined;
    const ask = (m: XrMode) => (xr ? xr.isSessionSupported(m).catch(() => false) : Promise.resolve(false));
    const [vr, ar] = await Promise.all([ask("immersive-vr"), ask("immersive-ar")]);
    return { "immersive-vr": vr, "immersive-ar": ar };
  }

  async enter(mode: XrMode) {
    if (!navigator.xr || this.mode) return;
    const session = await navigator.xr.requestSession(mode, { optionalFeatures: ["local-floor", "hand-tracking"] });
    // enabledFeatures is missing in older browsers; those all grant local-floor
    const floor = !session.enabledFeatures || session.enabledFeatures.includes("local-floor");
    this.floorTracked = floor;
    this.renderer.xr.setReferenceSpaceType(floor ? "local-floor" : "local");
    this.inspect(null);
    this.mode = mode;
    const ar = mode === "immersive-ar";
    this.room.group.visible = !ar;
    this.desk.visible = !ar;
    for (const b of this.buttons) b.mesh.visible = true;
    this.plate.mesh.visible = true;
    this.needsCenter = true;
    try {
      await this.renderer.xr.setSession(session);
      this.renderer.xr.setFoveation(0.3); // printed text matters more than the saved pixels
      this.events.onSession(mode);
    } catch (e) {
      await session.end().catch(() => undefined);
      this.leave();
      throw e;
    }
  }
  exit() { void this.renderer.xr.getSession()?.end(); }

  protected leave() {
    if (!this.mode) return;
    this.mode = null;
    this.fan = null;
    for (const h of this.hands) { h.held = null; h.source = null; h.active = false; h.view.visible = h.line.visible = h.dot.visible = h.handView.mesh.visible = false; }
    for (const b of this.buttons) b.mesh.visible = false;
    this.plate.mesh.visible = false;
    this.room.group.visible = this.desk.visible = true;
    this.room.group.position.set(0, 0, 0);
    this.stage.position.set(0, 0.75, 0); this.stage.quaternion.identity();
    this.tidy();
    if (this.disposed) return;
    this.resize();
    this.events.onSession(null);
  }

  protected createHand(i: number): Hand {
    const xr = this.renderer.xr;
    const ray = xr.getController(i), gripSpace = xr.getControllerGrip(i), joints = xr.getHand(i);
    const view = createControllerView(), handView = new HandView(), { line, dot } = createRay();
    view.visible = line.visible = dot.visible = false;
    this.stage.add(view, handView.mesh, line, dot);
    this.scene.add(ray, gripSpace, joints);
    const h: Hand = {
      i, ray, gripSpace, joints, source: null, active: false, isHand: false,
      p: new THREE.Vector3(), q: new THREE.Quaternion(), tip: new THREE.Vector3(), o: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1),
      held: null, hoverCard: null, hoverButton: null, near: false, hit: 1, view, handView, line, dot, buttons: [], stick: 0, poked: null,
    };
    ray.addEventListener("connected", (e) => { h.source = (e as unknown as { data: XRInputSource }).data; h.isHand = Boolean(h.source.hand); });
    ray.addEventListener("disconnected", () => { this.release(h); if (this.fan?.hand === h) this.fan = null; h.source = null; h.active = false; });
    const start = () => this.press(h), end = () => this.release(h);
    ray.addEventListener("selectstart", start); ray.addEventListener("selectend", end);
    ray.addEventListener("squeezestart", start); ray.addEventListener("squeezeend", end);
    return h;
  }

  protected pulse(h: Hand, strength: number, ms: number) {
    const a = h.source?.gamepad?.hapticActuators?.[0] as unknown as { pulse?: (s: number, ms: number) => Promise<unknown> } | undefined;
    void a?.pulse?.(strength, ms)?.catch(() => undefined);
  }

  /** Puts the desk in front of the person, half a metre below the eyes (works sitting or standing). */
  protected center() {
    this.v1.set(0, 0, -1).applyQuaternion(this.head.q);
    this.stage.position.set(this.head.p.x, this.head.p.y - TABLE_BELOW_EYES, this.head.p.z);
    this.stage.quaternion.setFromAxisAngle(Y, Math.atan2(-this.v1.x, -this.v1.z));
    this.stage.updateMatrixWorld(true);
    this.room.group.position.set(this.head.p.x, this.floorTracked ? 0 : this.head.p.y - 1.25, this.head.p.z);
  }

  protected press(h: Hand) {
    if (h.held) return;
    if (h.hoverButton) return this.pushButton(h.hoverButton, h);
    const c = h.hoverCard;
    if (!c) return;
    const other = this.hands[1 - h.i];
    if (other.held === c) other.held = null; // passed from one hand to the other
    if (c.place !== "held") c.zoomT = 1;
    // bake the flip into the pose so taking the card never makes it jump
    c.flip = c.flipT = 0;
    c.place = "held"; c.since = 0; h.held = c;
    this.invQ.copy(h.q).invert();
    if (h.near) {
      c.grip.q.copy(this.invQ).multiply(c.mesh.quaternion);
      c.grip.p.copy(c.mesh.position).sub(h.p).applyQuaternion(this.invQ);
    } else {
      // pulled from a distance: arrives just above the hand, facing the eyes
      const want = this.facingHead(h, 0.055, this.t2);
      c.grip.q.copy(this.invQ).multiply(want.q);
      c.grip.p.copy(want.p).sub(h.p).applyQuaternion(this.invQ);
    }
    this.highRes(c);
    this.pulse(h, 0.45, 28);
  }

  protected facingHead(h: Hand, lift: number, out: Pose): Pose {
    this.toStage(this.v1.copy(this.head.p));
    out.p.copy(h.p); out.p.y += lift;
    const m = new THREE.Matrix4().lookAt(this.v1, out.p, Y);
    out.q.setFromRotationMatrix(m);
    return out;
  }

  protected release(h: Hand) {
    const c = h.held;
    if (!c) return;
    h.held = null;
    c.since = 0; c.zoomT = 1;
    const p = c.mesh.position;
    c.rest.p.copy(p); c.rest.q.copy(c.mesh.quaternion);
    c.flip = c.flipT = 0;
    this.pulse(h, 0.2, 14);
    if ((this.fan && this.fan.hand !== h && p.distanceTo(this.fan.hand.p) < 0.16) || p.distanceTo(c.home.p) < 0.08) { c.place = "home"; return; }
    if (onDesk(p) && p.y < 0.16) {
      // lay flat where it was dropped, keeping the side that was facing up and its heading
      const up = this.v1.set(0, 0, 1).applyQuaternion(c.rest.q).y >= 0 ? 1 : -1;
      const head = this.v2.set(0, 1, 0).applyQuaternion(c.rest.q).setY(0);
      if (head.lengthSq() < 1e-4) head.set(0, 0, -1);
      head.normalize();
      const z = new THREE.Vector3(0, up, 0), x = new THREE.Vector3().crossVectors(head, z);
      c.rest.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, head, z));
      this.deckTop = (this.deckTop + 1) % 40;
      c.rest.p.y = 0.0015 + this.deckTop * 0.0008; // later cards land on top
      c.place = "desk";
      return;
    }
    c.place = "air"; // stays where it was let go, to be looked at from any side
  }

  protected toggleFan(h: Hand) {
    if (this.fan?.hand === h) { this.fan = null; this.pulse(h, 0.25, 16); return; }
    const want = this.facingHead(h, 0.03, this.t2);
    this.invQ.copy(h.q).invert();
    const grip = pose();
    grip.q.copy(this.invQ).multiply(want.q);
    grip.p.copy(want.p).sub(h.p).applyQuaternion(this.invQ);
    this.fan = { hand: h, grip, page: this.fanPage, since: 0 };
    this.pulse(h, 0.5, 34);
  }

  protected pageBy(d: number) {
    const free = this.cards.filter((c) => c.place === "home").length;
    const pages = Math.max(1, Math.ceil(free / FAN_SIZE));
    this.fanPage = (this.fanPage + d + pages) % pages;
  }

  protected pushButton(b: DeskButton, h: Hand) {
    b.press = 1;
    this.pulse(h, 0.35, 20);
    const actions: Partial<Record<ButtonId, () => void>> = {
      prev: () => this.pageBy(-1),
      next: () => this.pageBy(1),
      fan: () => {
        if (this.fan) { this.fan = null; return; }
        const other = this.hands[1 - h.i];
        this.toggleFan(other.active ? other : h); // the free hand receives the cards
      },
      tidy: () => this.tidy(),
      center: () => this.center(),
      up: () => { this.stage.position.y = Math.min(this.stage.position.y + 0.03, 1.5); },
      down: () => { this.stage.position.y = Math.max(this.stage.position.y - 0.03, 0.2); },
      deck: () => this.events.onNextDeck(),
      sleeve: () => this.events.onNextSleeve(),
      exit: () => this.exit(),
    };
    actions[b.id]?.();
  }

  tidy() {
    for (const c of this.cards) if (c.place !== "held") { c.place = "home"; c.since = 0; c.flip = c.flipT = 0; }
    this.deckTop = 0;
  }

  /* ================================================================== frame */

  protected toStage(v: THREE.Vector3) { return v.applyMatrix4(this.inv); }

  protected tick(ms: number, frame?: XRFrame) {
    const dt = Math.min((ms - this.last) / 1000 || 0.016, 0.05);
    this.last = ms; this.time += dt;
    if (this.mode && frame) this.updateXr(frame, dt);
    else this.updateCamera(dt);
    this.updateCards(dt);
    if (!this.calm) this.room.dust.rotation.y += dt * 0.012;
    this.renderer.render(this.scene, this.camera);
  }

  protected updateCamera(dt: number) {
    const k = this.calm ? 1 : damp(9, dt), l = this.look;
    l.yaw += (l.yawT - l.yaw) * k; l.pitch += (l.pitchT - l.pitch) * k;
    const home = this.camera.userData.home as THREE.Vector3 | undefined;
    if (home) this.camera.position.copy(home).add(this.stage.position);
    this.camera.rotation.set(this.base.pitch + l.pitch, l.yaw, 0);
    this.camera.updateMatrixWorld();
  }

  protected updateXr(frame: XRFrame, dt: number) {
    const space = this.renderer.xr.getReferenceSpace();
    const vp = space && frame.getViewerPose(space);
    if (vp) {
      const { position: p, orientation: o } = vp.transform;
      this.head.p.set(p.x, p.y, p.z); this.head.q.set(o.x, o.y, o.z, o.w);
      if (this.needsCenter) { this.needsCenter = false; this.center(); }
    }
    this.stage.updateMatrixWorld();
    this.inv.copy(this.stage.matrixWorld).invert();
    const stageQ = this.q1.copy(this.stage.quaternion).invert().clone();

    for (const h of this.hands) {
      const tips = h.joints.joints as Partial<Record<string, THREE.Object3D>>;
      const thumb = tips["thumb-tip"], index = tips["index-finger-tip"], wrist = tips["wrist"];
      h.isHand = Boolean(h.source?.hand);
      h.active = Boolean(h.source) && (h.isHand ? Boolean(h.joints.visible && thumb && index && wrist) : h.gripSpace.visible);
      const showHand = h.active && h.isHand && this.mode === "immersive-vr"; // in AR the real hands are visible
      h.handView.mesh.visible = showHand;
      h.view.visible = h.active && !h.isHand;
      if (!h.active) { h.hoverCard = null; h.hoverButton = null; h.line.visible = h.dot.visible = false; continue; }

      if (h.isHand && thumb && index && wrist) {
        thumb.updateWorldMatrix(true, false); index.updateWorldMatrix(true, false); wrist.updateWorldMatrix(true, false);
        h.tip.setFromMatrixPosition(index.matrixWorld);
        h.p.setFromMatrixPosition(thumb.matrixWorld).add(h.tip).multiplyScalar(0.5);
        this.toStage(h.p); this.toStage(h.tip);
        wrist.getWorldQuaternion(h.q).premultiply(stageQ);
        if (showHand) { h.joints.updateMatrixWorld(true); h.handView.update(tips, this.inv); }
      } else {
        h.gripSpace.updateWorldMatrix(true, false);
        h.p.setFromMatrixPosition(h.gripSpace.matrixWorld); this.toStage(h.p);
        h.gripSpace.getWorldQuaternion(h.q).premultiply(stageQ);
        h.tip.copy(h.p);
        h.view.position.copy(h.p); h.view.quaternion.copy(h.q);
      }
      h.ray.updateWorldMatrix(true, false);
      h.o.setFromMatrixPosition(h.ray.matrixWorld); this.toStage(h.o);
      h.ray.getWorldQuaternion(this.invQ).premultiply(stageQ);
      h.d.set(0, 0, -1).applyQuaternion(this.invQ);

      this.hover(h);
      this.gamepad(h, dt);
      this.poke(h);
    }
  }

  protected hover(h: Hand) {
    const before = h.hoverCard;
    h.hoverCard = null; h.hoverButton = null; h.near = false; h.hit = 0.6;
    if (!h.held) {
      const ok = (c: Card) => !(this.fan?.hand === h && c.fanned);
      // touching distance first, then the pointing ray
      let best = h.isHand ? 0.034 : 0.055;
      for (const c of this.cards) {
        if (!ok(c)) continue;
        const d = this.quadDistance(h.p, c.mesh.position, c.mesh.quaternion, CARD_W, CARD_H);
        if (d < best) { best = d; h.hoverCard = c; h.near = true; }
      }
      if (!h.near && this.fan?.hand !== h) {
        const r = this.pickByRay(h.o, h.d, ok);
        let t = r.t;
        h.hoverCard = r.card;
        for (const b of this.buttons) {
          if (!b.mesh.visible) continue;
          const bt = this.rayQuad(h.o, h.d, b.pose.p, b.pose.q, BUTTON_W, BUTTON_H);
          if (bt !== null && bt < t) { t = bt; h.hoverButton = b; h.hoverCard = null; }
        }
        if (h.hoverCard || h.hoverButton) h.hit = t;
      }
    }
    if (h.hoverCard && h.hoverCard !== before) this.pulse(h, 0.12, 8);
    const pointing = Boolean(h.hoverCard || h.hoverButton) && !h.near;
    h.line.visible = !h.held && !h.near && this.fan?.hand !== h && (!h.isHand || pointing);
    h.dot.visible = h.line.visible && pointing;
    h.line.position.copy(h.o);
    h.line.quaternion.setFromUnitVectors(this.v1.set(0, 0, -1), h.d);
    h.line.scale.set(1, 1, h.hit);
    h.dot.position.copy(h.o).addScaledVector(h.d, h.hit);
  }

  /** Bare hands can also press the desk buttons by touching them. */
  protected poke(h: Hand) {
    if (!h.isHand || h.held) return;
    const b = this.buttons.find((x) => x.mesh.visible && this.quadDistance(h.tip, x.pose.p, x.pose.q, BUTTON_W, BUTTON_H) < 0.011) ?? null;
    if (b && b !== h.poked) this.pushButton(b, h);
    if (b || !h.poked || this.quadDistance(h.tip, h.poked.pose.p, h.poked.pose.q, BUTTON_W, BUTTON_H) > 0.028) h.poked = b;
  }

  protected gamepad(h: Hand, dt: number) {
    const g = h.source?.gamepad;
    if (!g || h.isHand) return;
    const down = (i: number) => Boolean(g.buttons[i]?.pressed);
    const tapped = (i: number) => { const d = down(i), was = h.buttons[i] ?? false; h.buttons[i] = d; return d && !was; };
    const a = tapped(4), b = tapped(5);
    if (a || b) {
      if (h.held) { h.held.flipT = h.held.flipT ? 0 : 1; this.pulse(h, 0.3, 18); }
      else if (a) this.toggleFan(h);
    }
    const x = g.axes[2] ?? 0, y = g.axes[3] ?? 0;
    if (h.held) {
      if (Math.abs(y) > 0.2) h.held.zoomT = THREE.MathUtils.clamp(h.held.zoomT - y * dt * 1.8, 1, 3);
    } else if (this.fan?.hand === h) {
      const s = x > 0.6 ? 1 : x < -0.6 ? -1 : 0;
      if (s && s !== h.stick) { this.pageBy(s); this.pulse(h, 0.2, 12); }
      h.stick = s;
    }
  }

  protected updateCards(dt: number) {
    const T = this.t1, F = this.t2;
    const fan = this.fan;
    const inFan = new Map<Card, number>();
    let fanCount = 0;
    if (fan) {
      fan.since += dt;
      const free = this.cards.filter((c) => c.place === "home");
      const list = free.slice(this.fanPage * FAN_SIZE, (this.fanPage + 1) * FAN_SIZE);
      if (!list.length && this.fanPage) this.fanPage = 0;
      list.forEach((c, i) => inFan.set(c, i));
      fanCount = list.length;
    }
    if (this.inspected) this.updateInspect(dt);

    this.cards.forEach((c, i) => {
      const u = c.mesh.material.uniforms;
      c.since += dt;
      const fi = inFan.get(c);
      if ((fi !== undefined) !== c.fanned) { c.fanned = fi !== undefined; c.since = 0; if (c.fanned) this.highRes(c); }
      const holder = c.place === "held" ? this.hands.find((h) => h.held === c) : undefined;
      if (c.place === "held" && !holder) c.place = "home";
      const hovered = c === this.hoverCard || this.hands.some((h) => h.hoverCard === c);
      c.hover += ((hovered && !holder ? 1 : 0) - c.hover) * damp(16, dt);

      let rate = 10, rigid = false, zoom = 1;
      if (c === this.inspected) {
        // eased in camera space by updateInspect
        this.inspectPose(T); rate = 13;
      } else if (holder) {
        c.flip += (c.flipT - c.flip) * damp(13, dt);
        T.q.copy(holder.q).multiply(c.grip.q);
        T.p.copy(c.grip.p).applyQuaternion(holder.q).add(holder.p);
        if (c.flip > 0.001) T.q.multiply(this.q1.setFromAxisAngle(Y, Math.PI * c.flip));
        zoom = c.zoomT;
        // follow loosely while the card is arriving, then lock to the hand (no lag at all)
        rate = 16 + c.since * 160; rigid = c.since > 0.32;
      } else if (fan && fi !== undefined) {
        fanOffset(fi, fanCount, F);
        F.p.y += c.hover * 0.016; F.p.z += c.hover * 0.01;
        T.q.copy(fan.hand.q).multiply(fan.grip.q);
        T.p.copy(F.p).applyQuaternion(fan.grip.q).add(fan.grip.p).applyQuaternion(fan.hand.q).add(fan.hand.p);
        T.q.multiply(F.q);
        rate = 12 + c.since * 60; rigid = c.since > 0.6 && c.hover < 0.01;
      } else if (c.place === "home") {
        T.p.copy(c.home.p); T.q.copy(c.home.q);
        T.p.y += c.hover * 0.022;
        if (c.since < 0) { T.p.copy(c.mesh.position); T.q.copy(c.mesh.quaternion); } // waiting to be dealt
        rate = 8;
      } else {
        T.p.copy(c.rest.p); T.q.copy(c.rest.q);
        T.p.y += c.hover * (c.place === "desk" ? 0.006 : 0);
        rate = 14;
      }
      const k = rigid || (this.calm && !holder) ? 1 : damp(rate, dt);
      c.mesh.position.lerp(T.p, k);
      c.mesh.quaternion.slerp(T.q, k);
      const s = c.mesh.scale.x + (zoom - c.mesh.scale.x) * damp(10, dt);
      c.mesh.scale.setScalar(s);
      u.uHover.value = c.hover;
      u.uTime.value = this.time;
      const dim = this.inspected && c !== this.inspected ? 1 : 0;
      u.uDim.value += (dim - u.uDim.value) * damp(8, dt);
      this.shadows.set(i, c.mesh.position, c.mesh.quaternion, c !== this.inspected && !c.fanned && onDesk(c.mesh.position));
    });
    this.shadows.commit(this.cards.length);

    if (this.mode) for (const b of this.buttons) {
      const hov = this.hands.some((h) => h.hoverButton === b || h.poked === b);
      b.hover += ((hov ? 1 : 0) - b.hover) * damp(16, dt);
      b.press *= 1 - damp(9, dt);
      b.mesh.quaternion.copy(b.pose.q);
      b.mesh.position.set(0, 0, b.hover * 0.004 - b.press * 0.006).applyQuaternion(b.pose.q).add(b.pose.p);
      b.mesh.scale.setScalar(1 + b.hover * 0.08);
    }
  }

  protected updateInspect(dt: number) {
    const v = this.view, k = this.calm ? 1 : damp(12, dt);
    v.yaw += (v.yawT - v.yaw) * k; v.pitch += (v.pitchT - v.pitch) * k; v.zoom += (v.zoomT - v.zoom) * k;
    if (v.zoomT <= 1.01) { v.panX *= 1 - k; v.panY *= 1 - k; }
  }

  /** The examined card floats in front of the camera; zooming in lets the pointer choose what to read. */
  protected inspectPose(out: Pose) {
    const v = this.view, tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const fit = Math.max(CARD_H / (2 * tan * 0.66), CARD_W / (2 * tan * this.camera.aspect * 0.72));
    const lean = this.drag || this.calm ? 0 : 1;
    this.q1.setFromEuler(new THREE.Euler(v.pitch - this.ndc.y * 0.1 * lean, v.yaw + this.ndc.x * 0.14 * lean, 0, "XYZ"));
    out.q.copy(this.camera.quaternion).multiply(this.q1);
    const z = v.zoom - 1;
    out.p.set(-this.ndc.x * z * CARD_W * 0.2 + v.panX, -this.ndc.y * z * CARD_H * 0.24 + v.panY + fit * tan * 0.05, -fit / v.zoom)
      .applyQuaternion(this.camera.quaternion).add(this.camera.position).sub(this.stage.position);
  }

  dispose() {
    this.disposed = true;
    this.exit();
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    this.textures.dispose();
    this.sleeve?.texture.dispose();
    this.back.dispose(); this.blank.dispose(); this.geometry.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
        (mat as THREE.MeshBasicMaterial).map?.dispose?.();
        mat.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
