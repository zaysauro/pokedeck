import assert from "node:assert/strict";
import { test } from "node:test";
import { act, isRanked, MIN_DECK, MoveError, newTable, parseAction, sit, SLOTS, viewFor, type Action, type CardDef, type Rng, type Seat, type State } from "../src/lib/mesa/game";

/** Repeatable random numbers, so a failure can be replayed. */
function seeded(seed: number): Rng {
  let x = seed >>> 0;
  return (n) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 2 ** 32) * n); };
}
const mon = (name: string, more: Partial<CardDef> = {}): CardDef => ({
  id: name, name, image: null, rarity: null, cat: "P", kind: "Básico", hp: 60, types: ["Fogo"], worth: 1,
  attacks: [{ name: "Brasa", cost: ["Fogo"], damage: 30, mod: "", text: null }], ...more,
});
const fire: CardDef = { id: "e", name: "Energia Fogo", image: null, rarity: null, cat: "E", kind: null, hp: null, gives: ["Fogo"] };
const sleeve = { id: "x", holo: false };
const seatWith = (s: State, seat: Seat, rng: Rng, m = mon(`M${seat}`), user: string | null = null) =>
  sit(s, seat, { name: `J${seat}`, deckTitle: "D", sleeve, user, list: [{ def: m, n: 40 }, { def: fire, n: 20 }] }, rng);

/** A started match: player `s.turn` is on turn 1, each side has one Active and one Pokémon on the Bench. */
function started(seed = 1, mons: [CardDef?, CardDef?] = []) {
  const rng = seeded(seed), s = newTable("T", false);
  seatWith(s, 0, rng, mons[0]); seatWith(s, 1, rng, mons[1]);
  for (const p of [0, 1] as Seat[]) {
    for (const to of ["active", "bench0"] as const) act(s, p, { t: "move", c: inHand(s, p, "P"), to }, rng);
    act(s, p, { t: "ready" }, rng);
  }
  return { s, rng };
}
function inHand(s: State, p: Seat, cat: string) {
  const c = s.sides[p]!.hand.find((k) => s.defs[s.cards[k].def].cat === cat);
  if (c !== undefined) return c;
  const side = s.sides[p]!, at = side.deck.findIndex((k) => s.defs[s.cards[k].def].cat === cat);
  side.hand.push(...side.deck.splice(at, 1)); // the test needs one: bring it from the deck
  return side.hand.at(-1)!;
}
const whole = (s: State, p: Seat) => {
  const x = s.sides[p]!;
  return [...x.deck, ...x.hand, ...x.prizes.filter((c) => c !== null), ...x.discard, ...SLOTS.flatMap((k) => x.slots[k].cards), ...(s.stadium !== null && s.cards[s.stadium].owner === p ? [s.stadium] : [])];
};

test("setup deals 7 cards, then 6 prizes, and the first player draws", () => {
  const { s } = started();
  assert.equal(s.phase, "play");
  for (const p of s.sides) assert.equal(p!.prizes.length, 6);
  assert.equal(s.sides[s.first]!.hand.length, s.sides[1 - s.first]!.hand.length + 1);
  assert.equal(MIN_DECK, 7 + 6 + 1);
});

test("the first player cannot attack on turn 1, and attacks need energy", () => {
  const { s, rng } = started();
  const one = s.turn, two = (1 - one) as Seat;
  act(s, one, { t: "move", c: inHand(s, one, "E"), to: "active" }, rng);
  assert.throws(() => act(s, one, { t: "attack", i: 0 }, rng), MoveError);
  act(s, one, { t: "pass" }, rng);
  assert.equal(s.turn, two);
  assert.throws(() => act(s, two, { t: "attack", i: 0 }, rng), /energia/);
  act(s, two, { t: "move", c: inHand(s, two, "E"), to: "active" }, rng);
  act(s, two, { t: "attack", i: 0 }, rng);
  assert.equal(s.sides[one]!.slots.active.damage, 30);
  assert.equal(s.turn, one, "the turn passes after an attack");
});

test("weakness doubles, a knockout gives a prize and the Bench steps in", () => {
  const weak = mon("Fraco", { hp: 60, weak: [{ type: "Fogo", by: 2 }] });
  const { s, rng } = started(3, [weak, weak]);
  act(s, s.turn, { t: "pass" }, rng);
  const me = s.turn, foe = (1 - me) as Seat;
  act(s, me, { t: "move", c: inHand(s, me, "E"), to: "active" }, rng);
  act(s, me, { t: "attack", i: 0 }, rng);
  assert.equal(s.sides[foe]!.discard.length, 1);
  assert.equal(s.sides[me]!.prizes.filter((c) => c !== null).length, 5);
  assert.equal(s.sides[foe]!.slots.active.cards.length, 1);
  assert.equal(s.sides[foe]!.slots.bench0.cards.length, 0);
  assert.equal(s.phase, "play");
});

test("losing the last Pokémon ends the match", () => {
  const { s, rng } = started(4);
  const me = s.turn, foe = (1 - me) as Seat;
  act(s, foe, { t: "stack", from: "bench0", to: "hand" }, rng);
  act(s, me, { t: "damage", seat: foe, slot: "active", by: 60 }, rng);
  assert.equal(s.phase, "over");
  assert.equal(s.winner, me);
  assert.deepEqual(s.wins?.[me], 1);
});

test("nobody moves a card of the other player", () => {
  const { s, rng } = started(5);
  const foe = (1 - s.turn) as Seat;
  assert.throws(() => act(s, s.turn, { t: "move", c: s.sides[foe]!.hand[0], to: "active" }, rng), /não é sua/);
});

test("what is hidden never leaves the server", () => {
  const { s, rng } = started(6);
  const check = (you: Seat) => {
    const v = viewFor(s, you), foe = s.sides[1 - you]!;
    assert.equal(v.sides[1 - you]!.hand, null);
    for (const c of [...foe.hand, ...foe.deck, ...s.sides[you]!.deck, ...foe.prizes, ...s.sides[you]!.prizes]) if (c !== null) assert.equal(v.cards[c], undefined);
    assert.equal("users" in v, false);
  };
  check(0); check(1);
  act(s, 0, { t: "show", on: true }, rng);
  assert.deepEqual(viewFor(s, 1).sides[0].hand, s.sides[0].hand);
});

test("Pokémon placed during setup stay face down for the opponent", () => {
  const rng = seeded(7), s = newTable("T", false);
  seatWith(s, 0, rng); seatWith(s, 1, rng);
  const c = inHand(s, 0, "P");
  act(s, 0, { t: "move", c, to: "active" }, rng);
  const v = viewFor(s, 1);
  assert.equal(v.sides[0].slots.active.hidden, true);
  assert.deepEqual(v.sides[0].slots.active.cards, []);
  assert.equal(v.cards[c], undefined);
});

test("only two different accounts count for the ranking", () => {
  const table = (a: string | null, b: string | null, solo = false) => { const rng = seeded(8), s = newTable("T", solo); seatWith(s, 0, rng, undefined, a); seatWith(s, 1, rng, undefined, b); return isRanked(s); };
  assert.equal(table("a", "b"), true);
  assert.equal(table("a", "a"), false);
  assert.equal(table("a", null), false);
  assert.equal(table("a", "b", true), false);
});

test("malformed input from the network is refused", () => {
  for (const x of [null, 1, "draw", {}, { t: "nope" }, { t: "move", c: -1, to: "hand" }, { t: "move", c: 1, to: "prizes" }, { t: "damage", seat: 2, slot: "active", by: 10 }, { t: "damage", seat: 0, slot: "active", by: 1e9 }, { t: "attack", i: 9 }, { t: "mark", seat: 0, slot: "active", mark: "Morto" }])
    assert.equal(parseAction(x), null);
  assert.deepEqual(parseAction({ t: "move", c: 3, to: "hand", evil: 1 }), { t: "move", c: 3, to: "hand", bottom: false, use: false });
});

test("random play never loses or duplicates a card", () => {
  for (let seed = 1; seed <= 150; seed++) {
    const { s, rng } = started(seed);
    const total = [whole(s, 0).length, whole(s, 1).length];
    for (let i = 0; i < 200; i++) {
      const p = rng(2) as Seat, slot = () => SLOTS[rng(SLOTS.length)], to = () => [...SLOTS, "hand", "deck", "discard", "stadium"][rng(10)];
      const raw: unknown = [
        { t: "draw" }, { t: "shuffle" }, { t: "coin" }, { t: "pass" }, { t: "again" }, { t: "search", on: rng(2) === 1 }, { t: "move", c: rng(s.cards.length), to: to() },
        { t: "move", c: s.sides[p]!.hand[0] ?? 0, to: to() }, { t: "stack", from: slot(), to: to() }, { t: "prize", i: rng(6) }, { t: "damage", seat: rng(2), slot: slot(), by: (rng(12) - 4) * 10 },
        { t: "mark", seat: rng(2), slot: slot(), mark: "Queimado" }, { t: "attack", i: 0 },
      ][rng(13)];
      try { act(s, p, parseAction(raw) as Action, rng); } catch (e) { if (!(e instanceof MoveError)) throw e; }
      for (const q of [0, 1] as Seat[]) {
        const all = whole(s, q);
        assert.equal(all.length, total[q], `seed ${seed}, move ${i}: ${JSON.stringify(raw)}`);
        assert.equal(new Set(all).size, all.length, `seed ${seed}, move ${i}: duplicated card`);
      }
    }
  }
});
