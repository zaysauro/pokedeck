import * as THREE from "three";
import { rarityTier } from "@/lib/tcg/constants";
import { BENCH, SLOTS, type Action, type Fx, type Mark, type Seat, type SlotId, type TableView, type Target } from "@/lib/mesa/game";
import { RULES } from "@/lib/mesa/rules";
import type { SleeveChoice, SleeveId } from "@/lib/vr/sleeves";
import { CARD_H, CARD_T, CARD_W, createCardMaterial } from "./card";
import { ashes, Cloud, DISSOLVE, Shout, sparks, TYPE_COLOR } from "./battle-fx";
import { CardTableEngine, damp, type Card, type Hand, type SleeveSkin, type XrMode } from "./engine";
import { fanOffset, pose, type Pose } from "./layout";
import { BUTTON_H, BUTTON_W, createPlate, type ButtonId, type DeskButton } from "./room";

/** What a piece on the table stands for. */
export type Ref =
  | { kind: "hand"; c: number } | { kind: "slot"; seat: Seat; slot: SlotId; c: number } | { kind: "discard"; seat: Seat; c: number }
  | { kind: "stadium"; c: number } | { kind: "wall"; c: number } | { kind: "deck"; seat: Seat } | { kind: "prize"; seat: Seat; i: number } | { kind: "back"; seat: Seat };

export interface MatchEvents {
  onSelect(ref: Ref | null): void;
  onAct(a: Action): void;
  onSession(mode: XrMode | null): void;
}

interface Piece extends Card { ref: Ref; seat: Seat; cardId: string | null; thick: number; order: number;
  /** stays where it is until then, so moves wait for the blow that caused them */
  wait: number;
  /** a card back from being destroyed fades in at this moment */
  appear: number | null;
  /** short movement on top of the usual place */
  act: { kind: "lunge" | "shake"; at: number; dir: THREE.Vector3 } | null;
}
/** Life of one Pokémon in play, drawn at the foot of its card. */
interface Bar {
  mesh: THREE.Mesh; redraw: ReturnType<typeof createPlate>["redraw"]; text: string;
  top: number; damage: number; shown: number; max: number; marks: Mark[]; wait: number;
}
interface Want { key: string; ref: Ref; seat: Seat; at: Pose; thick: number; order: number; from: Pose }
type Zone = Target | "table";

/** The mat's middle line. The other player is this mat turned half a circle around it. */
const MID = -0.6;
const HALF_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const DOWN = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, Math.PI, 0));
const Y = new THREE.Vector3(0, 1, 0);

const SPOT: Record<SlotId | "deck" | "discard" | "stadium", [number, number]> = {
  active: [0, -0.525], bench0: [-0.176, -0.415], bench1: [-0.088, -0.415], bench2: [0, -0.415], bench3: [0.088, -0.415], bench4: [0.176, -0.415],
  deck: [0.3, -0.522], discard: [0.3, -0.418], stadium: [-0.15, MID],
};
const prizeSpot = (i: number): [number, number] => [-0.37 + (i % 2) * 0.069, -0.54 + Math.floor(i / 2) * 0.058];
const MAT_W = 0.86, MAT_D = 0.24;

function mirror(p: Pose): Pose {
  p.p.set(-p.p.x, p.p.y, 2 * MID - p.p.z);
  p.q.premultiply(HALF_TURN);
  return p;
}

/** Playmat for one side: original line art with the name of each place. */
function createMat(anisotropy: number, warm: boolean) {
  const w = MAT_W, h = MAT_D, z0 = MID; // canvas top edge = middle line
  const { mesh } = createPlate(w, h, (c, W, H) => {
    const k = W / w, X = (x: number) => (x + w / 2) * k, Z = (z: number) => (z - z0) * k;
    const line = warm ? "#e8b872" : "#8fb7c4";
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, warm ? "#4a2413" : "#12343f"); g.addColorStop(1, warm ? "#22130d" : "#0c1b21");
    c.fillStyle = g; c.beginPath(); c.roundRect(0, 0, W, H, 60); c.fill();
    c.save(); c.clip(); c.strokeStyle = line; c.globalAlpha = 0.09; c.lineWidth = 5;
    for (let r = 200; r < 3200; r += 150) { c.beginPath(); c.arc(W / 2, 0, r, 0, Math.PI); c.stroke(); }
    c.restore();
    const box = (x: number, z: number, label: string, strong = false, bw = CARD_W, bh = CARD_H) => {
      const a = (bw + 0.008) * k, b = (bh + 0.008) * k;
      c.strokeStyle = line; c.globalAlpha = strong ? 0.95 : 0.5; c.lineWidth = strong ? 9 : 5;
      c.beginPath(); c.roundRect(X(x) - a / 2, Z(z) - b / 2, a, b, 26); c.stroke();
      c.globalAlpha = strong ? 0.95 : 0.7; c.fillStyle = line; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = `600 ${strong ? 64 : 50}px system-ui, sans-serif`; c.fillText(label, X(x), Z(z), a - 24);
    };
    box(...SPOT.active, "ATIVO", true);
    BENCH.forEach((b, i) => box(...SPOT[b], `BANCO ${i + 1}`));
    box(...SPOT.deck, "BARALHO"); box(...SPOT.discard, "DESCARTE");
    box(-0.3355, -0.482, "PRÊMIOS", false, 0.136, 0.206);
    // each side draws half of the shared place
    c.globalAlpha = 0.5; c.lineWidth = 5; c.strokeStyle = line;
    const sx = warm ? SPOT.stadium[0] : -SPOT.stadium[0], a = (CARD_H + 0.008) * k, b = (CARD_W + 0.008) * k;
    c.beginPath(); c.roundRect(X(sx) - a / 2, -b / 2, a, b, 26); c.stroke();
    if (warm) { c.globalAlpha = 0.7; c.fillStyle = line; c.font = "600 44px system-ui, sans-serif"; c.fillText("ESTÁDIO", X(sx), 60, a - 20); }
  }, anisotropy);
  mesh.rotation.x = -Math.PI / 2;
  const g = new THREE.Group();
  mesh.position.set(0, 0, z0 + h / 2);
  g.add(mesh);
  if (!warm) { g.rotation.y = Math.PI; g.position.set(0, 0, 2 * MID); }
  return g;
}

/** The other player: a simple mask and two gloves, moved by what their headset reports. */
class Avatar {
  group = new THREE.Group();
  private head = new THREE.Group();
  private hands: THREE.Mesh[];
  private want = { head: pose(), hands: [pose(), pose()], shown: [false, false] };
  private rest = pose();
  constructor() {
    const skin = new THREE.MeshStandardMaterial({ color: 0x2f6f80, roughness: 0.55 });
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.095, 32, 24), skin);
    face.scale.set(0.86, 1.1, 0.92);
    const visor = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.075, 8, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.2 }));
    visor.position.set(0, 0.012, -0.076);
    const glow = new THREE.MeshBasicMaterial({ color: 0xffb46b });
    for (const x of [-0.026, 0.026]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 12, 10), glow); eye.position.set(x, 0.014, -0.0985); this.head.add(eye); }
    this.head.add(face, visor);
    this.hands = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 14), skin); m.scale.set(0.9, 0.62, 1.25); m.visible = false; return m; });
    this.group.add(this.head, ...this.hands);
    this.group.visible = false;
    this.rest.p.set(0, 0.3, -0.06);
    this.rest.q.setFromEuler(new THREE.Euler(-0.42, 0, 0));
    this.set(null);
    this.head.position.copy(this.want.head.p); this.head.quaternion.copy(this.want.head.q);
  }
  set(data: number[] | null) {
    const w = this.want, d = data && data.length === 16 && data[0] === 1 ? data : null;
    if (d) { w.head.p.set(d[1], d[2], d[3]); w.head.q.set(d[4], d[5], d[6], d[7]).normalize(); } else { w.head.p.copy(this.rest.p); w.head.q.copy(this.rest.q); }
    mirror(w.head);
    [0, 1].forEach((i) => {
      const at = 8 + i * 4;
      w.shown[i] = Boolean(d && d[at] === 1);
      if (d && w.shown[i]) { w.hands[i].p.set(d[at + 1], d[at + 2], d[at + 3]); w.hands[i].q.identity(); mirror(w.hands[i]); }
    });
  }
  tick(dt: number, time: number) {
    const k = damp(5, dt); // reports arrive a few times per second; ease between them
    this.head.position.lerp(this.want.head.p, k); this.head.quaternion.slerp(this.want.head.q, k);
    this.head.position.y += Math.sin(time * 1.3) * 0.00012;
    this.hands.forEach((h, i) => { h.position.lerp(this.want.hands[i].p, h.visible ? k : 1); h.visible = this.want.shown[i]; });
  }
}

const MAIN: [ButtonId, string][] = [["draw", "Comprar"], ["go", "Pronto"], ["coin", "Moeda"], ["search", "Procurar"], ["shuffle", "Embaralhar"], ["fan", "Leque"], ["rules", "Regras"]];
const MORE: [ButtonId, string][] = [["less", "Dano −10"], ["more", "Dano +10"], ["mark", "Condição"], ["down", "Mesa ↓"], ["up", "Mesa ↑"], ["center", "Centralizar"], ["exit", "Sair"]];
const MARK_CYCLE = ["Envenenado", "Queimado", "Adormecido", "Confuso", "Paralisado"] as const;

/** A two-player match on the same engine as the card viewer: browser, VR and AR. */
export class MatchEngine extends CardTableEngine {
  private view3: TableView | null = null;
  private pieces = new Map<string, Piece>();
  private skins: [SleeveSkin | null, SleeveSkin | null] = [null, null];
  private skinKey = ["", ""];
  private fronts = new Map<string, THREE.Texture>();
  private asked = new Set<string>();
  private mats: THREE.Group;
  private avatar = new Avatar();
  private bars = new Map<number, Bar>();
  // what is happening right now
  private fxSeen = 0;
  private script: { at: number; run: () => void }[] = [];
  private hold = 0;
  private ghosts: { piece: Piece; at: number; bar: Bar | null; tint: number; lit: boolean }[] = [];
  private clouds: Cloud[] = [];
  private shouts: Shout[] = [];
  private reborn = new Set<number>();
  private glow: THREE.Mesh;
  private dragged: Piece | null = null;
  private dragAt = pose();
  private overHand = false;
  private selected: Ref | null = null;
  private labels = new Map<ButtonId, { text: string; redraw: (t: string) => void }>();
  private book: { group: THREE.Group; redraw: ReturnType<typeof createPlate>["redraw"]; page: number; open: boolean };
  private board: { mesh: THREE.Mesh; redraw: ReturnType<typeof createPlate>["redraw"]; text: string };
  private browsing: Seat | null = null;
  private away = false;
  private aim = new THREE.Vector3();

  constructor(host: HTMLElement, private match: MatchEvents) {
    super(host, { onInspect() {}, onSession: (m) => { this.relayout(); match.onSession(m); }, onNextDeck() {}, onNextSleeve() {} });
    this.renderer.domElement.style.touchAction = "none";
    this.stage.remove(this.desk);
    this.desk = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.03, 0.98), new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 0.65 }));
    top.position.set(0, -0.017, MID);
    this.desk.add(top);
    this.mats = new THREE.Group();
    this.mats.add(createMat(this.anisotropy, true), createMat(this.anisotropy, false));
    this.mats.position.y = 0.0004;
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W + 0.016, CARD_H + 0.016).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, opacity: 0.55, depthWrite: false }));
    this.glow.visible = false;
    this.stage.add(this.desk, this.mats, this.avatar.group, this.glow);
    this.shadows.mesh.renderOrder = 1; this.glow.renderOrder = 1;

    const book = createPlate(0.36, 0.25, () => undefined, this.anisotropy);
    this.book = { group: new THREE.Group(), redraw: book.redraw, page: 0, open: false };
    this.book.group.add(book.mesh);
    this.book.group.position.set(-0.56, 0.2, -0.42); this.book.group.rotation.set(-0.25, 0.9, 0, "YXZ");
    this.book.group.visible = false;
    const board = createPlate(0.3, 0.2, () => undefined, this.anisotropy);
    this.board = { ...board, text: "" };
    board.mesh.position.set(0.56, 0.17, -0.44); board.mesh.rotation.set(-0.25, -0.9, 0, "YXZ");
    board.mesh.visible = false;
    this.stage.add(this.book.group, board.mesh);
    this.book.group.updateMatrix();
    // page buttons sit right below the book, in its plane
    for (const [id, x] of [["book-prev", -0.05], ["book-next", 0.05]] as const) {
      const b = this.buttons.find((k) => k.id === id)!;
      b.pose.p.set(x, -0.15, 0.004).applyQuaternion(this.book.group.quaternion).add(this.book.group.position);
      b.pose.q.copy(this.book.group.quaternion);
    }
    this.drawBook();
    this.frame();
  }

  protected makeButtons(): DeskButton[] {
    const make = (id: ButtonId, label: string, x: number, z: number): DeskButton => {
      const strong = id === "go", hit = id.startsWith("attack");
      const paint = (t: string) => (c: CanvasRenderingContext2D, W: number, H: number) => {
        c.fillStyle = strong ? "#ff7a2f" : hit ? "#7a1f14" : "#2b201a"; c.strokeStyle = strong ? "#ffb489" : "rgba(217,181,106,.65)"; c.lineWidth = 4;
        c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 34); c.fill(); c.stroke();
        c.fillStyle = strong ? "#15110e" : "#f3f1ee"; c.font = "600 50px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        const rows = t.split("\n");
        rows.forEach((l, i) => { c.font = `600 ${rows.length > 1 ? 44 : 50}px system-ui, sans-serif`; c.fillText(l, W / 2, H / 2 + 2 + (i - (rows.length - 1) / 2) * 54, W - 36); });
      };
      const { mesh, redraw } = createPlate(BUTTON_W, BUTTON_H, paint(label), this.anisotropy);
      // runs while the base class is still being built, before this class's own fields exist
      pendingLabels.push([id, { text: label, redraw: (t) => redraw(paint(t)) }]);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -THREE.MathUtils.degToRad(55));
      return { id, mesh, pose: { p: new THREE.Vector3(x, 0.012, z), q }, hover: 0, press: 0 };
    };
    const pendingLabels: [ButtonId, { text: string; redraw: (t: string) => void }][] = [];
    const row = (list: [ButtonId, string][], z: number) => list.map(([id, l], i) => make(id, l, (i - (list.length - 1) / 2) * 0.066, z));
    const all = [...row([["attack0", ""], ["attack1", ""], ["attack2", ""]], -0.278), ...row(MAIN, -0.243), ...row(MORE, -0.208), make("book-prev", "‹ Página", 0, 0), make("book-next", "Página ›", 0, 0)];
    queueMicrotask(() => { for (const [id, l] of pendingLabels) this.labels.set(id, l); this.refreshPlates(); });
    return all;
  }

  /* ================================================================== table state */

  setView(v: TableView) {
    const old = this.view3, turned = old && old.you !== v.you;
    // a page that just opened starts from the table as it is, without replaying the past
    const news = old && !turned ? v.fx.filter((f) => f.n > this.fxSeen) : [];
    this.fxSeen = v.fx.at(-1)?.n ?? 0;
    this.view3 = v;
    if (turned) {
      this.script = []; this.hold = 0; this.reborn.clear();
      for (const g of this.ghosts) this.bury(g);
      this.ghosts = [];
      for (const x of this.shouts) { this.stage.remove(x.sprite); x.dispose(); }
      for (const c of this.clouds) { this.stage.remove(c.points); c.dispose(); }
      this.shouts = []; this.clouds = [];
      for (const [k, b] of this.bars) { this.dropBar(b); this.bars.delete(k); }
 for (const p of this.pieces.values()) this.drop3(p); this.pieces.clear(); this.select(null); }
    this.play(news);
    v.sides.forEach((s, i) => { if (s && !(i === v.you && this.ownSleeve)) void this.setSkin(i as Seat, { id: s.sleeve.id as SleeveId, holo: s.sleeve.holo }, null); });
    this.avatar.group.visible = Boolean(v.sides[1 - v.you]);
    if (this.browsing !== null && !v.sides[this.browsing]?.discard.length) this.browsing = null;
    this.relayout();
    if (this.selected && !this.exists(this.selected)) this.select(null);
  }
  /** Puts the news in order: the blow, the number, the bar going down, and only then the card falling apart. */
  private play(news: Fx[]) {
    let t = Math.max(this.time, this.hold);
    const start = t, at = (when: number, run: () => void) => this.script.push({ at: when, run });
    // a card being destroyed also exists in the discard pile already: the one still on the table comes first
    const seen = (c: number) => this.ghosts.find((g) => g.piece.key === `c${c}`)?.piece ?? this.pieces.get(`c${c}`);
    const where = (c: number) => seen(c)?.mesh.position.clone() ?? null;
    const shout = (p: THREE.Vector3 | null, text: string, o: ConstructorParameters<typeof Shout>[2]) => {
      if (!p) return;
      const s = new Shout(p, text, { ...o, calm: this.calm }); this.stage.add(s.sprite); this.shouts.push(s);
    };
    const toward = (seat: Seat) => (seat === this.view3!.you ? -1 : 1);
    for (const f of news) {
      if (f.k === "attack") {
        const p = this.pieces.get(`c${f.c}`);
        at(t, () => { shout(where(f.c), f.name, { color: "#ffffff", size: 0.9, life: 1.1 }); if (p && !this.calm) p.act = { kind: "lunge", at: this.time, dir: new THREE.Vector3(0, 0, toward(f.seat)) }; });
        t += 0.42;
      } else if (f.k === "coin") {
        at(t, () => shout(new THREE.Vector3(0, 0.03, MID), f.heads ? "CARA" : "COROA", { color: f.heads ? "#ffd76a" : "#c9d3da", size: 0.95, life: 1.1 })); t += 0.75;
      } else if (f.k === "miss") { at(t, () => shout(where(f.c), "Falhou", { color: "#c9d3da", size: 0.9 })); t += 0.5; }
      else if (f.k === "hit") {
        const bar = this.barOf(f.c), when = t;
        if (bar) bar.wait = Math.min(bar.wait > this.time ? bar.wait : Infinity, when);
        at(when, () => {
          const p = where(f.c), piece = seen(f.c);
          shout(p, `−${f.by}`, { color: "#ff5a3c", small: f.note, size: 0.9 + Math.min(f.by, 300) / 500 });
          if (p && !this.calm) this.cloud(sparks(p, TYPE_COLOR[f.type ?? ""] ?? 0xff8a4a, Math.min(f.by / 200, 1)));
          if (piece && !this.calm) piece.act = { kind: "shake", at: this.time, dir: new THREE.Vector3(Math.min(0.004 + f.by / 30000, 0.012), 0, 0) };
          for (const h of this.hands) if (h.active) this.pulse(h, 0.5, 60);
        });
        t += 0.3;
      } else if (f.k === "heal") { const bar = this.barOf(f.c), when = t; if (bar) bar.wait = when; at(when, () => shout(where(f.c), `+${f.by}`, { color: "#7be08a" })); t += 0.3; }
      else if (f.k === "mark") { at(t, () => shout(where(f.c), f.mark, { color: "#d9a6ff", size: 0.8 })); t += 0.3; }
      else if (f.k === "ko") {
        const when = t + 0.55, bar = this.barOf(f.c);
        for (const c of f.cards) {
          const piece = this.pieces.get(`c${c}`);
          if (!piece) continue;
          this.pieces.delete(piece.key); this.reborn.add(c);
          if (this.hoverCard === piece) this.hoverCard = null;
          for (const h of this.hands) { if (h.held === piece) h.held = null; if (h.hoverCard === piece) h.hoverCard = null; }
          if (this.dragged === piece) this.dragged = null;
          const top = c === f.c;
          if (top && bar) { bar.damage = bar.max; for (const [k, b] of this.bars) if (b === bar) this.bars.delete(k); }
          this.ghosts.push({ piece, at: when + (top ? 0 : 0.12), bar: top ? bar : null, tint: 0xff8a3c, lit: false });
        }
        t = when + (this.calm ? 0.5 : DISSOLVE * 0.8);
      } else if (f.k === "prize") {
        const mine = f.seat === this.view3!.you, [x, z] = prizeSpot(2);
        at(t, () => shout(new THREE.Vector3(mine ? x + 0.03 : -x - 0.03, 0.02, mine ? z : 2 * MID - z), `+${f.count} prêmio${f.count > 1 ? "s" : ""}`, { color: "#ffd76a", size: 0.95 })); t += 0.25;
      }
    }
    if (t > start) this.hold = t;
  }
  /** The scene is still telling what happened. */
  get busy() { return this.time < this.hold || this.script.length > 0 || this.ghosts.length > 0 || this.shouts.length > 0; }
  private barOf(c: number) { for (const b of this.bars.values()) if (b.top === c) return b; return this.ghosts.find((g) => g.bar?.top === c)?.bar ?? null; }
  private cloud(c: Cloud) { this.stage.add(c.points); this.clouds.push(c); }
  private dropBar(b: Bar) { this.stage.remove(b.mesh); b.mesh.geometry.dispose(); const m = b.mesh.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); }
  private bury(g: { piece: Piece; bar: Bar | null }) { this.stage.remove(g.piece.mesh); g.piece.mesh.material.dispose(); if (g.bar) this.dropBar(g.bar); }

  /** Own sleeve, which may be a personal picture that never leaves this device. */
  private ownSleeve = false;
  setOwnSleeve(choice: SleeveChoice, custom: string | null) {
    this.ownSleeve = true;
    if (this.view3) void this.setSkin(this.view3.you, choice, custom);
  }
  setPresence(p: number[] | null, away: boolean) { this.avatar.set(p); this.away = away; this.refreshPlates(); }
  /** Head and hands in table space, for the other player's view. Null outside the headset. */
  presence(): number[] | null {
    if (!this.mode) return null;
    const r = (n: number) => Math.round(THREE.MathUtils.clamp(n, -9, 9) * 1000) / 1000;
    const p = this.v1.copy(this.head.p).applyMatrix4(this.inv), q = this.q1.copy(this.stage.quaternion).invert().multiply(this.head.q);
    return [1, r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w), ...this.hands.flatMap((h) => (h.active ? [1, r(h.p.x), r(h.p.y), r(h.p.z)] : [0, 0, 0, 0]))];
  }

  private async setSkin(seat: Seat, choice: SleeveChoice, custom: string | null) {
    const key = `${choice.id}:${choice.holo}:${custom?.length ?? 0}`;
    if (this.skinKey[seat] === key) return;
    this.skinKey[seat] = key;
    const next = await this.makeSleeve(choice, custom).catch(() => null);
    if (this.disposed || this.skinKey[seat] !== key) { next?.texture.dispose(); return; }
    const old = this.skins[seat];
    this.skins[seat] = next;
    for (const p of this.pieces.values()) if (p.seat === seat) this.applySleeve(p.mesh.material, next);
    old?.texture.dispose();
  }

  private exists(r: Ref) {
    const v = this.view3;
    if (!v) return false;
    if (r.kind === "slot") return v.sides[r.seat]!.slots[r.slot].cards.length > 0;
    if (r.kind === "deck" || r.kind === "back") return true;
    if (r.kind === "prize") return v.sides[r.seat]!.prizes[r.i];
    return [...this.pieces.values()].some((p) => p.ref.kind === r.kind && "c" in p.ref && p.ref.c === r.c);
  }

  private flat(seat: Seat, x: number, z: number, y: number, up: boolean, turn = 0): Pose {
    const o = pose();
    o.p.set(x, y + 0.0018, z); o.q.copy(up ? FLAT : DOWN); // clear of the shadow layer
    if (turn) o.q.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, turn));
    return seat === this.view3!.you ? o : mirror(o);
  }
  private rack(seat: Seat, i: number, n: number, up: boolean): Pose {
    const step = Math.min(0.056, 0.52 / Math.max(n, 1)), o = pose();
    o.q.setFromEuler(new THREE.Euler(-0.5, up ? 0 : Math.PI, 0, "XYZ"));
    o.p.set((i - (n - 1) / 2) * step, 0.052, -0.318).add(this.v1.set(0, 0, i * 0.0011).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.5));
    return seat === this.view3!.you ? o : mirror(o);
  }

  private relayout() {
    const v = this.view3;
    if (!v) return;
    const you = v.you, wants: Want[] = [];
    v.sides.forEach((s, k) => {
      if (!s) return;
      const seat = k as Seat, mine = seat === you;
      const deckAt = (y = 0.02) => this.flat(seat, ...SPOT.deck, y, false);
      if (s.deck) { const t = Math.max(1, s.deck * 0.45); wants.push({ key: `deck${seat}`, ref: { kind: "deck", seat }, seat, at: this.flat(seat, ...SPOT.deck, (t * CARD_T) / 2 + 0.0006, false), thick: t, order: 0, from: deckAt() }); }
      s.prizes.forEach((on, i) => { if (on) wants.push({ key: `prize${seat}-${i}`, ref: { kind: "prize", seat, i }, seat, at: this.flat(seat, ...prizeSpot(i), 0.0012 + i * 0.0008, false), thick: 1, order: i, from: deckAt() }); });
      if (s.hand) s.hand.forEach((c, i) => wants.push({ key: `c${c}`, ref: mine ? { kind: "hand", c } : { kind: "back", seat }, seat, at: mine ? this.rack(seat, i, s.hand!.length, true) : this.rack(seat, i, s.hand!.length, false), thick: 1, order: i, from: deckAt(0.04) }));
      else for (let i = 0; i < s.handCount; i++) wants.push({ key: `back${seat}-${i}`, ref: { kind: "back", seat }, seat, at: this.rack(seat, i, s.handCount, true), thick: 1, order: i, from: deckAt(0.04) });
      const fromHand = () => this.rack(seat, 0, 1, true);
      // the last cards are enough to show; the height stands for the rest
      s.discard.slice(-2).forEach((c, i, a) => wants.push({ key: `c${c}`, ref: { kind: "discard", seat, c }, seat, at: this.flat(seat, ...SPOT.discard, 0.0012 + (s.discard.length - a.length + i) * 0.0007, true), thick: 1, order: i, from: fromHand() }));
      for (const slot of SLOTS) {
        const x = s.slots[slot];
        if (x.hidden) { wants.push({ key: `face${seat}-${slot}`, ref: { kind: "back", seat }, seat, at: this.flat(seat, ...SPOT[slot], 0.0016, false), thick: 1, order: 0, from: fromHand() }); continue; }
        const mons = x.cards.filter((c) => v.cards[c].cat === "P"), rest = x.cards.filter((c) => v.cards[c].cat !== "P");
        const step = Math.min(slot === "active" ? 0.013 : 0.0085, (slot === "active" ? 0.1 : 0.0255) / Math.max(rest.length, 1));
        // attached cards stick out to the right, below the Pokémon
        rest.forEach((c, i) => wants.push({ key: `c${c}`, ref: { kind: "slot", seat, slot, c }, seat, at: this.flat(seat, SPOT[slot][0] + (i + 1) * step * (mons.length ? 1 : 0), SPOT[slot][1], 0.0012 + (rest.length - i) * 0.0008, true), thick: 1, order: i, from: fromHand() }));
        mons.forEach((c, i) => wants.push({ key: `c${c}`, ref: { kind: "slot", seat, slot, c }, seat, at: this.flat(seat, ...SPOT[slot], 0.0022 + (rest.length + i) * 0.0008, true), thick: 1, order: 20 + i, from: fromHand() }));
      }
    });
    if (v.stadium !== null) {
      const seat = v.cards[v.stadium].owner, at = pose();
      at.p.set(SPOT.stadium[0], 0.0034, MID); at.q.copy(FLAT).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2));
      wants.push({ key: `c${v.stadium}`, ref: { kind: "stadium", c: v.stadium }, seat, at, thick: 1, order: 0, from: this.rack(seat, 0, 1, true) });
    }
    if (this.mode) this.wall(v, wants);

    const keep = new Set(wants.map((w) => w.key));
    for (const [k, p] of this.pieces) if (!keep.has(k)) { this.drop3(p); this.pieces.delete(k); }
    for (const w of wants) {
      let p = this.pieces.get(w.key);
      if (!p) { p = this.spawn(w); this.pieces.set(w.key, p); }
      if (this.time < this.hold && (p.home.p.distanceToSquared(w.at.p) > 1e-6 || p.since === 0 && p.wait === 0)) p.wait = this.hold;
      p.ref = w.ref; p.home = w.at; p.thick = w.thick; p.order = w.order;
      if (p.place !== "held") { p.place = "home"; }
    }
    this.cards = [...this.pieces.values()];
    // printed text matters for the cards being read
    for (const c of [...(v.sides[you]!.hand ?? []), ...v.sides.flatMap((s) => (s ? s.slots.active.cards : []))]) this.sharpen(v.cards[c]?.id, v.cards[c]?.image ?? null);
    this.refreshPlates();
  }

  /** Headset only: a wall of cards above the table to search the deck or look through a discard pile. */
  private wall(v: TableView, wants: Want[]) {
    const list = v.sides[v.you]!.deckCards ?? (this.browsing !== null ? [...v.sides[this.browsing]!.discard].reverse() : null);
    if (!list) return;
    const cols = Math.min(13, Math.max(5, Math.ceil(Math.sqrt(list.length * 2.6))));
    list.slice(0, 65).forEach((c, i) => {
      const col = i % cols, row = Math.floor(i / cols), a = (col - (Math.min(cols, list.length) - 1) / 2) * 0.098;
      const at = pose();
      at.p.set(Math.sin(a) * 0.7, 0.56 - row * 0.094, -Math.cos(a) * 0.7); at.q.setFromAxisAngle(Y, -a);
      const old = wants.findIndex((w) => w.key === `c${c}`);
      if (old >= 0) wants.splice(old, 1);
      const seat = v.cards[c].owner;
      wants.push({ key: `c${c}`, ref: { kind: "wall", c }, seat, at, thick: 1, order: i, from: this.flat(seat, ...(v.sides[v.you]!.deckCards ? SPOT.deck : SPOT.discard), 0.03, false) });
    });
  }

  private spawn(w: Want): Piece {
    const c = "c" in w.ref ? w.ref.c : w.key.startsWith("c") ? Number(w.key.slice(1)) : null;
    const d = c !== null ? this.view3!.cards[c] : null;
    const mat = createCardMaterial(this.back, this.blank, rarityTier(d?.rarity ?? null));
    this.applySleeve(mat, this.skins[w.seat]);
    const mesh = new THREE.Mesh(this.geometry, mat);
    mesh.position.copy(w.from.p); mesh.quaternion.copy(w.from.q);
    if (this.calm) { mesh.position.copy(w.at.p); mesh.quaternion.copy(w.at.q); }
    this.stage.add(mesh);
    const p: Piece = {
      data: { id: d?.id ?? "", name: d?.name ?? "", image: d?.image ?? null, rarity: d?.rarity ?? null, quantity: 1 }, key: w.key, mesh, home: w.at, rest: pose(), place: "home", grip: pose(),
      since: 0, flipT: 0, flip: 0, zoomT: 1, hover: 0, fanned: false, ref: w.ref, seat: w.seat, cardId: d?.id ?? null, thick: w.thick, order: w.order,
      wait: 0, appear: null, act: null,
    };
    if (c !== null && this.reborn.delete(c)) { // it is already where it belongs, only not visible yet
      p.appear = this.hold; mat.uniforms.uGone.value = 1;
      mesh.position.copy(w.at.p); mesh.quaternion.copy(w.at.q);
    }
    if (d) {
      const ready = this.fronts.get(d.id);
      if (ready) { mat.uniforms.uFront.value = ready; mat.uniforms.uReady.value = 1; }
      else if (!this.asked.has(d.id)) {
        this.asked.add(d.id);
        void this.textures.loadLow(d.id, d.name, d.image, (t) => { if (!this.fronts.has(d.id)) this.paint(d.id, t); });
      }
    }
    return p;
  }
  private paint(id: string, t: THREE.Texture) {
    this.fronts.set(id, t);
    for (const p of this.pieces.values()) if (p.cardId === id) { p.mesh.material.uniforms.uFront.value = t; p.mesh.material.uniforms.uReady.value = 1; }
  }
  private sharpen(id: string | undefined, image: string | null) {
    if (id && this.fronts.has(id)) void this.textures.loadHigh(id, image, (t) => this.paint(id, t), (old, low) => this.paint(old, low));
    else if (id) setTimeout(() => { if (!this.disposed && this.fronts.has(id)) this.sharpen(id, image); }, 1500);
  }
  private drop3(p: Piece) {
    this.stage.remove(p.mesh); p.mesh.material.dispose();
    if (this.dragged === p) this.dragged = null;
    if (this.hoverCard === p) this.hoverCard = null;
    for (const h of this.hands) { if (h.held === p) h.held = null; if (h.hoverCard === p) h.hoverCard = null; }
  }

  select(r: Ref | null) { this.selected = r; this.match.onSelect(r); this.refreshPlates(); }

  /* ================================================================== moving cards */

  private canTake(p: Piece) {
    const r = p.ref, you = this.view3?.you;
    if (r.kind === "slot") return r.seat === you;
    if (r.kind === "discard") return r.seat === you;
    if (r.kind === "wall") return p.seat === you;
    return r.kind === "hand" || (r.kind === "stadium" && p.seat === you);
  }

  /** The place under a point of the table, or null when it is off the mat. */
  private zoneAt(p: THREE.Vector3): Zone | null {
    if (Math.abs(p.x) > MAT_W / 2 + 0.03 || p.z > -0.345 || p.z < MID - MAT_D) return null;
    const near = (k: SlotId | "deck" | "discard" | "stadium", w = 0.045, d = 0.055) => Math.abs(p.x - SPOT[k][0]) < w && Math.abs(p.z - SPOT[k][1]) < d;
    for (const k of [...SLOTS, "deck", "discard"] as const) if (near(k)) return k;
    return near("stadium", 0.055, 0.045) ? "stadium" : "table";
  }

  /** Own Active dropped on the other side of the mat attacks, when there is no doubt about which attack. */
  private strike(p: Piece, at: THREE.Vector3) {
    const v = this.view3!, r = p.ref;
    if (r.kind !== "slot" || r.slot !== "active" || v.cards[r.c]?.cat !== "P" || at.z > MID - 0.005 || at.z < MID - MAT_D - 0.02 || Math.abs(at.x) > MAT_W / 2) return false;
    const can = v.attacks.filter((a) => !a.why);
    if (can.length === 1 && !can[0].asks) this.match.onAct({ t: "attack", i: can[0].i, at: this.foeSlot(at) });
    else this.select(r);
    return true;
  }
  private foeSlot(at: THREE.Vector3): SlotId {
    const foe = this.view3!.sides[1 - this.view3!.you]!;
    let best: SlotId = "active", d = Infinity;
    for (const k of SLOTS) if (foe.slots[k].cards.length) { const n = Math.hypot(at.x + SPOT[k][0], at.z - (2 * MID - SPOT[k][1])); if (n < d) { d = n; best = k; } }
    return best;
  }

  private dropOn(p: Piece, zone: Zone | "hand" | null) {
    const v = this.view3!, r = p.ref;
    if (!zone || !("c" in r)) return;
    const d = v.cards[r.c];
    if (!d) return;
    const send = (a: Action) => { this.match.onAct(a); this.select(null); };
    if (r.kind === "slot" && d.cat === "P") { // the whole Pokémon moves, with everything attached
      if (zone !== "table" && zone !== "stadium" && zone !== r.slot) send({ t: "stack", from: r.slot, to: zone });
      return;
    }
    if (zone === "hand") { if (r.kind !== "hand") send({ t: "move", c: r.c, to: "hand" }); return; }
    if (d.kind === "Estádio" && r.kind === "hand" && zone !== "deck" && zone !== "discard") return send({ t: "move", c: r.c, to: "stadium" });
    const used = d.cat === "T" && (d.kind === "Item" || d.kind === "Apoiador") && r.kind === "hand";
    if (used && zone !== "deck" && zone !== "discard") return send({ t: "move", c: r.c, to: "discard", use: true });
    if (zone === "table" || zone === "stadium") return;
    send({ t: "move", c: r.c, to: zone });
  }

  /* browser */
  protected dragStart() {
    const c = this.pickFromCamera() as Piece | null;
    if (!c || !this.canTake(c)) return false;
    this.dragged = c;
    this.dragAt.p.copy(c.mesh.position); this.dragAt.q.copy(c.mesh.quaternion);
    return true;
  }
  private dragTo(out: Pose) {
    const { o, d } = this.cameraRay();
    this.overHand = this.ndc.y < -0.62;
    const t = d.y < -0.05 ? (0.045 - o.y) / d.y : 0.8;
    out.p.copy(o).addScaledVector(d, Math.min(t, 1.8));
    out.q.copy(FLAT);
    return out;
  }
  protected dragEnd(moved: boolean) {
    const p = this.dragged;
    this.dragged = null;
    if (!p || !moved) return;
    this.dragTo(this.dragAt);
    if (!this.overHand && this.strike(p, this.dragAt.p)) return;
    this.dropOn(p, this.overHand ? "hand" : this.zoneAt(this.dragAt.p) ?? "table");
  }
  protected tapped() {
    const c = this.pickFromCamera() as Piece | null;
    this.select(c && c.ref.kind !== "back" ? c.ref : null);
  }

  /* headset */
  protected press(h: Hand) {
    const c = h.hoverCard as Piece | null;
    if (h.held || h.hoverButton || !c) return super.press(h);
    const r = c.ref, v = this.view3!;
    if (r.kind === "deck") { if (r.seat === v.you) this.match.onAct({ t: "draw" }); this.pulse(h, 0.4, 24); return; }
    if (r.kind === "prize") { if (r.seat === v.you) this.match.onAct({ t: "prize", i: r.i }); this.pulse(h, 0.4, 24); return; }
    if (r.kind === "discard" && (!h.near || r.seat !== v.you)) { this.browsing = this.browsing === r.seat ? null : r.seat; this.relayout(); this.pulse(h, 0.3, 18); return; }
    if (r.kind === "back") return;
    this.select(r);
    // a Pokémon is taken with everything attached; other people's cards can only be looked at
    super.press(h);
  }
  protected release(h: Hand) {
    const p = h.held as Piece | null;
    if (!p) return;
    h.held = null; p.place = "home"; p.since = 0; p.flip = p.flipT = 0; p.zoomT = 1;
    this.pulse(h, 0.2, 14);
    if (!this.canTake(p)) return;
    const at = p.mesh.position, zone = at.y < 0.17 ? this.zoneAt(at) : null;
    if (at.y < 0.2 && this.strike(p, at)) return;
    if (zone) this.dropOn(p, zone);
    else if (p.ref.kind === "wall" || at.z > -0.345) this.dropOn(p, "hand");
  }
  protected pushButton(b: DeskButton, h: Hand) {
    const v = this.view3, act = (a: Action) => this.match.onAct(a);
    const slot = this.selected?.kind === "slot" ? this.selected : null;
    const hit = (n: number) => () => {
      const a = v?.attacks[n];
      if (a) act({ t: "attack", i: a.i, ...(slot && v && slot.seat !== v.you ? { at: slot.slot } : {}) });
    };
    const todo: Partial<Record<ButtonId, () => void>> = {
      attack0: hit(0), attack1: hit(1), attack2: hit(2),
      draw: () => act({ t: "draw" }), coin: () => act({ t: "coin" }), shuffle: () => act({ t: "shuffle" }),
      go: () => act({ t: v?.phase === "over" ? "again" : v?.phase === "setup" ? "ready" : "pass" }),
      search: () => { if (this.browsing !== null) { this.browsing = null; this.relayout(); } else act(v?.phase === "setup" ? { t: "mulligan" } : { t: "search", on: !v?.sides[v.you]!.searching }); },
      less: () => { if (slot) act({ t: "damage", seat: slot.seat, slot: slot.slot, by: -10 }); },
      more: () => { if (slot) act({ t: "damage", seat: slot.seat, slot: slot.slot, by: 10 }); },
      mark: () => {
        if (!slot || !v) return;
        const on = v.sides[slot.seat]!.slots[slot.slot].marks[0];
        const next = on ? MARK_CYCLE[MARK_CYCLE.indexOf(on) + 1] : MARK_CYCLE[0];
        if (on && !(next && ["Confuso", "Paralisado"].includes(next))) act({ t: "mark", seat: slot.seat, slot: slot.slot, mark: on });
        if (next) act({ t: "mark", seat: slot.seat, slot: slot.slot, mark: next });
      },
      rules: () => { this.book.open = !this.book.open; },
      "book-prev": () => this.turnPage(-1), "book-next": () => this.turnPage(1),
    };
    const own = todo[b.id];
    if (!own) return super.pushButton(b, h);
    b.press = 1; this.pulse(h, 0.35, 20); own();
  }
  protected pageBy() { /* the fan shows the whole hand here */ }
  tidy() { for (const p of this.pieces?.values() ?? []) p.place = "home"; }

  /* ================================================================== written plates */

  private turnPage(d: number) { this.book.page = THREE.MathUtils.clamp(this.book.page + d * 2, 0, RULES.length - 2 + (RULES.length % 2)); this.drawBook(); }
  private drawBook() {
    this.book.redraw((c, W, H) => {
      c.fillStyle = "#3a1c10"; c.beginPath(); c.roundRect(0, 0, W, H, 40); c.fill();
      [0, 1].forEach((side) => {
        const page = RULES[this.book.page + side], x = side ? W / 2 + 4 : 24, w = W / 2 - 28;
        const g = c.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(side ? 0 : 1, "#d9cdb6"); g.addColorStop(side ? 0.12 : 0.88, "#f4ecdc"); g.addColorStop(side ? 1 : 0, "#efe5d2");
        c.fillStyle = g; c.fillRect(x, 24, w, H - 48);
        if (!page) return;
        c.fillStyle = "#1d1410"; c.textAlign = "left"; c.textBaseline = "alphabetic";
        c.font = "84px Georgia, serif"; c.fillText(page.title, x + 60, 138, w - 120);
        c.font = "43px system-ui, sans-serif";
        let y = 216;
        for (const line of page.lines) {
          let row = "";
          for (const word of line.split(" ")) {
            if (row && c.measureText(`${row} ${word}`).width > w - 120) { c.fillText(row, x + 60, y); y += 53; row = word; } else row = row ? `${row} ${word}` : word;
          }
          c.fillText(row, x + 60, y); y += 78;
        }
        c.fillStyle = "#7a6650"; c.font = "36px Georgia, serif"; c.textAlign = "center"; c.fillText(String(this.book.page + side + 1), x + w / 2, H - 50);
      });
    });
  }

  private refreshPlates() {
    const v = this.view3;
    if (!v || !this.labels.size) return;
    const me = v.sides[v.you]!, them = v.sides[1 - v.you];
    const label = (id: ButtonId, t: string) => { const l = this.labels.get(id); if (l && l.text !== t) { l.text = t; l.redraw(t); } };
    label("go", v.phase === "over" ? "Jogar de novo" : v.phase === "setup" ? (me.ready ? "Aguardando" : "Estou pronto") : "Passar turno");
    label("search", this.browsing !== null ? "Fechar pilha" : v.phase === "setup" ? "Trocar mão" : me.searching ? "Fechar busca" : "Procurar");

    [0, 1, 2].forEach((i) => {
      const a = v.attacks[i];
      if (a) label(`attack${i}` as ButtonId, `${a.name}\n${a.why && v.turn === v.you ? (a.why.startsWith("Falta energia") ? "falta energia" : "indisponível") : a.damage ? `${a.damage}${a.mod}` : "efeito"}`);
    });
    this.refreshBars(v);

    // status board (headset): whose turn, prizes and the last things that happened
    const head = v.phase === "waiting" ? "Esperando o adversário" : v.phase === "over" ? `${v.sides[v.winner!]!.name} venceu` : v.phase === "setup" ? "Preparação" : v.turn === v.you ? "Seu turno" : `Turno de ${them?.name}`;
    const left = (s: typeof me | null) => (s?.prizes.length ? s.prizes.filter(Boolean).length : 6);
    const lines = v.log.slice(-5).map((l) => `${l.by === null ? "" : `${v.sides[l.by]!.name} `}${l.text}`);
    if (v.todo && v.turn === v.you) lines.push(`Falta resolver: ${v.todo}`);
    const text = JSON.stringify([head, left(me), left(them), lines, this.away, v.turnNo]);
    if (this.board.text !== text) {
      this.board.text = text;
      this.board.redraw((c, W, H) => {
        c.fillStyle = "rgba(20,15,12,.92)"; c.beginPath(); c.roundRect(0, 0, W, H, 50); c.fill();
        c.textAlign = "left"; c.textBaseline = "alphabetic"; c.fillStyle = "#f3f1ee"; c.font = "96px Georgia, serif"; c.fillText(head, 70, 140, W - 140);
        c.fillStyle = "#d9b56a"; c.font = "48px system-ui, sans-serif";
        c.fillText(`Placar: você ${6 - left(me)}${them ? ` × ${6 - left(them)} ${them.name}` : ""}${this.away && !v.solo ? " · adversário ausente" : ""}`, 70, 220, W - 140);
        c.fillStyle = "rgba(243,241,238,.82)"; c.font = "46px system-ui, sans-serif";
        let y = 320;
        for (const l of lines.reverse()) {
          let row = "";
          for (const word of l.split(" ")) { if (row && c.measureText(`${row} ${word}`).width > W - 140) { if (y < H - 40) c.fillText(row, 70, y); y += 56; row = word; } else row = row ? `${row} ${word}` : word; }
          if (y < H - 40) c.fillText(row, 70, y);
          y += 82; c.fillStyle = "rgba(243,241,238,.55)";
        }
      });
    }
  }

  private refreshBars(v: TableView) {
    const used = new Set<number>();
    v.sides.forEach((s) => {
      if (!s) return;
      for (const slot of SLOTS) {
        const x = s.slots[slot], mons = x.cards.filter((c) => v.cards[c].cat === "P"), top = mons.at(-1) ?? x.cards[0];
        if (top === undefined) continue;
        const hp = v.cards[top].hp;
        if (!hp) continue;
        const id = mons[0] ?? top, max = hp + x.cards.reduce((n, c) => n + (v.cards[c].hpPlus ?? 0), 0);
        used.add(id);
        let b = this.bars.get(id);
        if (!b) {
          const plate = createPlate(0.064, 0.021, () => undefined, this.anisotropy);
          plate.mesh.rotation.x = -0.95; plate.mesh.renderOrder = 4;
          b = { ...plate, text: "", top, damage: x.damage, shown: x.damage, max, marks: x.marks, wait: 0 };
          this.stage.add(plate.mesh); this.bars.set(id, b);
        }
        b.top = top; b.damage = x.damage; b.max = max; b.marks = x.marks;
      }
    });
    for (const [k, b] of this.bars) if (!used.has(k)) { this.dropBar(b); this.bars.delete(k); }
  }
  private tickBar(b: Bar, piece: Piece | undefined, dt: number) {
    b.mesh.visible = Boolean(piece) && this.time >= (piece?.appear ?? 0);
    if (!piece) return;
    b.mesh.position.copy(piece.mesh.position); b.mesh.position.y += 0.019; b.mesh.position.z += 0.031;
    if (this.time >= b.wait) { const d = b.damage - b.shown; b.shown = Math.abs(d) < 0.6 ? b.damage : b.shown + d * damp(7, dt); }
    const left = Math.max(0, Math.round((b.max - b.shown) / 2) * 2), marks = b.marks.map((m) => m.slice(0, 3).toUpperCase()).join(" "), text = `${left}|${b.max}|${marks}`;
    if (text === b.text) return;
    b.text = text;
    b.redraw((c, W, H) => {
      const k = left / b.max, color = k > 0.5 ? "#5fd36a" : k > 0.25 ? "#ffc53d" : "#ff4b33";
      c.fillStyle = "rgba(14,10,8,.9)"; c.beginPath(); c.roundRect(0, 0, W, H, 26); c.fill();
      c.textBaseline = "middle"; c.textAlign = "left"; c.fillStyle = "#fff"; c.font = "800 68px system-ui, sans-serif"; c.fillText(String(left), 18, 42);
      const w = c.measureText(String(left)).width;
      c.fillStyle = "rgba(255,255,255,.6)"; c.font = "600 40px system-ui, sans-serif"; c.fillText(marks ? "" : `/ ${b.max}`, 28 + w, 48);
      if (marks) { c.font = "700 42px system-ui, sans-serif"; c.fillStyle = "#6d35a3"; c.beginPath(); c.roundRect(w + 32, 10, W - w - 46, 60, 22); c.fill(); c.fillStyle = "#fff"; c.textAlign = "center"; c.fillText(marks, w + 32 + (W - w - 46) / 2, 43, W - w - 66); }
      c.fillStyle = "rgba(255,255,255,.16)"; c.beginPath(); c.roundRect(14, H - 42, W - 28, 28, 14); c.fill();
      if (k > 0) { c.fillStyle = color; c.beginPath(); c.roundRect(14, H - 42, Math.max(28, (W - 28) * k), 28, 14); c.fill(); }
    });
  }

  /** Numbers, sparks, cards falling apart. */
  private tickFx(dt: number) {
    if (this.script.length) {
      const now = this.script.filter((x) => x.at <= this.time);
      if (now.length) { this.script = this.script.filter((x) => x.at > this.time); now.forEach((x) => x.run()); }
    }
    const height = this.renderer.getDrawingBufferSize(this.size2).y;
    this.clouds = this.clouds.filter((c) => { if (c.tick(dt, height)) return true; this.stage.remove(c.points); c.dispose(); return false; });
    this.shouts = this.shouts.filter((x) => { if (x.tick(dt)) return true; this.stage.remove(x.sprite); x.dispose(); return false; });
    this.ghosts = this.ghosts.filter((g) => {
      const { piece: p } = g, u = p.mesh.material.uniforms, t = (this.time - g.at) / (this.calm ? 0.4 : DISSOLVE);
      this.settle(p, dt);
      u.uTime.value = this.time; u.uHover.value = 0;
      if (g.bar) { this.tickBar(g.bar, p, dt); g.bar.mesh.visible = t < 0.15; }
      if (t >= 0) {
        if (!g.lit) { g.lit = true; if (!this.calm) this.cloud(ashes({ p: p.mesh.position, q: p.mesh.quaternion }, u.uFront.value as THREE.Texture, g.tint)); }
        u.uGone.value = Math.min(t, 1);
      }
      if (t < 1) return true;
      this.bury(g); return false;
    });
  }
  private size2 = new THREE.Vector2();
  /** Brings a card that is about to vanish to its place, with the shake of the last hit. */
  private settle(p: Piece, dt: number) {
    this.v2.copy(p.home.p); this.nudge(p, this.v2);
    p.mesh.position.lerp(this.v2, damp(p.act ? 30 : 9, dt)); p.mesh.quaternion.slerp(p.home.q, damp(9, dt)); p.mesh.scale.set(1, 1, 1);
  }
  private nudge(p: Piece, out: THREE.Vector3) {
    if (!p.act) return;
    const t = this.time - p.act.at;
    if (p.act.kind === "lunge") {
      if (t > 0.6) { p.act = null; return; }
      // a short step back, then the blow
      const k = t < 0.2 ? -0.22 * Math.sin((t / 0.2) * Math.PI) : Math.sin(((t - 0.2) / 0.4) * Math.PI);
      out.addScaledVector(p.act.dir, k * 0.085); out.y += Math.max(0, k) * 0.03 + 0.004;
    } else if (t > 0.45) p.act = null;
    else out.addScaledVector(p.act.dir, Math.sin(t * 70) * (1 - t / 0.45));
  }

  /* ================================================================== frame */

  protected resize() { super.resize(); if (this.aim) this.frame(); }
  /** Browser camera: the whole mat always fits, above the cards held at the bottom of the screen. */
  private frame() {
    if (this.renderer.xr.isPresenting) return;
    const cam = this.camera, wide = cam.aspect > 1;
    cam.fov = wide ? 40 : 52; cam.updateProjectionMatrix();
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dist = Math.max((MAT_W / 2 + 0.02) / (tan * cam.aspect), wide ? 0.98 : 0.8) + (wide ? 0.06 : 0.12);
    const tilt = THREE.MathUtils.degToRad(wide ? 53 : 60);
    // aiming a little nearer than the middle leaves room for the hand
    this.aim.set(0, 0, MID + (wide ? 0.06 : 0.04));
    cam.userData.home = new THREE.Vector3(0, Math.sin(tilt) * dist, this.aim.z + Math.cos(tilt) * dist);
    this.base.pitch = -tilt;
    this.look = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0 };
  }

  private screenHand(i: number, n: number, lift: number, out: Pose) {
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), wide = this.camera.aspect > 1;
    const d = CARD_H / (2 * tan * (wide ? 0.25 : 0.16)); // a card takes a quarter of the screen height
    const room = 2 * tan * d * this.camera.aspect * (wide ? 0.5 : 0.92) - CARD_W;
    const step = Math.min(CARD_W * 0.86, room / Math.max(n - 1, 1)), k = i - (n - 1) / 2;
    const bottom = -tan * d * (wide ? 0.97 : 0.79) + CARD_H * (wide ? 0.42 : 0.5);
    out.p.set(k * step, bottom - Math.abs(k) * Math.abs(k) * 0.0006 + lift * CARD_H * 0.3, -d + i * 0.0012 + lift * 0.02);
    out.q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -k * 0.022 * (1 - lift));
    out.p.applyQuaternion(this.camera.quaternion).add(this.camera.position).sub(this.stage.position);
    out.q.premultiply(this.camera.quaternion);
  }

  protected updateCards(dt: number) {
    const T = this.t1, F = this.t2, v = this.view3, fan = this.fan;
    if (!v) return;
    const hand = v.sides[v.you]!.hand ?? [], xr = Boolean(this.mode);
    this.avatar.tick(dt, this.time);
    this.tickFx(dt);
    if (this.dragged && this.drag?.moved) this.dragTo(this.dragAt);
    let target: Zone | null = null;

    this.cards.forEach((raw, i) => {
      const p = raw as Piece, u = p.mesh.material.uniforms, r = p.ref;
      p.since += dt;
      const holder = p.place === "held" ? this.hands.find((h) => h.held === p) : undefined;
      if (p.place === "held" && !holder) p.place = "home";
      const own = r.kind === "hand", fanned = Boolean(fan && own && !holder);
      if (fanned !== p.fanned) { p.fanned = fanned; p.since = 0; }
      const hovered = p === this.hoverCard || this.hands.some((h) => h.hoverCard === p);
      p.hover += ((hovered && !holder && r.kind !== "back" ? 1 : 0) - p.hover) * damp(16, dt);
      const picked = this.selected && "c" in r && "c" in this.selected && this.selected.c === r.c;

      let rate = 9, rigid = false, zoom = 1;
      if (p === this.dragged && this.drag?.moved) {
        T.p.copy(this.dragAt.p); T.q.copy(this.dragAt.q); rate = 24;
        target = this.overHand ? null : this.zoneAt(this.dragAt.p);
      } else if (holder) {
        p.flip += (p.flipT - p.flip) * damp(13, dt);
        T.q.copy(holder.q).multiply(p.grip.q);
        T.p.copy(p.grip.p).applyQuaternion(holder.q).add(holder.p);
        if (p.flip > 0.001) T.q.multiply(this.q1.setFromAxisAngle(Y, Math.PI * p.flip));
        zoom = p.zoomT; rate = 16 + p.since * 160; rigid = p.since > 0.32;
        if (this.canTake(p) && p.mesh.position.y < 0.17) target = this.zoneAt(p.mesh.position) ?? target;
      } else if (own && fan) {
        const n = hand.length, spread = n > 9 ? 9 / n : 1, at = hand.indexOf(r.c);
        fanOffset((at - (n - 1) / 2) * spread + (n - 1) / 2, n, F);
        F.p.z = (at - (n - 1) / 2) * 0.0014 + p.hover * 0.01; F.p.y += p.hover * 0.016;
        T.q.copy(fan.hand.q).multiply(fan.grip.q);
        T.p.copy(F.p).applyQuaternion(fan.grip.q).add(fan.grip.p).applyQuaternion(fan.hand.q).add(fan.hand.p);
        T.q.multiply(F.q);
        rate = 12 + p.since * 60; rigid = p.since > 0.6 && p.hover < 0.01;
      } else if (own && !xr) {
        this.screenHand(hand.indexOf(r.c), hand.length, Math.max(p.hover, picked ? 1 : 0), T); rate = 14;
      } else {
        T.p.copy(p.home.p); T.q.copy(p.home.q);
        T.p.y += p.hover * (own ? 0.02 : 0.004);
        if (p.act) { this.nudge(p, T.p); rate = 34; }
      }
      // the stack under a carried Pokémon stays on the table until the move is confirmed
      const still = this.time < p.wait && !holder && p !== this.dragged && !p.act;
      const k = still ? 0 : rigid || (this.calm && !holder) ? 1 : damp(rate, dt);
      if (p.appear !== null) { const a = (this.time - p.appear) / 0.6; u.uGone.value = THREE.MathUtils.clamp(1 - a, 0, 1); if (a >= 1) p.appear = null; }
      p.mesh.position.lerp(T.p, k); p.mesh.quaternion.slerp(T.q, k);
      const s = p.mesh.scale.x + (zoom - p.mesh.scale.x) * damp(10, dt);
      p.mesh.scale.set(s, s, p.thick * s);
      u.uHover.value = Math.max(p.hover, picked ? 1 : 0); u.uTime.value = this.time;
      this.shadows.set(i, p.mesh.position, p.mesh.quaternion, !own && r.kind !== "wall" && (u.uGone.value as number) < 0.5 && p.mesh.position.y < 0.15 && (xr || p !== this.dragged || true));
    });
    this.shadows.commit(this.cards.length);
    for (const b of this.bars.values()) this.tickBar(b, this.pieces.get(`c${b.top}`), dt);

    const spot = target && target !== "table" && target !== "hand" ? SPOT[target as keyof typeof SPOT] : null;
    this.glow.visible = Boolean(spot);
    if (spot) { this.glow.position.set(spot[0], 0.0009, spot[1]); this.glow.rotation.y = target === "stadium" ? Math.PI / 2 : 0; }

    this.plate.mesh.visible = false;
    this.board.mesh.visible = xr;
    this.book.group.visible = xr && this.book.open;
    for (const b of this.buttons) {
      const isBook = b.id === "book-prev" || b.id === "book-next";
      b.mesh.visible = xr && (!isBook || this.book.open) && (!b.id.startsWith("attack") || (v.turn === v.you && Boolean(v.attacks[Number(b.id.slice(-1))])));
      if (!b.mesh.visible) continue;
      const hov = this.hands.some((h) => h.hoverButton === b || h.poked === b);
      b.hover += ((hov ? 1 : 0) - b.hover) * damp(16, dt);
      b.press *= 1 - damp(9, dt);
      b.mesh.quaternion.copy(b.pose.q);
      b.mesh.position.set(0, 0, b.hover * 0.004 - b.press * 0.006).applyQuaternion(b.pose.q).add(b.pose.p);
      b.mesh.scale.setScalar(1 + b.hover * 0.08);
    }
  }

  dispose() {
    for (const s of this.skins) s?.texture.dispose();
    for (const x of this.shouts) x.dispose();
    super.dispose();
  }
}
