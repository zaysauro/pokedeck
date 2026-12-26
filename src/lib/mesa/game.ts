/**
 * The card table: zones, moves and what each player may see. Pure code, used by the server.
 *
 * It works like a real table: people move their own cards and read them; the table does the clerical
 * work (shuffle, deal, prizes, turn draw, counters) and refuses only what a table would make impossible,
 * such as touching someone else's hand. Card effects are resolved by the players.
 */
export type Seat = 0 | 1;
export type SlotId = "active" | "bench0" | "bench1" | "bench2" | "bench3" | "bench4";
export type Target = SlotId | "hand" | "deck" | "discard" | "stadium";
export const BENCH: SlotId[] = ["bench0", "bench1", "bench2", "bench3", "bench4"];
export const SLOTS: SlotId[] = ["active", ...BENCH];
export const MARKS = ["Envenenado", "Queimado", "Adormecido", "Confuso", "Paralisado"] as const;
export type Mark = (typeof MARKS)[number];

export interface CardDef {
  id: string; name: string; image: string | null; rarity: string | null;
  cat: "P" | "T" | "E";
  /** stage of a Pokémon, or the type of a trainer card */
  kind: string | null;
  hp: number | null;
}
export interface Slot { cards: number[]; damage: number; marks: Mark[] }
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
}

export type Action =
  | { t: "draw" } | { t: "shuffle" } | { t: "search"; on: boolean } | { t: "show"; on: boolean }
  | { t: "move"; c: number; to: Target; bottom?: boolean; use?: boolean }
  | { t: "stack"; from: SlotId; to: Target }
  | { t: "prize"; i: number }
  | { t: "damage"; seat: Seat; slot: SlotId; by: number }
  | { t: "mark"; seat: Seat; slot: SlotId; mark: Mark }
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

export interface Entrant { name: string; deckTitle: string; sleeve: TableSleeve; list: { def: CardDef; n: number }[] }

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
  s.sides[seat] = {
    name: e.name, deckTitle: e.deckTitle, sleeve: e.sleeve, deck: ids, hand: [], prizes: [], discard: [], slots: emptySlots(),
    ready: false, searching: false, showHand: false, used: { energy: false, supporter: false },
  };
  say(s, seat, `sentou à mesa com ${e.deckTitle}`);
  if (s.sides[0] && s.sides[1]) deal(s, rng);
}

function deal(s: State, rng: Rng) {
  s.phase = "setup"; s.turnNo = 0; s.winner = null; s.stadium = null; s.coin = null;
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
  s.phase = "over"; s.winner = winner;
  say(s, null, `${s.sides[winner]!.name} venceu: ${why}.`);
}

/** Pokémon first (base below, latest evolution last), then what is attached to them. */
export function split(cards: number[], cat: (c: number) => string) {
  return { mons: cards.filter((c) => cat(c) === "P"), attached: cards.filter((c) => cat(c) !== "P") };
}

export function act(s: State, seat: Seat, a: Action, rng: Rng) {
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
      if (me.searching) { me.searching = false; shuffle(me.deck, rng); }
      const next = (1 - seat) as Seat;
      for (const k of [seat, next]) if (!inPlay(s.sides[k]!)) return finish(s, (1 - k) as Seat, `${s.sides[k]!.name} ficou sem Pokémon em jogo`);
      for (const k of [seat, next]) {
        const x = s.sides[k]!.slots.active;
        if (x.marks.length) say(s, null, `Entre turnos: o Ativo de ${s.sides[k]!.name} está ${x.marks.join(" e ")}. Resolvam o efeito.`);
      }
      s.turn = next; s.turnNo++;
      say(s, null, `Turno de ${s.sides[next]!.name}.`);
      startTurn(s);
      return;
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
      if (x.damage !== before) say(s, seat, `${a.by > 0 ? "colocou" : "tirou"} ${Math.abs(x.damage - before)} de dano: ${nameOf(s, x)} está com ${x.damage}`);
      return;
    }
    case "mark": {
      playing();
      const x = s.sides[a.seat]!.slots[a.slot];
      if (!x.cards.length) no("Não há Pokémon nesse lugar.");
      const on = !x.marks.includes(a.mark);
      const turned = ["Adormecido", "Confuso", "Paralisado"]; // only one of these at a time
      x.marks = x.marks.filter((m) => m !== a.mark && !(on && turned.includes(a.mark) && turned.includes(m)));
      if (on) x.marks.push(a.mark);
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
      if (a.from === "active") from.marks = [];
      if (a.to === "active") other.marks = [];
      me.slots[a.to] = from; me.slots[a.from] = other;
      if (s.phase === "play") say(s, seat, a.to === "active" ? `colocou ${nameOf(s, from)} como Ativo` : a.from === "active" ? `recuou ${nameOf(s, from)}` : "reorganizou o Banco");
      return;
    }
    case "move": return move(s, seat, me, a);
  }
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
      if (evolved) x.marks = [];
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
export interface TableView {
  code: string; solo: boolean; phase: Phase; you: Seat; turn: Seat; turnNo: number; first: Seat; winner: Seat | null;
  stadium: number | null; coin: State["coin"]; log: LogLine[];
  cards: Record<number, CardDef & { owner: Seat }>;
  sides: [SideView, SideView | null];
}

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
  };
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
    case "prize": return isInt(a.i, 0, 5) ? { t: "prize", i: a.i } : null;
    case "damage": return isSeat(a.seat) && isSlotId(a.slot) && isInt(a.by, -990, 990) ? { t: "damage", seat: a.seat, slot: a.slot, by: a.by } : null;
    case "mark": return isSeat(a.seat) && isSlotId(a.slot) && (MARKS as readonly unknown[]).includes(a.mark) ? { t: "mark", seat: a.seat, slot: a.slot, mark: a.mark as Mark } : null;
    default: return null;
  }
}
