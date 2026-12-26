/**
 * Reads what is printed on a card (attacks, costs, common effect sentences) into plain data the table
 * can apply by itself. Whatever it does not understand is kept as text, for the players to resolve:
 * a wrong guess would be worse than asking.
 */
import type { Mark } from "./game";
import type { TcgCard } from "@/lib/tcg/types";

export interface Attack { name: string; cost: string[]; damage: number; mod: "" | "+" | "×" | "-"; text: string | null }
export interface BattleInfo {
  types?: string[]; attacks?: Attack[];
  weak?: { type: string; by: number }[]; resist?: { type: string; by: number }[];
  /** prizes the opponent takes when this Pokémon is knocked out */
  worth?: number;
  /** what an energy card provides; "*" stands for any type */
  gives?: string[];
  /** HP of an item played as a Pokémon */
  hp?: number | null;
  /** extra HP a tool gives to the Pokémon wearing it */
  hpPlus?: number;
}

const LETTER: Record<string, string> = { G: "Planta", R: "Fogo", W: "Água", L: "Elétrico", P: "Psíquico", F: "Lutador", D: "Sombrio", M: "Metal", C: "Incolor", N: "Dragão", Y: "Fada" };
const ENERGY_NAME: [RegExp, string][] = [
  [/fogo|\bfire\b/i, "Fogo"], [/água|\bwater\b/i, "Água"], [/raios|elétric|\blightning\b/i, "Elétrico"], [/psíqui|\bpsychic\b/i, "Psíquico"], [/\bluta\b|lutador|\bfighting\b/i, "Lutador"],
  [/metal/i, "Metal"], [/grama|planta|\bgrass\b/i, "Planta"], [/escuridão|noturna|\bdarkness\b/i, "Sombrio"], [/fada|\bfairy\b/i, "Fada"],
];

/** The part of a catalogue card that matters in a battle. */
export function battleInfo(c: TcgCard): BattleInfo {
  const num = (v: string | undefined, d: number) => Number(/\d+/.exec(v ?? "")?.[0] ?? d);
  if (c.category === "Energia") {
    const t = c.effect ?? "";
    const first = /fornece\S*[^.]*/i.exec(t)?.[0] ?? "";
    const letters = [...first.matchAll(/\{([A-Z])\}/g)].map((m) => LETTER[m[1]]).filter(Boolean);
    const many = Number(/fornece\S*\s+(?:apenas\s+)?(\d) Energias/i.exec(first)?.[1] ?? 1);
    if (/todo tipo de energia|todos os tipos de energia/i.test(t) && !letters.length) return { gives: ["*"] };
    if (letters.length) return { gives: letters.length > 1 && /\bou\b/.test(t) ? ["*"] : many > letters.length ? Array(many).fill(letters[0]) : letters };
    if (/dupla/i.test(c.name)) return { gives: ["Incolor", "Incolor"] };
    const n = ENERGY_NAME.find(([r]) => r.test(c.name));
    return { gives: [n ? n[1] : "*"] };
  }
  if (c.category === "Treinador") {
    const plus = c.trainerType === "Ferramenta" ? /recebe (?:\+\s?)?(\d+) PS|\+\s?(\d+) PS/i.exec(c.effect ?? "") : null;
    const alone = /como se fosse um Pokémon.*?(?:PS (\d+)|(\d+) PS)/i.exec(c.effect ?? "");
    if (alone) return { hp: Number(alone[1] ?? alone[2]) };
    return plus ? { hpPlus: Number(plus[1] ?? plus[2]) } : {};
  }
  return {
    types: c.types ?? [],
    attacks: (c.attacks ?? []).map((a) => {
      const d = String(a.damage ?? "");
      return { name: a.name, cost: a.cost ?? [], damage: num(d, 0), mod: /\+/.test(d) ? "+" : /[×x]/i.test(d) ? "×" : /-/.test(d) ? "-" : "", text: a.effect ?? null };
    }),
    weak: (c.weaknesses ?? []).map((w) => ({ type: w.type, by: num(w.value, 2) })),
    resist: (c.resistances ?? []).map((r) => ({ type: r.type, by: num(r.value, 30) })),
    worth: /VMAX/.test(`${c.stage} ${c.name}`) || (/^Mega /i.test(c.name) && /\bex$/.test(c.name)) ? 3 : /^(ex|EX|GX|V)$/.test(c.suffix ?? "") || /( |-)(ex|EX|GX|V|V-ASTRO|VSTAR)$/.test(c.name) || /V-ASTRO|VSTAR/.test(c.stage ?? "") ? 2 : 1,
  };
}

/** Can these energies pay for that cost? Typed ones first, then anything fills the colourless part. */
export function canPay(cost: string[], energies: string[]) {
  const left = [...energies];
  for (const t of cost) {
    if (t === "Incolor") continue;
    const at = left.includes(t) ? left.indexOf(t) : left.indexOf("*");
    if (at < 0) return false;
    left.splice(at, 1);
  }
  return left.length >= cost.filter((t) => t === "Incolor").length;
}

/* ------------------------------------------------------------------ effect sentences */

export type Per = "heads" | "energySelf" | "energyFoe" | "hurtSelf" | "hurtFoe" | "prizesFoe" | "prizesMine" | "benchMine" | "benchFoe" | "benchAll" | "energyBoth";
export type Cond = { is: "heads" | "tails" | "allHeads" | "hurtSelf" | "hurtFoe" } | { is: "foeMark"; mark: Mark | null };
export type Step = { if?: Cond } & (
  | { k: "flip"; n: number; per?: Per; type?: string } | { k: "flipUntil" }
  | { k: "plus" | "base"; n: number; per?: Per; type?: string }
  | { k: "mark"; who: "foe" | "self" | "both"; marks: Mark[] }
  | { k: "recoil" | "heal" | "draw" | "mill"; n: number }
  | { k: "drop"; n: number; type?: string }
  | { k: "snipe"; n: number; at: "any" | "bench" | "allBench" | "all" }
  | { k: "fail" } | { k: "pierce"; weak: boolean; resist: boolean } | { k: "stun"; who: "self" | "foe" } | { k: "clean" }
  | { k: "dropFoe" } | { k: "noStadium" }
  | { k: "note" | "remind"; text: string }
);

const MARK_WORD: [RegExp, Mark][] = [[/envenenad/i, "Envenenado"], [/queimad/i, "Queimado"], [/adormecid/i, "Adormecido"], [/confus/i, "Confuso"], [/paralisad/i, "Paralisado"]];
const marksIn = (t: string) => MARK_WORD.filter(([r]) => r.test(t)).map(([, m]) => m);
const FOE = "(?:o )?Pokémon Ativo do seu oponente";
const count = (w: string) => (/^(uma?|a)$/i.test(w) ? 1 : Number(w));

function per(t: string): { per: Per; type?: string } | null {
  const type = LETTER[/\{([A-Z])\}/.exec(t)?.[1] ?? ""];
  if (/^cara$/i.test(t)) return { per: "heads" };
  if (/^(carta de )?Energia( \{[A-Z]\})? ligada a este Pokémon$/i.test(t)) return { per: "energySelf", type };
  if (/^(carta de )?Energia ligada ao Pokémon Ativo do seu oponente$/i.test(t)) return { per: "energyFoe" };
  if (/^Energia ligada a ambos os Pokémon Ativos$/i.test(t)) return { per: "energyBoth" };
  if (/^contador de dano n(este Pokémon|ele)$/i.test(t)) return { per: "hurtSelf" };
  if (/^contador de dano no Pokémon Ativo do seu oponente$/i.test(t)) return { per: "hurtFoe" };
  if (/^carta de Prêmio que seu oponente (já )?pegou$/i.test(t)) return { per: "prizesFoe" };
  if (/^carta de Prêmio que você (já )?pegou$/i.test(t)) return { per: "prizesMine" };
  if (/^(um )?(dos seus )?Pokémon no seu Banco$|^um dos seus Pokémon no Banco$/i.test(t)) return { per: "benchMine" };
  if (/^(um )?(dos )?Pokémon no Banco do seu oponente$/i.test(t)) return { per: "benchFoe" };
  if (/^Pokémon no Banco( \(.*\))?$/i.test(t)) return { per: "benchAll" };
  return null;
}

function condition(t: string): Cond | null {
  if (/^sair cara$/i.test(t)) return { is: "heads" };
  if (/^sair coroa$/i.test(t)) return { is: "tails" };
  if (/^(ambas|as duas|todas)( as moedas| elas)? s[aeí]+(ír|ir|r)em cara$|^sair cara em ambas$|^ambas forem cara$/i.test(t)) return { is: "allHeads" };
  if (/^este Pokémon (já )?tiver algum contador de dano( nele)?$/i.test(t)) return { is: "hurtSelf" };
  if (/^o Pokémon Ativo do seu oponente (já )?tiver algum contador de dano( nele)?$/i.test(t)) return { is: "hurtFoe" };
  if (/^o Pokémon Ativo do seu oponente (já )?estiver afetado por (uma|alguma) Condição Especial$/i.test(t)) return { is: "foeMark", mark: null };
  const m = /^o Pokémon Ativo do seu oponente (já )?estiver (\S+)$/i.exec(t);
  if (m) { const [mark] = marksIn(m[2]); if (mark) return { is: "foeMark", mark }; }
  return null;
}

/** One clause without its condition; null when it says something this table cannot do. */
function clause(raw: string): Step[] | null {
  const t = raw.trim().replace(/\.$/, "").replace(/ \((?:não aplique|antes de aplicar)[^)]*\)?$/i, "");
  let m: RegExpExecArray | null;
  if ((m = /^Jogue (\S+) moedas?$/i.exec(t))) return Number.isFinite(count(m[1])) ? [{ k: "flip", n: count(m[1]) }] : null;
  if ((m = /^Jogue (?:uma|1) moeda para cada (.+)$/i.exec(t))) { const p = per(m[1]); return p && p.per !== "heads" ? [{ k: "flip", n: 1, ...p }] : null; }
  if (/^Jogue (?:uma|1) moeda até sair coroa$/i.test(t)) return [{ k: "flipUntil" }];
  if ((m = /^este ataque causa(?:rá)? (\d+) pontos de dano a mais(?: para cada (.+))?$/i.exec(t))) {
    if (!m[2]) return [{ k: "plus", n: +m[1] }];
    const p = per(m[2]); return p ? [{ k: "plus", n: +m[1], ...p }] : null;
  }
  if ((m = /^este ataque causa(?:rá)? (\d+) pontos de dano (?:para|vezes) cada (.+)$/i.exec(t))) { const p = per(m[2]); return p ? [{ k: "base", n: +m[1], ...p }] : null; }
  if ((m = /^este ataque causa(?:rá)? (\d+) pontos de dano a menos para cada (.+)$/i.exec(t))) { const p = per(m[2]); return p ? [{ k: "plus", n: -m[1], ...p }] : null; }
  if (/^descarte (uma|1) Energia do Pokémon Ativo do seu oponente$/i.test(t)) return [{ k: "dropFoe" }];
  if (/^descarte um Estádio em jogo$/i.test(t)) return [{ k: "noStadium" }];
  if (/^este ataque não (faz|fará) nada$|^este ataque não causa(rá)? (nenhum )?dano$/i.test(t)) return [{ k: "fail" }];
  if ((m = new RegExp(`^(${FOE}|este Pokémon|ambos os Pokémon Ativos|ele) (?:agora )?(?:está|estará|estão|estarão|fica|ficará|ficarão) ((?:Envenenad|Queimad|Adormecid|Confus|Paralisad)[os]+(?:(?:,| e) (?:Envenenad|Queimad|Adormecid|Confus|Paralisad)[os]+)*)$`, "i").exec(t))) {
    if (/^ele$/i.test(m[1])) return null;
    return [{ k: "mark", who: /^este/i.test(m[1]) ? "self" : /^ambos/i.test(m[1]) ? "both" : "foe", marks: marksIn(m[2]) }];
  }
  if ((m = /^este Pokémon também causa(?:rá)? (\d+) pontos de dano a si mesmo$/i.exec(t))) return [{ k: "recoil", n: +m[1] }];
  if ((m = /^cure (\d+) pontos de dano deste Pokémon( e ele se recupera de todas as Condições Especiais)?$/i.exec(t))) return [{ k: "heal", n: +m[1] }, ...(m[2] ? [{ k: "clean" } as Step] : [])];
  if (/^este Pokémon se recupera de todas as Condições Especiais$/i.test(t)) return [{ k: "clean" }];
  if ((m = /^compre (uma|\d+) cartas?$/i.exec(t))) return [{ k: "draw", n: count(m[1]) }];
  if ((m = /^descarte (?:a carta|as (\d+) cartas) de cima do baralho do seu oponente$/i.exec(t))) return [{ k: "mill", n: Number(m[1] ?? 1) }];
  if ((m = /^descarte (uma|\d+|todas as) (?:cartas? de )?Energias?(?: \{([A-Z])\})? (?:ligadas? a este|deste) Pokémon$/i.exec(t))) return [{ k: "drop", n: /^todas/i.test(m[1]) ? 99 : count(m[1]), type: LETTER[m[2] ?? ""] }];
  if ((m = /^este ataque (?:também )?causa(?:rá)? (\d+) pontos de dano a (1|cada um) dos Pokémon (no Banco )?do seu oponente$/i.exec(t)))
    return [{ k: "snipe", n: +m[1], at: m[2] === "1" ? (m[3] ? "bench" : "any") : m[3] ? "allBench" : "all" }];
  if ((m = /^coloque (\d+) contador(?:es)? de dano em (1|cada um) dos Pokémon (no Banco )?do seu oponente$/i.exec(t)))
    return [{ k: "snipe", n: +m[1] * 10, at: m[2] === "1" ? (m[3] ? "bench" : "any") : m[3] ? "allBench" : "all" }];
  if ((m = /^o dano deste ataque não é afetado por (Fraqueza ou Resistência|Resistência|Fraqueza)$/i.exec(t))) return [{ k: "pierce", weak: /fraqueza/i.test(m[1]), resist: /resist/i.test(m[1]) }];
  if (/^durante o seu próximo turno, este Pokémon não poderá (atacar|usar ataques)$/i.test(t)) return [{ k: "stun", who: "self" }];
  if (/^durante o próximo turno do seu oponente, o Pokémon Defensor não poderá (atacar|usar ataques)$/i.test(t)) return [{ k: "stun", who: "foe" }];
  return null;
}

/** Card text with the energy codes written out. */
export const plain = (t: string) => t.replace(/\{([A-Z])\}/g, (x, k) => (LETTER[k] ? `de ${LETTER[k]}` : x));

/** Turns an attack's text into steps, sentence by sentence. */
export function readEffect(text: string | null): Step[] {
  if (!text) return [];
  const body = text.replace(/\s+/g, " ").replace(/\((?:Não aplique|Isto inclui|O seu oponente escolhe)[^)]*\)\.?/gi, "").trim();
  const out: Step[] = [];
  let lost: "note" | "remind" | null = null; // a sentence that leans on one we could not read cannot be trusted either
  for (const s of body.split(/(?<=\.)\s+/).filter((x) => x.trim())) {
    const c = /^Se (.+?), (.+)$/i.exec(s.replace(/\.$/, ""));
    let cond = c ? condition(c[1]) : null;
    // "heads" only means something after a coin of this very attack
    if (cond && ["heads", "tails", "allHeads"].includes(cond.is) && (lost || !out.some((x) => x.k === "flip" || x.k === "flipUntil"))) cond = null;
    const leans = lost && /^Em seguida|desta forma|àquele|aquele/i.test(s);
    let steps = c ? (cond ? clause(c[2]) : null) : leans ? null : clause(s);
    if (steps?.some((x) => "per" in x && x.per === "heads") && !out.some((x) => x.k === "flip" || x.k === "flipUntil")) steps = null;
    if (steps) { out.push(...steps.map((x) => (cond ? { ...x, if: cond } : x))); continue; }
    // what only matters on the next turn is a reminder; the rest has to be done before the turn ends
    const kind: "note" | "remind" = lost === "remind" && c ? "remind" : /^durante o (seu )?próximo turno/i.test(c && cond ? c[2] : s) ? "remind" : "note";
    lost = kind;
    out.push({ k: kind, text: plain(s.trim()), ...(cond ? { if: cond } : {}) });
  }
  return out;
}

/** The final number depends on something only the players can see: ask for it. */
export function asks(a: Attack, steps = readEffect(a.text)) {
  if (a.mod === "") return false;
  return !steps.some((s) => s.k === "plus" || s.k === "base") || steps.some((s) => s.k === "note" && /pontos de dano/i.test(s.text));
}
export const aims = (steps: Step[]) => { const s = steps.find((x) => x.k === "snipe" && (x.at === "any" || x.at === "bench")); return s && s.k === "snipe" ? (s.at as "any" | "bench") : null; };
