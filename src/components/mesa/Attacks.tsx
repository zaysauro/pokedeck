"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { SLOTS, type Action, type AttackView, type Seat, type SlotId, type TableView } from "@/lib/mesa/game";
import { plain } from "@/lib/mesa/battle";
import { EnergyCost } from "@/components/tcg/Energy";

// on phones: beside the turn controls, below the mat
const SPOT = "max-md:absolute max-md:bottom-0 max-md:right-full max-md:mr-2 max-md:w-[calc(54vw-32px)]";
const amount = (a: AttackView) => (a.damage || a.mod ? `${a.damage}${a.mod}` : "");

/** Attacks of your Active Pokémon. One tap is enough, unless the attack needs an answer first. */
export function Attacks({ view, act }: { view: TableView; act(a: Action): void }) {
  const [open, setOpen] = useState<{ i: number; turn: number } | null>(null);
  const [extra, setExtra] = useState(0);
  const foe = (1 - view.you) as Seat;
  const targets = SLOTS.filter((k) => view.sides[foe]?.slots[k].cards.length);
  const list = view.attacks, a = open && open.turn === view.turnNo ? list.find((x) => x.i === open.i && !x.why) : null;
  if (!list.length || view.turn !== view.you) return null;
  const from = (x: AttackView) => targets.filter((k) => x.aims === "any" || k !== "active");
  const go = (x: AttackView, at?: SlotId) => { act({ t: "attack", i: x.i, ...(at ? { at } : {}), ...(x.asks || extra ? { extra } : {}) }); setOpen(null); setExtra(0); };
  const start = (x: AttackView) => { if (x.asks || (x.aims && from(x).length > 1)) { setExtra(0); setOpen({ i: x.i, turn: view.turnNo }); } else go(x, x.aims ? from(x)[0] : undefined); };
  const top = (k: SlotId) => { const c = view.sides[foe]!.slots[k].cards; return view.cards[c.filter((n) => view.cards[n].cat === "P").at(-1) ?? c[0]]; };

  if (a) return (
    <div role="dialog" aria-label={a.name} className={`rounded-2xl bg-ink/95 p-3 backdrop-blur-xl ${SPOT}`}>
      <div className="flex items-start gap-2"><p className="flex-1 text-sm text-white">{a.name} {amount(a)}</p><button type="button" aria-label="Cancelar ataque" onClick={() => setOpen(null)} className="-mr-1 -mt-1 grid h-8 w-8 place-items-center rounded-full text-white/65 hover:bg-white/10"><X size={14} /></button></div>
      {a.text && <p className="mt-1 max-h-[16vh] overflow-y-auto text-xs leading-relaxed text-white/75">{plain(a.text)}</p>}
      {a.asks && (
        <div className="mt-2 flex items-center gap-1.5">
          <button type="button" aria-label="Tirar 10" onClick={() => setExtra((n) => Math.max(-300, n - 10))} className="h-9 w-10 rounded-xl bg-white/10 text-white hover:bg-white/20">−10</button>
          <p className="flex-1 text-center text-xs text-white/75">Dano extra<br /><b className="text-base tabular-nums text-white">{extra > 0 ? `+${extra}` : extra}</b></p>
          <button type="button" aria-label="Somar 10" onClick={() => setExtra((n) => Math.min(600, n + 10))} className="h-9 w-10 rounded-xl bg-white/10 text-white hover:bg-white/20">+10</button>
        </div>
      )}
      <div className="mt-2 grid gap-1.5">
        {a.aims && from(a).length > 1 ? (
          <><p className="text-xs text-white/75">Quem recebe?</p>{from(a).map((k) => <button key={k} type="button" onClick={() => go(a, k)} className="min-h-9 rounded-xl bg-white/10 px-3 text-left text-[13px] text-white hover:bg-white/20">{top(k).name}{k === "active" ? " (Ativo)" : ""}</button>)}</>
        ) : <button type="button" onClick={() => go(a, a.aims ? from(a)[0] : undefined)} className="h-10 rounded-full bg-[#d6351f] text-sm font-medium text-white hover:brightness-110">Atacar</button>}
      </div>
    </div>
  );
  return (
    <div className={`grid gap-1.5 ${SPOT}`}>
      {list.map((x) => (
        <button key={x.i} type="button" disabled={Boolean(x.why)} title={x.why ?? (x.text ? plain(x.text) : undefined)} onClick={() => start(x)}
          className="rounded-2xl bg-[#b92c19] px-3 py-2 text-left text-white transition hover:brightness-125 active:scale-[.98] disabled:bg-ink/80 disabled:text-white/60 disabled:hover:brightness-100">
          <span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[13px] font-medium">{x.name}</span><b className="text-base tabular-nums">{amount(x)}</b></span>
          <span className="mt-1 flex min-h-[14px] items-center gap-2"><EnergyCost cost={x.cost} size={14} />{x.why && <span className="truncate text-[11px]">{/^Falta energia/.test(x.why) ? "Falta energia" : x.why}</span>}</span>
        </button>
      ))}
    </div>
  );
}
