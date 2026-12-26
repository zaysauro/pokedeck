"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { RULES, type RulePage } from "@/lib/mesa/rules";

const OFFICIAL = "https://www.pokemon.com/br/pokemon-estampas-ilustradas/regras";

function Page({ page, n, side }: { page?: RulePage; n: number; side: "l" | "r" }) {
  return (
    <div className={`relative flex min-h-0 flex-1 flex-col bg-[#f2e9d8] px-6 py-6 text-[#1d1410] ${side === "l" ? "md:rounded-l-md md:shadow-[inset_-26px_0_30px_-26px_rgba(60,35,15,.55)]" : "hidden md:flex md:rounded-r-md md:shadow-[inset_26px_0_30px_-26px_rgba(60,35,15,.55)]"}`}>
      {page && (
        <>
          <h3 className="display text-3xl leading-tight">{page.title}</h3>
          <div className="mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto text-[14px] md:text-[13px] leading-relaxed [scrollbar-width:thin]">{page.lines.map((l) => <p key={l}>{l}</p>)}</div>
          <p className="mt-3 text-center text-xs text-[#6d5945]">{n}</p>
        </>
      )}
    </div>
  );
}

/** The rules as an open book: two pages on a wide screen, one on a phone. */
export function RulesBook({ onClose }: { onClose(): void }) {
  const [at, setAt] = useState(0);
  const [two, setTwo] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const m = matchMedia("(min-width: 768px)");
    const set = () => { setTwo(m.matches); if (m.matches) setAt((v) => v - (v % 2)); };
    set(); m.addEventListener("change", set); box.current?.focus();
    return () => m.removeEventListener("change", set);
  }, []);
  const step = two ? 2 : 1, last = at + step >= RULES.length;
  const go = (d: number) => setAt((v) => Math.min(Math.max(v + d * step, 0), RULES.length - 1));

  return (
    <div ref={box} role="dialog" aria-label="Livro de regras" tabIndex={-1}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); else if (e.key === "ArrowRight" && !last) go(1); else if (e.key === "ArrowLeft") go(-1); else return; e.stopPropagation(); }}
      className="absolute inset-x-3 bottom-3 top-16 z-30 m-auto flex max-h-[560px] flex-col md:inset-x-auto md:left-3 md:top-auto md:m-0 md:h-[430px] md:w-[min(640px,60vw)] rounded-xl bg-[#3a1c10] p-2.5 shadow-2xl outline-none md:p-3">
      <div className="flex min-h-0 flex-1"><Page page={RULES[at]} n={at + 1} side="l" /><Page page={RULES[at + 1]} n={at + 2} side="r" /></div>
      <div className="flex items-center gap-1 pt-2 text-[#f4e6cf]">
        <button type="button" disabled={at === 0} onClick={() => go(-1)} aria-label="Página anterior" className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/10 disabled:opacity-30"><ChevronLeft size={19} /></button>
        <button type="button" disabled={last} onClick={() => go(1)} aria-label="Próxima página" className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/10 disabled:opacity-30"><ChevronRight size={19} /></button>
        <a href={OFFICIAL} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1.5 text-xs underline-offset-4 hover:underline">Manual oficial <ExternalLink size={12} /></a>
        <button type="button" onClick={onClose} className="ml-auto flex h-11 items-center gap-2 rounded-full px-4 text-sm hover:bg-white/10"><X size={16} /> Fechar</button>
      </div>
    </div>
  );
}
