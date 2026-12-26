/**
 * The card table: zones, moves and what each player may see. Pure code, used by the server.
 *
 * It works like a real table: people move their own cards and read them; the table does the clerical
 * work (shuffle, deal, prizes, turn draw, counters) and refuses only what a table would make impossible,
 * such as touching someone else's hand. Attacks are worked out by the table (energy, damage, weakness,
 * coins, conditions, knockouts, prizes); the texts it cannot read stay with the players.
 */
import { aims, asks, canPay, readEffect, type Attack, type BattleInfo, type Cond, type Per, type Step } from "./battle";

export type Seat = 0 | 1;
export type SlotId = "active" | "bench0" | "bench1" | "bench2" | "bench3" | "bench4";
export type Target = SlotId | "hand" | "deck" | "discard" | "stadium";
export const BENCH: SlotId[] = ["bench0", "bench1", "bench2", "bench3", "bench4"];
export const SLOTS: SlotId[] = ["active", ...BENCH];
export const MARKS = ["Envenenado", "Queimado", "Adormecido", "Confuso", "Paralisado"] as const;
export type Mark = (typeof MARKS)[number];

export interface CardDef extends BattleInfo {
  id: string; name: string; image: string | null; rarity: string | null;
  cat: "P" | "T" | "E";
  /** stage of a Pokémon, or the type of a trainer card */
  kind: string | null;
  hp: number | null;
}
export interface Slot {
  cards: number[]; damage: number; marks: Mark[];
  /** number of the turn in which this Pokémon may not attack */
  stun?: number;
}
/** Things worth showing as they happen. `c` is the card on top of the Pokémon at that moment. */
export type Fx = { n: number } & (
  | { k: "attack"; seat: Seat; c: number; name: string; type: string }
  | { k: "hit"; seat: Seat; slot: SlotId; c: number; by: number; note?: string; type?: string }
  | { k: "heal"; seat: Seat; slot: SlotId; c: number; by: number }
  | { k: "mark"; seat: Seat; slot: SlotId; c: number; mark: Mark }
  | { k: "ko"; seat: Seat; slot: SlotId; c: number; cards: number[] }
  | { k: "coin"; heads: boolean } | { k: "miss"; seat: Seat; c: number } | { k: "prize"; seat: Seat; count: number }
);
type NewFx = Fx extends infer F ? (F extends Fx ? Omit<F, "n"> : never) : never;
export interface TableSleeve { id: string; holo: boolean }
interface Side {
  name: string; deckTitle: string; sleeve: TableSleeve;
  /** last element = top of the deck */
  deck: number[]; hand: number[]; prizes: (number | null)[]; discard: number[];
  slots: Record<SlotId, Slot>;
  ready: boolean; searching: boolean; showHand: boolean;
  used: { energy: boolean; supporter: boolean };
}
export interface LogLine { n: number; by: Seat | null; text: string; card?: { name: string; image: string | null } }
export type Phase = "waiting" | "setup" | "play" | "over";
export interface State {
  code: string; solo: boolean; phase: Phase;
  defs: CardDef[]; cards: { def: number; owner: Seat }[];
  sides: [Side, Side | null];
  stadium: number | null; turn: Seat; turnNo: number; first: Seat; winner: Seat | null;
  coin: { n: number; heads: boolean } | null;
  log: LogLine[]; seq: number;
  // added later: tables opened before this have none of these
  fx?: Fx[]; fxSeq?: number;
  /** this turn's attack was made; `todo` is what the attacker still has to resolve by hand */
  attacked?: boolean; todo?: string | null;
  /** the turn is over and waits only for a new Active Pokémon */
  ending?: boolean;
  wins?: [number, number];
  /** accounts in each seat, null for guests; never sent to the players */
  users?: [string | null, string | null];
}

export type Action =
  | { t: "draw" } | { t: "shuffle" } | { t: "search"; on: boolean } | { t: "show"; on: boolean }
  | { t: "move"; c: number; to: Target; bottom?: boolean; use?: boolean }
  | { t: "stack"; from: SlotId; to: Target }
  | { t: "prize"; i: number }
  | { t: "damage"; seat: Seat; slot: SlotId; by: number }
  | { t: "mark"; seat: Seat; slot: SlotId; mark: Mark }
  | { t: "attack"; i: number; at?: SlotId; extra?: number }
  | { t: "coin" } | { t: "mulligan" } | { t: "ready" } | { t: "pass" } | { t: "concede" } | { t: "again" };

export class MoveError extends Error {}
const no = (m: string): never => { throw new MoveError(m); };
/** integer in [0, n) */
export type Rng = (n: number) => number;

const emptySlot = (): Slot => ({ cards: [], damage: 0, marks: [] });
const emptySlots = () => Object.fromEntries(SLOTS.map((s) => [s, emptySlot()])) as Record<SlotId, Slot>;
function shuffle(a: number[], rng: Rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = rng(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
}

/** Hand, prizes and one card to draw. */
export const MIN_DECK = 14;
export interface Entrant { name: string; deckTitle: string; sleeve: TableSleeve; user?: string | null; list: { def: CardDef; n: number }[] }

export function newTable(code: string, solo: boolean): State {
  return { code, solo, phase: "waiting", defs: [], cards: [], sides: [null as unknown as Side, null], stadium: null, turn: 0, turnNo: 0, first: 0, winner: null, coin: null, log: [], seq: 0 };
}

export function sit(s: State, seat: Seat, e: Entrant, rng: Rng) {
  if (s.sides[seat]) no("Este lugar já está ocupado.");
  const pile: number[] = [];
  for (const { def, n } of e.list) {
    const at = s.defs.push(def) - 1;
    for (let i = 0; i < n; i++) pile.push(at);
  }
  // numbers are dealt at random, so a card's number says nothing about what it is
  shuffle(pile, rng);
  const ids = pile.map((def) => s.cards.push({ def, owner: seat }) - 1);
  s.users ??= [null, null]; s.users[seat] = e.user ?? null;
  s.sides[seat] = {
    name: e.name, deckTitle: e.deckTitle, sleeve: e.sleeve, deck: ids, hand: [], prizes: [], discard: [], slots: emptySlots(),
    ready: false, searching: false, showHand: false, used: { energy: false, supporter: false },
  };
  say(s, seat, `sentou à mesa com ${e.deckTitle}`);
  if (s.sides[0] && s.sides[1]) deal(s, rng);
}

function deal(s: State, rng: Rng) {
  s.phase = "setup"; s.turnNo = 0; s.winner = null; s.stadium = null; s.coin = null;
  s.attacked = s.ending = false; s.todo = null;
  s.first = s.turn = rng(2) as Seat;
  for (const seat of [0, 1] as Seat[]) {
    const p = s.sides[seat]!;
    Object.assign(p, { deck: s.cards.flatMap((c, i) => (c.owner === seat ? [i] : [])), hand: [], prizes: [], discard: [], slots: emptySlots(), ready: false, searching: false, showHand: false, used: { energy: false, supporter: false } });
    shuffle(p.deck, rng);
    take(p, 7);
  }
  say(s, null, `Cartas dadas. ${s.sides[s.first]!.name} ganhou a moeda e começa.`);
}

function take(p: Side, n: number) {
  let k = 0;
  for (; k < n && p.deck.length; k++) p.hand.push(p.deck.pop()!);
  return k;
}
function say(s: State, by: Seat | null, text: string, c?: number) {
  const d = c === undefined ? null : s.defs[s.cards[c].def];
  s.log.push({ n: ++s.seq, by, text, ...(d ? { card: { name: d.name, image: d.image } } : {}) });
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}
const inPlay = (p: Side) => SLOTS.some((k) => p.slots[k].cards.length);
function finish(s: State, winner: Seat, why: string) {
  s.phase = "over"; s.winner = winner; s.ending = false; s.todo = null;
  s.wins ??= [0, 0]; s.wins[winner]++;
  say(s, null, `${s.sides[winner]!.name} venceu: ${why}.`);
}

/** Pokémon first (base below, latest evolution last), then what is attached to them. */
export function split(cards: number[], cat: (c: number) => string) {
  return { mons: cards.filter((c) => cat(c) === "P"), attached: cards.filter((c) => cat(c) !== "P") };
}

export function act(s: State, seat: Seat, a: Action, rng: Rng) {
  run(s, seat, a, rng);
  // losing a tool, for instance, can leave a hurt Pokémon without HP
  if (s.phase === "play") knock(s, seat);
  // the next turn starts as soon as both players have an Active Pokémon again
  if (s.ending && s.phase === "play" && s.sides.every((p) => p!.slots.active.cards.length)) nextTurn(s);
}

function run(s: State, seat: Seat, a: Action, rng: Rng) {
  const me = s.sides[seat] ?? no("Você não está nesta mesa.");
  const def = (c: number) => s.defs[s.cards[c].def];
  const live = () => { if (s.phase !== "play" && s.phase !== "setup") no(s.phase === "over" ? "A partida acabou. Comecem outra." : "Aguarde o adversário."); };
  const playing = () => { live(); if (s.phase !== "play") no("Primeiro terminem a preparação."); };

  switch (a.t) {
    case "draw": {
      live();
      if (!me.deck.length) no("Seu baralho acabou.");
      take(me, 1); say(s, seat, "comprou uma carta");
      return;
    }
    case "shuffle": live(); shuffle(me.deck, rng); say(s, seat, "embaralhou o baralho"); return;
    case "search": {
      playing();
      if (me.searching === a.on) return;
      me.searching = a.on;
      if (!a.on) shuffle(me.deck, rng);
      say(s, seat, a.on ? "está procurando no baralho" : "terminou de procurar e embaralhou");
      return;
    }
    case "show": live(); me.showHand = a.on; say(s, seat, a.on ? "mostrou a mão" : "escondeu a mão"); return;
    case "coin": {
      live();
      const heads = rng(2) === 1;
      s.coin = { n: (s.coin?.n ?? 0) + 1, heads };
      show(s, { k: "coin", heads });
      say(s, seat, `jogou a moeda: ${heads ? "CARA" : "COROA"}`);
      return;
    }
    case "mulligan": {
      if (s.phase !== "setup" || me.ready) no("Só dá para trocar a mão na preparação.");
      if (inPlay(me)) no("Devolva os Pokémon à mão antes de trocar.");
      if (me.hand.some((c) => def(c).cat === "P" && def(c).kind === "Básico")) no("Sua mão tem um Pokémon Básico, então ela vale.");
      me.deck.push(...me.hand.splice(0)); shuffle(me.deck, rng); take(me, 7);
      say(s, seat, `não tinha Básico e comprou 7 novas. ${s.sides[1 - seat]!.name} pode comprar 1 carta extra.`);
      return;
    }
    case "ready": {
      if (s.phase !== "setup" || me.ready) return;
      if (!me.slots.active.cards.length) no("Coloque um Pokémon Básico como Ativo.");
      me.ready = true; say(s, seat, "está pronto");
      if (!s.sides[0].ready || !s.sides[1]!.ready) return;
      for (const p of s.sides as Side[]) p.prizes = p.deck.splice(-6).reverse();
      s.phase = "play"; s.turn = s.first; s.turnNo = 1;
      say(s, null, `Prêmios separados. Turno de ${s.sides[s.turn]!.name}.`);
      startTurn(s);
      return;
    }
    case "pass": {
      playing();
      if (s.turn !== seat) no("Ainda não é o seu turno.");
      const next = (1 - seat) as Seat;
      for (const k of [seat, next]) if (!inPlay(s.sides[k]!)) return finish(s, (1 - k) as Seat, `${s.sides[k]!.name} ficou sem Pokémon em jogo`);
      if (s.ending) no("Falta escolher o novo Pokémon Ativo.");
      if (!me.slots.active.cards.length) no("Coloque um Pokémon do Banco como Ativo antes de passar.");
      if (!s.sides[next]!.slots.active.cards.length) no(`${s.sides[next]!.name} precisa escolher o novo Ativo.`);
      if (me.searching) { me.searching = false; shuffle(me.deck, rng); }
      return endTurn(s, rng);
    }
    case "concede": live(); finish(s, (1 - seat) as Seat, `${me.name} desistiu`); return;
    case "again": if (s.phase !== "over") no("A partida ainda não acabou."); deal(s, rng); return;
    case "prize": {
      playing();
      const c = me.prizes[a.i];
      if (c === null || c === undefined) return no("Esse prêmio já foi pego.");
      me.prizes[a.i] = null; me.hand.push(c); say(s, seat, `pegou um prêmio (restam ${me.prizes.filter((x) => x !== null).length})`);
      if (me.prizes.every((x) => x === null)) finish(s, seat, "pegou todos os prêmios");
      return;
    }
    case "damage": {
      playing();
      const x = s.sides[a.seat]!.slots[a.slot];
      if (!x.cards.length) no("Não há Pokémon nesse lugar.");
      const before = x.damage;
      x.damage = Math.max(0, Math.min(990, x.damage + a.by));
      const dif = x.damage - before;
      if (dif) show(s, { k: dif > 0 ? "hit" : "heal", seat: a.seat, slot: a.slot, c: topOf(s, x), by: Math.abs(dif) });
      if (x.damage !== before) say(s, seat, `${a.by > 0 ? "colocou" : "tirou"} ${Math.abs(x.damage - before)} de dano: ${nameOf(s, x)} está com ${x.damage}`);
      if (dif > 0) knock(s, (1 - a.seat) as Seat);
      return;
    }
    case "mark": {
      playing();
      const x = s.sides[a.seat]!.slots[a.slot];
      if (!x.cards.length) no("Não há Pokémon nesse lugar.");
      const on = !x.marks.includes(a.mark);
      const turned = ["Adormecido", "Confuso", "Paralisado"]; // only one of these at a time
      x.marks = x.marks.filter((m) => m !== a.mark && !(on && turned.includes(a.mark) && turned.includes(m)));
      if (on) { x.marks.push(a.mark); show(s, { k: "mark", seat: a.seat, slot: a.slot, c: topOf(s, x), mark: a.mark }); }
      say(s, seat, on ? `marcou ${nameOf(s, x)} como ${a.mark}` : `tirou ${a.mark} de ${nameOf(s, x)}`);
      return;
    }
    case "stack": {
      live();
      const from = me.slots[a.from];
      if (!from.cards.length) no("Não há Pokémon nesse lugar.");
      if (a.to === a.from) return;
      if (a.to === "stadium") return no("Esse lugar é só para Estádios.");
      if (a.to === "hand" || a.to === "deck" || a.to === "discard") {
        if (s.phase === "setup" && a.to !== "hand") no("Na preparação, só dá para devolver à mão.");
        if (me.ready && s.phase === "setup") no("Você já confirmou a preparação.");
        const name = nameOf(s, from), top = topOf(s, from);
        me[a.to].push(...from.cards); me.slots[a.from] = emptySlot();
        if (s.phase === "play") say(s, seat, `${a.to === "discard" ? "mandou para o descarte" : a.to === "hand" ? "devolveu à mão" : "devolveu ao baralho"} ${name} e as cartas ligadas`, top);
        return;
      }
      if (me.ready && s.phase === "setup") no("Você já confirmou a preparação.");
      const other = me.slots[a.to];
      // leaving the Active spot cures special conditions
      if (a.from === "active") { from.marks = []; delete from.stun; }
      if (a.to === "active") { other.marks = []; delete other.stun; }
      me.slots[a.to] = from; me.slots[a.from] = other;
      if (s.phase === "play") say(s, seat, a.to === "active" ? `colocou ${nameOf(s, from)} como Ativo` : a.from === "active" ? `recuou ${nameOf(s, from)}` : "reorganizou o Banco");
      return;
    }
    case "attack": return attack(s, seat, me, a, rng);
    case "move": return move(s, seat, me, a);
  }
}

/* ------------------------------------------------------------------ battle */

function show(s: State, f: NewFx) {
  s.fx ??= []; s.fxSeq = (s.fxSeq ?? 0) + 1;
  s.fx.push({ ...f, n: s.fxSeq } as Fx);
  if (s.fx.length > 40) s.fx.splice(0, s.fx.length - 40);
}
const defOf = (s: State, c: number) => s.defs[s.cards[c].def];
const energies = (s: State, x: Slot) => x.cards.flatMap((c) => { const d = defOf(s, c); return d.cat === "E" ? d.gives ?? ["*"] : []; });
/** HP with what the tools add; null when the card has none printed. */
export function maxHp(s: State, x: Slot) {
  if (!x.cards.length) return null;
  const hp = defOf(s, topOf(s, x)).hp;
  return hp ? hp + x.cards.reduce((n, c) => n + (defOf(s, c).hpPlus ?? 0), 0) : null;
}
const prizesLeft = (p: Side) => p.prizes.filter((c) => c !== null).length;

/** Why this attack cannot be used now, or null when it can. */
function whyNot(s: State, seat: Seat, a: Attack): string | null {
  const x = s.sides[seat]!.slots.active;
  if (s.turn !== seat) return "Ainda não é o seu turno.";
  if (s.ending) return "Falta escolher o novo Pokémon Ativo.";
  if (s.attacked) return "Você já atacou neste turno.";
  if (s.turnNo === 1 && !/primeiro a jogar, poderá usar este ataque/i.test(a.text ?? "")) return "Quem começa não ataca no primeiro turno.";
  if (!s.sides[1 - seat]!.slots.active.cards.length) return "O adversário está sem Pokémon Ativo.";
  const m = x.marks.find((k) => k === "Adormecido" || k === "Paralisado");
  if (m) return `Este Pokémon está ${m}.`;
  if (x.stun === s.turnNo) return "Este Pokémon não pode atacar neste turno.";
  return canPay(a.cost, energies(s, x)) ? null : "Falta energia para este ataque.";
}

function hurt(s: State, seat: Seat, slot: SlotId, by: number, note?: string, type?: string) {
  const x = s.sides[seat]!.slots[slot];
  if (!x.cards.length || by <= 0) return;
  x.damage = Math.min(990, x.damage + by);
  show(s, { k: "hit", seat, slot, c: topOf(s, x), by, ...(note ? { note } : {}), ...(type ? { type } : {}) });
  say(s, null, `${nameOf(s, x)} levou ${by} de dano${note ? ` (${note})` : ""}.`);
}
function addMark(s: State, seat: Seat, mark: Mark) {
  const x = s.sides[seat]!.slots.active;
  if (!x.cards.length || defOf(s, topOf(s, x)).cat !== "P" || x.marks.includes(mark)) return;
  const turned = ["Adormecido", "Confuso", "Paralisado"];
  if (turned.includes(mark)) x.marks = x.marks.filter((m) => !turned.includes(m));
  x.marks.push(mark);
  show(s, { k: "mark", seat, slot: "active", c: topOf(s, x), mark });
  say(s, null, `${nameOf(s, x)} ficou ${mark}.`);
}
function flip(s: State, seat: Seat, rng: Rng, why: string) {
  const heads = rng(2) === 1;
  s.coin = { n: (s.coin?.n ?? 0) + 1, heads };
  show(s, { k: "coin", heads }); say(s, seat, `jogou a moeda ${why}: ${heads ? "CARA" : "COROA"}`);
  return heads;
}
/** With damage and weakness/resistance of the Pokémon that is hit. */
function against(s: State, x: Slot, types: string[], n: number, weak = true, resist = true): [number, string | undefined] {
  const d = defOf(s, topOf(s, x));
  let note: string | undefined;
  const w = weak ? d.weak?.find((k) => types.includes(k.type)) : undefined, r = resist ? d.resist?.find((k) => types.includes(k.type)) : undefined;
  if (w) { n = w.by >= 10 ? n + w.by : n * w.by; note = w.by >= 10 ? `fraqueza +${w.by}` : `fraqueza ×${w.by}`; } // old cards add a number instead
  if (r) { n = Math.max(0, n - r.by); note = note ? `${note}, resistência` : `resistência −${r.by}`; }
  return [n, note];
}

function attack(s: State, seat: Seat, me: Side, a: Extract<Action, { t: "attack" }>, rng: Rng) {
  if (s.phase !== "play") no(s.phase === "over" ? "A partida acabou. Comecem outra." : "Primeiro terminem a preparação.");
  const x = me.slots.active, foeSeat = (1 - seat) as Seat, foe = s.sides[foeSeat]!, y = foe.slots.active;
  if (!x.cards.length) no("Você está sem Pokémon Ativo.");
  const d = defOf(s, topOf(s, x)), atk = d.attacks?.[a.i] ?? no("Este Pokémon não tem esse ataque.");
  const why = whyNot(s, seat, atk);
  if (why) no(why);

  const types = d.types ?? [], steps = readEffect(atk.text);
  s.attacked = true; s.todo = null;
  show(s, { k: "attack", seat, c: topOf(s, x), name: atk.name, type: types[0] ?? "Incolor" });
  say(s, seat, `atacou com ${d.name}: ${atk.name}`, topOf(s, x));
  if (x.marks.includes("Confuso") && !flip(s, seat, rng, "por estar Confuso")) {
    show(s, { k: "miss", seat, c: topOf(s, x) });
    hurt(s, seat, "active", 30, "confusão");
    knock(s, foeSeat);
    if (s.phase === "play") endTurn(s, rng);
    return;
  }

  // the board as it was when the attack started is what conditions and counts look at
  const was = { self: x.damage, foe: y.damage, marks: [...y.marks] };
  let heads = 0, flips = 0;
  const holds = (c?: Cond) => !c || (c.is === "heads" ? heads > 0 : c.is === "tails" ? heads < flips : c.is === "allHeads" ? flips > 0 && heads === flips
    : c.is === "hurtSelf" ? was.self > 0 : c.is === "hurtFoe" ? was.foe > 0 : c.is === "foeMark" && c.mark ? was.marks.includes(c.mark) : was.marks.length > 0);
  const bench = (p: Side) => BENCH.filter((k) => p.slots[k].cards.length).length;
  const units = (p?: Per, type?: string): number => {
    const own = (list: string[]) => (type ? list.filter((e) => e === type || e === "*").length : list.length);
    switch (p) {
      case undefined: return 1;
      case "heads": return heads;
      case "energySelf": return own(energies(s, x));
      case "energyFoe": return energies(s, y).length;
      case "energyBoth": return energies(s, x).length + energies(s, y).length;
      case "hurtSelf": return was.self / 10;
      case "hurtFoe": return was.foe / 10;
      case "prizesFoe": return 6 - prizesLeft(foe);
      case "prizesMine": return 6 - prizesLeft(me);
      case "benchMine": return bench(me);
      case "benchFoe": return bench(foe);
      case "benchAll": return bench(me) + bench(foe);
    }
  };

  let base = atk.damage, more = 0, fail = false, weak = true, resist = true;
  const later: Step[] = [], todo: string[] = [];
  for (const st of steps) {
    if (st.k === "flip") { for (let i = 0, n = st.n * units(st.per, st.type); i < n; i++) { flips++; if (flip(s, seat, rng, `por ${atk.name}`)) heads++; } continue; }
    if (st.k === "flipUntil") { do { flips++; if (!flip(s, seat, rng, `por ${atk.name}`)) break; heads++; } while (flips < 20); continue; }
    if (!holds(st.if)) continue;
    if (st.k === "fail") fail = true;
    else if (st.k === "plus") more += st.n * units(st.per, st.type);
    else if (st.k === "base") base = st.n * units(st.per, st.type);
    else if (st.k === "pierce") { if (st.weak) weak = false; if (st.resist) resist = false; }
    else later.push(st);
  }
  if (fail) { show(s, { k: "miss", seat, c: topOf(s, x) }); say(s, null, `${atk.name} falhou.`); }
  else {
    // an amount the table could not count is told by the attacker
    if (asks(atk, steps) && a.extra === undefined) todo.push(`Some o dano extra de ${atk.name}, se houver.`);
    const raw = Math.max(0, base + more + (a.extra ?? 0));
    if (raw > 0) { const [n, note] = against(s, y, types, raw, weak, resist); hurt(s, foeSeat, "active", n, note, types[0]); }
    for (const st of later) {
      if (st.k === "mark") { for (const m of st.marks) { if (st.who !== "self") addMark(s, foeSeat, m); if (st.who !== "foe") addMark(s, seat, m); } }
      else if (st.k === "recoil") hurt(s, seat, "active", st.n, "recuo do ataque");
      else if (st.k === "heal") {
        const n = Math.min(st.n, x.damage);
        if (n) { x.damage -= n; show(s, { k: "heal", seat, slot: "active", c: topOf(s, x), by: n }); say(s, null, `${d.name} curou ${n} de dano.`); }
      } else if (st.k === "clean") x.marks = [];
      else if (st.k === "draw") { const n = take(me, st.n); if (n) say(s, seat, `comprou ${n} carta(s)`); }
      else if (st.k === "mill") { const out = foe.deck.splice(-Math.min(st.n, foe.deck.length)); if (out.length) { foe.discard.push(...out.reverse()); say(s, null, `${out.length} carta(s) do topo do baralho de ${foe.name} foram para o descarte.`); } }
      else if (st.k === "drop") strip(s, me, x, st.n, st.type);
      else if (st.k === "dropFoe") strip(s, foe, y, 1);
      else if (st.k === "noStadium") { if (s.stadium !== null) { s.sides[s.cards[s.stadium].owner]!.discard.push(s.stadium); s.stadium = null; say(s, null, "O Estádio foi descartado."); } }
      else if (st.k === "stun") (st.who === "self" ? x : y).stun = s.turnNo + (st.who === "self" ? 2 : 1);
      else if (st.k === "snipe") {
        const all = SLOTS.filter((k) => foe.slots[k].cards.length && (k !== "active" || st.at === "any" || st.at === "all"));
        const picked = a.at && all.includes(a.at) ? a.at : all[0];
        for (const k of st.at === "all" || st.at === "allBench" ? all : picked ? [picked] : []) {
          const [n, note] = k === "active" ? against(s, foe.slots[k], types, st.n, weak, resist) : [st.n, undefined];
          hurt(s, foeSeat, k, n, note, types[0]);
        }
      } else if (st.k === "remind") say(s, null, `Lembrem: ${st.text}`);
      else if (st.k === "note") todo.push(st.text);
    }
  }
  knock(s, seat);
  if (s.phase !== "play") return;
  if (todo.length) { s.todo = todo.join(" "); say(s, null, `Falta resolver: ${s.todo}`); } else endTurn(s, rng);
}

/** Discards energy attached to a Pokémon, last attached first. */
function strip(s: State, p: Side, x: Slot, n: number, type?: string) {
  let k = 0;
  for (let i = x.cards.length - 1; i >= 0 && k < n; i--) {
    const d = defOf(s, x.cards[i]), g = d.gives ?? ["*"];
    if (d.cat !== "E" || (type && !g.includes(type) && !g.includes("*"))) continue;
    p.discard.push(...x.cards.splice(i, 1)); k++;
  }
  if (k) say(s, null, `${nameOf(s, x)} perdeu ${k} energia(s).`);
}

/** Every Pokémon out of HP leaves the table, the other player takes the prizes, and winning is checked. */
function knock(s: State, first: Seat) {
  let fell = false;
  for (const seat of [(1 - first) as Seat, first]) {
    const p = s.sides[seat]!, o = s.sides[1 - seat]!;
    for (const slot of SLOTS) {
      const x = p.slots[slot], hp = maxHp(s, x);
      if (!hp || x.damage < hp) continue;
      fell = true;
      const c = topOf(s, x), d = defOf(s, c);
      show(s, { k: "ko", seat, slot, c, cards: [...x.cards] });
      say(s, null, `${d.name} de ${p.name} foi nocauteado!`, c);
      p.discard.push(...x.cards); p.slots[slot] = emptySlot();
      let got = 0;
      for (let i = 0; i < o.prizes.length && got < (d.worth ?? 1); i++) { const z = o.prizes[i]; if (z !== null) { o.hand.push(z); o.prizes[i] = null; got++; } }
      if (got) { show(s, { k: "prize", seat: (1 - seat) as Seat, count: got }); say(s, (1 - seat) as Seat, `pegou ${got} prêmio(s) (restam ${prizesLeft(o)})`); }
    }
  }
  if (!fell) return;
  const order = [first, (1 - first) as Seat];
  for (const k of order) if (!prizesLeft(s.sides[k]!)) return finish(s, k, "pegou todos os prêmios");
  for (const k of order) if (!inPlay(s.sides[1 - k]!)) return finish(s, k, `${s.sides[1 - k]!.name} ficou sem Pokémon em jogo`);
  for (const k of order) {
    const p = s.sides[k]!, wait = BENCH.filter((b) => p.slots[b].cards.length);
    if (p.slots.active.cards.length) continue;
    if (wait.length === 1) { p.slots.active = p.slots[wait[0]]; p.slots[wait[0]] = emptySlot(); say(s, k, `colocou ${nameOf(s, p.slots.active)} como Ativo`); }
    else say(s, null, `${p.name} escolhe o novo Pokémon Ativo.`);
  }
}

/** Conditions act between turns; then the turn passes, unless someone still has to choose an Active. */
function endTurn(s: State, rng: Rng) {
  const done = s.turn;
  s.todo = null;
  for (const seat of [done, (1 - done) as Seat]) {
    const x = s.sides[seat]!.slots.active, name = x.cards.length ? nameOf(s, x) : "";
    const cure = (m: Mark) => { x.marks = x.marks.filter((k) => k !== m); say(s, null, `${name} não está mais ${m}.`); };
    if (x.marks.includes("Envenenado")) hurt(s, seat, "active", 10, "veneno");
    if (x.marks.includes("Queimado")) { hurt(s, seat, "active", 20, "queimadura"); if (flip(s, seat, rng, "da queimadura")) cure("Queimado"); }
    if (x.marks.includes("Adormecido") && flip(s, seat, rng, "para acordar")) cure("Adormecido");
    if (seat === done && x.marks.includes("Paralisado")) cure("Paralisado");
  }
  knock(s, done);
  if (s.phase === "play") s.ending = true; // act() moves on once both sides have an Active
}
function nextTurn(s: State) {
  s.ending = s.attacked = false;
  s.turn = (1 - s.turn) as Seat; s.turnNo++;
  say(s, null, `Turno de ${s.sides[s.turn]!.name}.`);
  startTurn(s);
}

function startTurn(s: State) {
  const p = s.sides[s.turn]!;
  p.used = { energy: false, supporter: false };
  if (!p.deck.length) return finish(s, (1 - s.turn) as Seat, `${p.name} não tinha carta para comprar`);
  take(p, 1);
}

const topOf = (s: State, x: Slot) => x.cards.filter((c) => s.defs[s.cards[c].def].cat === "P").at(-1) ?? x.cards[0];
const nameOf = (s: State, x: Slot) => s.defs[s.cards[topOf(s, x)].def].name;

function move(s: State, seat: Seat, me: Side, a: Extract<Action, { t: "move" }>) {
  if (s.phase !== "play" && s.phase !== "setup") no(s.phase === "over" ? "A partida acabou. Comecem outra." : "Aguarde o adversário.");
  const card = s.cards[a.c];
  if (!card || card.owner !== seat) return no("Essa carta não é sua.");
  const d = s.defs[card.def];

  const slot = SLOTS.find((k) => me.slots[k].cards.includes(a.c));
  const list = me.hand.includes(a.c) ? me.hand : me.discard.includes(a.c) ? me.discard
    : me.deck.includes(a.c) && me.searching ? me.deck : slot ? me.slots[slot].cards : s.stadium === a.c ? null : no("Essa carta não está ao seu alcance.");
  const fromHand = list === me.hand;

  // everything is checked before anything moves
  const to = a.to;
  const isSlot = (SLOTS as string[]).includes(to);
  if (s.phase === "setup") {
    if (me.ready) no("Você já confirmou a preparação.");
    if (to !== "hand" && !(isSlot && d.cat === "P" && d.kind === "Básico" && !me.slots[to as SlotId].cards.length)) no("Na preparação, coloque só Pokémon Básicos em lugares vazios.");
  }
  if (to === "stadium" && d.kind !== "Estádio") no("Só cartas de Estádio vão nesse lugar.");
  if (isSlot && slot === to) return;
  if (isSlot && !me.slots[to as SlotId].cards.length && d.cat === "E") no("A energia precisa de um Pokémon.");
  if (isSlot && !me.slots[to as SlotId].cards.length && d.cat === "T" && d.kind !== "Item") no("Essa carta não ocupa um lugar de Pokémon."); // some items (fossils) do
  if (slot) {
    const rest = me.slots[slot].cards.filter((c) => c !== a.c);
    if (rest.length && !rest.some((c) => s.defs[s.cards[c].def].cat === "P")) no("Mova o Pokémon inteiro: há cartas ligadas a ele.");
  }

  if (list) list.splice(list.indexOf(a.c), 1); else s.stadium = null;
  if (slot && !me.slots[slot].cards.length) me.slots[slot] = emptySlot();

  if (isSlot) {
    const x = me.slots[to as SlotId];
    const evolved = d.cat === "P" && x.cards.length > 0;
    if (d.cat === "P") {
      const at = x.cards.filter((c) => s.defs[s.cards[c].def].cat === "P").length;
      x.cards.splice(at, 0, a.c);
      if (evolved) { x.marks = []; delete x.stun; }
    } else x.cards.push(a.c);
    if (s.phase === "setup") return;
    if (d.cat === "E" && fromHand) me.used.energy = true;
    say(s, seat, evolved ? `evoluiu para ${d.name}` : d.cat === "P" ? `colocou ${d.name} ${to === "active" ? "como Ativo" : "no Banco"}` : `ligou ${d.name} a ${nameOf(s, x)}`, a.c);
    return;
  }
  if (to === "stadium") {
    if (s.stadium !== null) s.sides[s.cards[s.stadium].owner]!.discard.push(s.stadium);
    s.stadium = a.c; say(s, seat, `colocou o Estádio ${d.name}`, a.c);
    return;
  }
  if (to === "deck") { if (a.bottom) me.deck.unshift(a.c); else me.deck.push(a.c); } else me[to as "hand" | "discard"].push(a.c);
  if (s.phase === "setup") return;
  if (to === "discard" && a.use) {
    if (d.kind === "Apoiador") me.used.supporter = true;
    say(s, seat, `usou ${d.name}`, a.c);
  } else if (to === "discard") say(s, seat, `descartou ${d.name}`, a.c);
  else if (to === "deck") say(s, seat, `colocou uma carta ${a.bottom ? "no fundo" : "no topo"} do baralho`);
  else if (list === me.deck) say(s, seat, "pegou uma carta do baralho");
  else say(s, seat, `voltou ${d.name} para a mão`, a.c);
}

/* ------------------------------------------------------------------ what one player sees */

export interface SlotView extends Slot { hidden: boolean }
export interface SideView {
  name: string; deckTitle: string; sleeve: TableSleeve; deck: number; hand: number[] | null; handCount: number;
  prizes: boolean[]; discard: number[]; slots: Record<SlotId, SlotView>;
  ready: boolean; searching: boolean; showHand: boolean; used: Side["used"];
  /** own deck while searching it, sorted by name so the real order stays unknown */
  deckCards: number[] | null;
}
export interface AttackView extends Attack {
  i: number; why: string | null;
  /** the attacker has to tell part of the damage */
  asks: boolean;
  /** a Pokémon to choose among the opponent's */
  aims: "any" | "bench" | null;
}
export interface TableView {
  code: string; solo: boolean; phase: Phase; you: Seat; turn: Seat; turnNo: number; first: Seat; winner: Seat | null;
  stadium: number | null; coin: State["coin"]; log: LogLine[];
  cards: Record<number, CardDef & { owner: Seat }>;
  sides: [SideView, SideView | null];
  fx: Fx[]; wins: [number, number]; todo: string | null; ending: boolean;
  /** attacks of your own Active Pokémon */
  attacks: AttackView[];
  /** the result goes to the ranking: both players have an account */
  ranked: boolean;
  /** ranked wins of each player, null for guests */
  records?: (number | null)[];
}

/** Two different accounts face to face. */
export const isRanked = (s: State) => !s.solo && Boolean(s.users?.[0] && s.users[1] && s.users[0] !== s.users[1]);

/** Everything hidden is left out here, on the server: it never reaches the other player's device. */
export function viewFor(s: State, you: Seat): TableView {
  const seen = new Set<number>();
  const side = (p: Side | null, seat: Seat): SideView | null => {
    if (!p) return null;
    const mine = seat === you;
    const faceDown = !mine && s.phase === "setup";
    const hand = mine || p.showHand ? p.hand : null;
    const deckCards = mine && p.searching ? [...p.deck].sort((a, b) => s.defs[s.cards[a].def].name.localeCompare(s.defs[s.cards[b].def].name) || a - b) : null;
    const slots = Object.fromEntries(SLOTS.map((k) => {
      const x = p.slots[k];
      return [k, faceDown && x.cards.length ? { cards: [], damage: 0, marks: [], hidden: true } : { ...x, hidden: false }];
    })) as Record<SlotId, SlotView>;
    for (const c of [...(hand ?? []), ...(deckCards ?? []), ...p.discard, ...SLOTS.flatMap((k) => slots[k].cards)]) seen.add(c);
    return {
      name: p.name, deckTitle: p.deckTitle, sleeve: p.sleeve, deck: p.deck.length, hand, handCount: p.hand.length,
      prizes: p.prizes.map((c) => c !== null), discard: p.discard, slots, ready: p.ready, searching: p.searching, showHand: p.showHand, used: p.used, deckCards,
    };
  };
  const sides = [side(s.sides[0], 0)!, side(s.sides[1], 1)] as TableView["sides"];
  if (s.stadium !== null) seen.add(s.stadium);
  return {
    code: s.code, solo: s.solo, phase: s.phase, you, turn: s.turn, turnNo: s.turnNo, first: s.first, winner: s.winner, stadium: s.stadium, coin: s.coin, log: s.log,
    cards: Object.fromEntries([...seen].map((c) => [c, { ...s.defs[s.cards[c].def], owner: s.cards[c].owner }])), sides,
    fx: s.fx ?? [], wins: s.wins ?? [0, 0], todo: s.todo ?? null, ending: Boolean(s.ending), ranked: isRanked(s), attacks: attacksOf(s, you),
  };
}

function attacksOf(s: State, you: Seat): AttackView[] {
  const x = s.sides[you]?.slots.active;
  if (s.phase !== "play" || !x?.cards.length) return [];
  return (defOf(s, topOf(s, x)).attacks ?? []).map((a, i) => { const steps = readEffect(a.text); return { ...a, i, why: whyNot(s, you, a), asks: asks(a, steps), aims: aims(steps) }; });
}

/* ------------------------------------------------------------------ input from the network */

const isSeat = (v: unknown): v is Seat => v === 0 || v === 1;
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isSlotId = (v: unknown): v is SlotId => (SLOTS as unknown[]).includes(v);
const isTarget = (v: unknown): v is Target => isSlotId(v) || v === "hand" || v === "deck" || v === "discard" || v === "stadium";

export function parseAction(x: unknown): Action | null {
  if (!x || typeof x !== "object") return null;
  const a = x as Record<string, unknown>;
  switch (a.t) {
    case "draw": case "shuffle": case "coin": case "mulligan": case "ready": case "pass": case "concede": case "again": return { t: a.t };
    case "search": case "show": return { t: a.t, on: a.on === true };
    case "move": return isInt(a.c, 0, 999) && isTarget(a.to) ? { t: "move", c: a.c, to: a.to, bottom: a.bottom === true, use: a.use === true } : null;
    case "stack": return isSlotId(a.from) && isTarget(a.to) ? { t: "stack", from: a.from, to: a.to } : null;
    case "attack": return isInt(a.i, 0, 5) && (a.at === undefined || isSlotId(a.at)) && (a.extra === undefined || isInt(a.extra, -600, 600)) ? { t: "attack", i: a.i, ...(a.at ? { at: a.at } : {}), ...(a.extra !== undefined ? { extra: a.extra } : {}) } : null;
    case "prize": return isInt(a.i, 0, 5) ? { t: "prize", i: a.i } : null;
    case "damage": return isSeat(a.seat) && isSlotId(a.slot) && isInt(a.by, -990, 990) ? { t: "damage", seat: a.seat, slot: a.slot, by: a.by } : null;
    case "mark": return isSeat(a.seat) && isSlotId(a.slot) && (MARKS as readonly unknown[]).includes(a.mark) ? { t: "mark", seat: a.seat, slot: a.slot, mark: a.mark as Mark } : null;
    default: return null;
  }
}
