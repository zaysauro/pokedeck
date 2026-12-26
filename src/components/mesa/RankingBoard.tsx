"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/social/Avatar";
import type { Ranking } from "@/server/ranking";

const TABS = [["month", "Este mês"], ["all", "Geral"]] as const;

export function RankingBoard({ ranking, me }: { ranking: Ranking; me: string | null }) {
  const [tab, setTab] = useState<"month" | "all">("month");
  const rows = ranking[tab];
  return (
    <section aria-labelledby="ranking" className="mt-16 max-w-3xl border-t border-white/10 pt-8">
      <div className="flex flex-wrap items-center gap-4">
        <h2 id="ranking" className="display mr-auto text-4xl text-white">Ranking</h2>
        <div className="flex rounded-full bg-white/[.07] p-1">
          {TABS.map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`h-9 rounded-full px-4 text-sm transition ${tab === k ? "bg-white text-ink" : "text-white/70 hover:text-white"}`}>{label}</button>)}
        </div>
      </div>
      {rows.length ? (
        <ol className="mt-5">
          {rows.map((r) => (
            <li key={r.user_id} className={`flex items-center gap-3 border-b border-white/[.08] py-3 md:gap-4 ${r.user_id === me ? "-mx-3 rounded-2xl border-transparent bg-[var(--accent)]/15 px-3" : ""}`}>
              <b className={`w-8 shrink-0 text-center text-2xl tabular-nums ${r.place === 1 ? "text-gold" : "text-white/55"}`}>{r.place}</b>
              <Avatar dex={r.avatar_dex} size={40} />
              <Link href={`/u/${r.username}`} className="min-w-0 flex-1 truncate text-white hover:underline">{r.display_name || r.username}{r.user_id === me && <span className="text-white/60"> (você)</span>}</Link>
              <span className="shrink-0 text-right text-sm text-white/60"><b className="mr-1 text-xl tabular-nums text-white">{r.wins}</b>{r.wins === 1 ? "vitória" : "vitórias"}<span className="max-sm:hidden"> · {r.losses} {r.losses === 1 ? "derrota" : "derrotas"}</span></span>
            </li>
          ))}
        </ol>
      ) : <p className="mt-5 text-white/65">{tab === "month" ? "Ninguém venceu ainda neste mês. A primeira vitória pode ser sua." : "Ninguém venceu ainda. A primeira vitória pode ser sua."}</p>}
      <p className="mt-4 text-sm leading-relaxed text-white/55">Contam as partidas entre duas pessoas com conta, até 10 por dia contra o mesmo adversário. Treino sozinho não conta.</p>
    </section>
  );
}
