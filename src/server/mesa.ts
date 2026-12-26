import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { getCardsByIds } from "@/services/tcgdex";
import { act, isRanked, MIN_DECK, MoveError, newTable, sit, viewFor, type Action, type CardDef, type Entrant, type Seat, type State, type TableSleeve, type TableView } from "@/lib/mesa/game";
import { battleInfo } from "@/lib/mesa/battle";
import { TRAINING_DECKS } from "@/lib/mesa/training";
import { AppError, tx, type Db } from "./db";
import { recordResult, winsOf } from "./ranking";
import { loadVrDeck } from "./vr";

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // nothing that reads like something else
const newCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
const newToken = () => randomBytes(24).toString("base64url");
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const rng = (n: number) => randomInt(n);

export interface SeatRequest { source: string; name: string; sleeve: TableSleeve }

async function entrant(viewer: string | null, r: SeatRequest): Promise<Entrant> {
  let title: string, list: { id: string; quantity: number }[];
  const training = TRAINING_DECKS.find((d) => d.source === r.source);
  if (training) {
    title = training.title;
    list = training.cards.map(([id, quantity]) => ({ id, quantity }));
  } else {
    if (!r.source.startsWith("deck:")) throw new AppError("INVALID_INPUT", "Escolha um deck para jogar.");
    const deck = await loadVrDeck(viewer, r.source);
    if (!deck) throw new AppError("NOT_FOUND", "Deck não encontrado.");
    title = deck.title; list = deck.cards;
  }
  const full = await getCardsByIds(list.map((c) => c.id));
  const byId = new Map(full.map((c) => [c.id, c]));
  const missing = list.filter((c) => !byId.has(c.id)).length;
  if (missing) throw new AppError("UNKNOWN", "O catálogo de cartas não respondeu por completo. Tente de novo em instantes.");
  let left = 60;
  const out: Entrant["list"] = [];
  for (const { id, quantity } of list) {
    const c = byId.get(id)!, n = Math.min(quantity, left);
    if (n <= 0) break;
    left -= n;
    const cat: CardDef["cat"] = c.category === "Energia" ? "E" : c.category === "Treinador" ? "T" : "P";
    out.push({ n, def: { id: c.id, name: c.name, image: c.image ?? null, rarity: c.rarity && c.rarity !== "None" ? c.rarity : null, cat, kind: (cat === "P" ? c.stage : c.trainerType) ?? null, hp: c.hp ?? null, ...battleInfo(c) } });
  }
  if (!out.some((x) => x.def.cat === "P" && x.def.kind === "Básico")) throw new AppError("INVALID_INPUT", "Este deck não tem nenhum Pokémon Básico, então não dá para começar uma partida com ele.");
  if (60 - left < MIN_DECK) throw new AppError("INVALID_INPUT", `Este deck tem poucas cartas. São precisas pelo menos ${MIN_DECK} para dar a mão e os prêmios.`);
  return { name: r.name, deckTitle: title, sleeve: r.sleeve, user: viewer, list: out };
}

export async function createTable(viewer: string | null, r: SeatRequest, soloSource: string | null) {
  const [a, b] = await Promise.all([entrant(viewer, r), soloSource ? entrant(viewer, { ...r, source: soloSource, name: `${r.name} (lado B)`, sleeve: { id: "none", holo: false } }) : null]);
  const code = newCode(), tokens = b ? [newToken(), newToken()] : [newToken()];
  const s = newTable(code, Boolean(b));
  sit(s, 0, a, rng);
  if (b) sit(s, 1, b, rng);
  await tx(viewer, (db) => db.query("select app.mesa_create($1, $2, $3, $4)", [code, JSON.stringify(s), hash(tokens[0]), tokens[1] ? hash(tokens[1]) : null]));
  return { code, tokens };
}

interface Locked { rev: number; state: State; hash0: string; hash1: string | null }
async function lock(db: Db, code: string): Promise<Locked> {
  const r = await db.query("select * from app.mesa_lock($1)", [code]);
  if (!r.rowCount) throw new AppError("NOT_FOUND", "Esta mesa não existe ou já foi desfeita.");
  return r.rows[0];
}

export async function joinTable(viewer: string | null, code: string, r: SeatRequest) {
  const e = await entrant(viewer, r);
  const token = newToken();
  await tx(viewer, async (db) => {
    const t = await lock(db, code);
    if (t.hash1) throw new AppError("NOT_ALLOWED", "Esta mesa já tem dois jogadores.");
    sit(t.state, 1, e, rng);
    await db.query("select app.mesa_save($1, $2, $3)", [code, JSON.stringify(t.state), hash(token)]);
  });
  return { code, tokens: [token] };
}

export async function describeTable(code: string) {
  return tx(null, async (db) => {
    const t = await lock(db, code);
    return { host: t.state.sides[0].name, deck: t.state.sides[0].deckTitle, full: Boolean(t.hash1) };
  });
}

export interface SyncResult { rev: number; view: TableView | null; presence: unknown; away: number | null; error?: string }

export async function syncTable(code: string, token: string, rev: number, presence: unknown, actions: Action[]): Promise<SyncResult> {
  const h = hash(token);
  const out = await tx(null, async (db) => {
    let error: string | undefined;
    if (actions.length) {
      const t = await lock(db, code);
      const seat: Seat | null = t.hash0 === h ? 0 : t.hash1 === h ? 1 : null;
      if (seat === null) throw new AppError("NOT_ALLOWED", "Você não está sentado nesta mesa.");
      let done = 0;
      try {
        for (const a of actions) { act(t.state, seat, a, rng); done++; }
      } catch (e) {
        if (!(e instanceof MoveError)) throw e;
        error = e.message; // moves are checked before they change anything, so earlier ones still count
      }
      if (done) await db.query("select app.mesa_save($1, $2, null)", [code, JSON.stringify(t.state)]);
    }
    const r = await db.query("select * from app.mesa_poll($1, $2, $3, $4)", [code, h, rev, presence ? JSON.stringify(presence) : null]);
    if (!r.rowCount) throw new AppError("NOT_FOUND", "Esta mesa não existe mais, ou este aparelho não está sentado nela.");
    const p = r.rows[0];
    return { rev: p.rev, state: p.state as State | null, seat: p.seat as Seat, presence: p.other_presence as unknown, away: p.other_seconds as number | null, error };
  });
  const { state, seat, ...rest } = out;
  if (!state) return { ...rest, view: null };
  const view = viewFor(state, seat);
  // apart from the move itself: a problem with the ranking must never stop a match
  if (!state.solo) try {
    if (state.phase === "over" && isRanked(state)) await recordResult(code);
    view.records = await winsOf(state.users ?? [null, null]);
  } catch (e) { console.error("[mesa] ranking", e); }
  return { ...rest, view };
}
