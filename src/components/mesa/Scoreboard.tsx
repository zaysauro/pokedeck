"use client";

import { Trophy } from "lucide-react";
import { SLOTS, type Seat, type TableView } from "@/lib/mesa/game";

/** The active Pokémon of a side, with the HP left. */
function active(v: TableView, seat: Seat) {
  const x = v.sides[seat]?.slots.active;
  if (!x?.cards.length) return null;
  const top = v.cards[x.cards.filter((c) => v.cards[c].cat === "P").at(-1) ?? x.cards[0]];
  const max = top.hp ? top.hp + x.cards.reduce((n, c) => n + (v.cards[c].hpPlus ?? 0), 0) : 0;
  return { name: top.name, max, left: Math.max(0, max - x.damage) };
}

function Player({ v, seat, right }: { v: TableView; seat: Seat; right?: boolean }) {
  const s = v.sides[seat];
  if (!s) return <div className="flex-1" />;
  const a = active(v, seat), k = a?.max ? a.left / a.max : 0;
  const inPlay = SLOTS.filter((x) => s.slots[x].cards.length || s.slots[x].hidden).length;
  const wins = v.records?.[seat];
  const taken = s.prizes.length ? s.prizes.filter((p) => !p).length : 0;
  return (
    <div className={`min-w-0 flex-1 ${right ? "text-right" : ""}`}>
      <p className={`flex items-center gap-1.5 text-[15px] font-medium leading-tight text-white ${right ? "flex-row-reverse" : ""}`}><span className="truncate">{seat === v.you ? "Você" : s.name}</span>{wins != null && <span role="img" aria-label={`${wins} vitórias no ranking`} className="flex shrink-0 items-center gap-0.5 text-[13px] tabular-nums text-gold"><Trophy size={12} />{wins}</span>}{v.phase === "play" && v.turn === seat && <span className="sr-only"> (na vez)</span>}</p>
      <div className={`mt-1 flex gap-[3px] ${right ? "justify-end" : ""}`} role="img" aria-label={`${taken} de 6 prêmios pegos`}>
        {Array.from({ length: 6 }, (_, i) => <span key={i} className={`h-[9px] w-[7px] rounded-[2px] transition-colors duration-500 ${i < taken ? "bg-[var(--accent)]" : "bg-white/20"}`} />)}
      </div>
      <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full transition-[width,background-color] delay-[450ms] duration-500" style={{ width: `${k * 100}%`, marginLeft: right ? "auto" : 0, background: k > 0.5 ? "#5fd36a" : k > 0.25 ? "#ffc53d" : "#ff4b33" }} />
      </div>
      <p className="mt-1 truncate text-xs leading-tight text-white/70">{a ? `${a.name}${a.max ? ` ${a.left}/${a.max}` : ""}` : inPlay ? "Sem Ativo" : " "}</p>
    </div>
  );
}

/** Prizes taken are the score of the match; `wins` counts the matches played at this table. */
export function Scoreboard({ view: v, status, note }: { view: TableView; status: string; note: string | null }) {
  const them = (1 - v.you) as Seat, score = (s: Seat) => v.sides[s]?.prizes.filter((p) => !p).length ?? 0;
  const mine = v.phase === "play" && v.turn === v.you;
  return (
    <section aria-label="Placar" className="pointer-events-auto w-full rounded-2xl bg-ink/85 px-4 pb-2.5 pt-2 backdrop-blur-xl md:w-[440px]">
      <div className="flex items-center gap-4">
        <Player v={v} seat={v.you} />
        <div className="shrink-0 text-center">
          <p className="display text-[40px] leading-none tabular-nums text-white" aria-label={`${score(v.you)} a ${score(them)}`}>{score(v.you)}<span className="mx-1.5 text-xl text-white/45">×</span>{score(them)}</p>
          {(v.wins[0] > 0 || v.wins[1] > 0) && <p className="mt-1 text-xs tabular-nums text-gold">Partidas {v.wins[v.you]} a {v.wins[them]}</p>}
        </div>
        <Player v={v} seat={them} right />
      </div>
      <p aria-live="polite" className={`mt-1.5 text-center text-[13px] ${mine ? "text-[var(--accent)]" : "text-white/75"}`}>{status}{note && <span className="text-gold"> · {note}</span>}</p>
    </section>
  );
}
