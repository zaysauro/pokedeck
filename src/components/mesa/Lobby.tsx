"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { loadSleeves } from "@/lib/vr/sleeve-store";
import { NO_SLEEVE } from "@/lib/vr/sleeves";
import { call, savedSeat, saveSeat, type SavedSeat } from "./api";
import type { PlayDeck } from "@/server/play-decks";
import { MatchStage } from "./MatchStage";

const field = "h-12 w-full rounded-2xl border border-white/15 bg-ink-2 px-4 text-[16px] text-white outline-none focus-visible:border-[var(--accent)]";
const primary = "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--on-accent)] transition hover:brightness-110 disabled:opacity-50";
const NAME = "pokedeck:mesa:nome";

function useSeat(decks: PlayDeck[], wanted?: string) {
  const [name, setName] = useState("");
  const [source, setSource] = useState(decks.some((d) => d.source === wanted && !d.short) ? wanted! : decks.find((d) => !d.short)!.source);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- only known in the browser
  useEffect(() => { try { setName(localStorage.getItem(NAME) ?? ""); } catch { /* no storage */ } }, []);
  const sit = async (what: string, url: string, extra: Record<string, unknown>) => {
    setBusy(what); setError(null);
    try {
      try { localStorage.setItem(NAME, name.trim()); } catch { /* no storage */ }
      const s = (await loadSleeves()).byDeck[source] ?? NO_SLEEVE;
      const r = await call<{ code: string; tokens: string[] }>(url, { name: name.trim(), source, sleeve: { id: s.id, holo: s.holo }, ...extra });
      const seat: SavedSeat = { tokens: r.tokens, source };
      saveSeat(r.code, seat);
      return { code: r.code, seat };
    } catch (e) { setError((e as Error).message); setBusy(null); return null; }
  };
  return { name, setName, source, setSource, busy, error, sit };
}

function Options({ decks }: { decks: PlayDeck[] }) {
  return [...new Set(decks.map((d) => d.group))].map((g) => (
    <optgroup key={g} label={g}>{decks.filter((d) => d.group === g).map((d) => <option key={d.source} value={d.source} disabled={d.short}>{d.label}{d.short ? ", incompleto" : ""}</option>)}</optgroup>
  ));
}

function Fields({ s, decks, signedIn }: { s: ReturnType<typeof useSeat>; decks: PlayDeck[]; signedIn: boolean }) {
  const edit = decks.find((d) => d.source === s.source)?.edit;
  const link = "inline-flex min-h-10 items-center gap-1.5 text-sm text-white/75 underline-offset-4 hover:text-white hover:underline";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm text-white/75">Seu nome na mesa
        <input value={s.name} onChange={(e) => s.setName(e.target.value)} maxLength={24} autoComplete="nickname" placeholder="Como te chamam" className={`${field} mt-2`} />
      </label>
      <div><label className="block text-sm text-white/75">Seu baralho
        <select value={s.source} onChange={(e) => s.setSource(e.target.value)} className={`${field} mt-2`}>
          <Options decks={decks} />
        </select>
      </label>
        <p className="mt-1.5 flex flex-wrap gap-x-5">
          <Link href={signedIn ? "/decks-tcg/novo" : "/entrar?next=/decks-tcg/novo"} className={link}><Plus size={15} /> Criar um deck</Link>
          {edit && <Link href={edit} className={link}><Pencil size={14} /> Editar este deck</Link>}
        </p>
      </div>
    </div>
  );
}

export function Lobby({ decks, wanted, signedIn }: { decks: PlayDeck[]; wanted?: string; signedIn: boolean }) {
  const router = useRouter();
  const s = useSeat(decks, wanted);
  const [code, setCode] = useState("");
  const [rival, setRival] = useState(decks.at(-1)!.source);
  const named = s.name.trim().length > 0;
  const open = async (what: string, extra = {}) => { const r = await s.sit(what, "/api/mesa", extra); if (r) router.push(`/mesa/${r.code}`); };
  return (
    <div className="mt-10 max-w-3xl">
      <Fields s={s} decks={decks} signedIn={signedIn} />
      {s.error && <p role="alert" className="mt-4 rounded-2xl bg-red-950/60 px-4 py-3 text-sm text-red-100">{s.error}</p>}
      <div className="mt-8 grid gap-x-10 gap-y-9 border-t border-white/10 pt-8 sm:grid-cols-2">
        <section>
          <h2 className="text-lg text-white">Jogar com alguém</h2>
          <p className="mb-4 mt-1 text-sm leading-relaxed text-white/60">Abra a mesa e mande o convite. Cada um joga de onde quiser: navegador, VR ou AR.</p>
          <button type="button" disabled={!named || Boolean(s.busy)} onClick={() => void open("new")} className={primary}>{s.busy === "new" && <Loader2 size={16} className="animate-spin" />} Abrir uma mesa</button>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) router.push(`/mesa/${code}`); }}>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6))} aria-label="Código da mesa" placeholder="Código" autoCapitalize="characters" autoComplete="off" className={`${field} rounded-full font-mono tracking-[.15em] placeholder:font-sans placeholder:tracking-normal`} />
            <button type="submit" disabled={code.length !== 6} className="h-12 shrink-0 rounded-full border border-white/20 px-5 text-sm text-white transition hover:border-white/50 disabled:opacity-40">Entrar</button>
          </form>
        </section>
        <section>
          <h2 className="text-lg text-white">Testar o deck sozinho</h2>
          <p className="mb-4 mt-1 text-sm leading-relaxed text-white/60">Você joga pelos dois lados e troca de cadeira quando quiser.</p>
          <label className="block text-sm text-white/75">Baralho adversário
            <select value={rival} onChange={(e) => setRival(e.target.value)} className={`${field} mt-2`}><Options decks={decks} /></select>
          </label>
          <button type="button" disabled={!named || Boolean(s.busy)} onClick={() => void open("solo", { solo: rival })} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-medium text-ink transition hover:bg-white/90 disabled:opacity-50">{s.busy === "solo" && <Loader2 size={16} className="animate-spin" />} Treinar</button>
        </section>
      </div>
    </div>
  );
}

/** /mesa/CODE: goes straight to the seat this browser already has, or offers the free one. */
export function Room({ code, decks, signedIn }: { code: string; decks: PlayDeck[]; signedIn: boolean }) {
  const s = useSeat(decks);
  const [seat, setSeat] = useState<SavedSeat | null | undefined>(undefined);
  const [info, setInfo] = useState<{ host: string; deck: string; full: boolean } | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  useEffect(() => {
    const mine = savedSeat(code);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the seat key is only in this browser
    setSeat(mine);
    if (!mine) call<{ host: string; deck: string; full: boolean }>(`/api/mesa/${code}`).then(setInfo).catch((e) => setLost(e.message));
  }, [code]);

  if (seat) return <MatchStage code={code} seat={seat} />;
  const blocked = lost ?? (info?.full ? "Esta mesa já tem dois jogadores." : null);
  return (
    <div className="mx-auto min-h-[70svh] max-w-2xl px-4 pb-24 pt-32 md:px-6">
      {seat === undefined || (!info && !lost) ? <p className="flex items-center gap-2 text-sm text-white/60"><Loader2 size={16} className="animate-spin" /> Procurando a mesa…</p> : blocked ? (
        <><h1 className="display text-5xl text-white">Não dá para sentar aqui</h1><p className="mt-4 text-white/70">{blocked}</p>
          <Link href="/mesa" className={`${primary} mt-6 !w-fit`}>Abrir outra mesa</Link></>
      ) : (
        <>
          <h1 className="display text-5xl text-white md:text-6xl">{info!.host} te chamou para jogar</h1>
          <p className="mb-8 mt-3 text-white/65">Do outro lado da mesa: {info!.deck}.</p>
          <Fields s={s} decks={decks} signedIn={signedIn} />
          {s.error && <p role="alert" className="mt-4 rounded-2xl bg-red-950/60 px-4 py-3 text-sm text-red-100">{s.error}</p>}
          <button type="button" disabled={!s.name.trim() || Boolean(s.busy)} onClick={async () => { const r = await s.sit("join", `/api/mesa/${code}`, { op: "join" }); if (r) setSeat(r.seat); }} className={`${primary} mt-6`}>{s.busy && <Loader2 size={16} className="animate-spin" />} Sentar à mesa</button>
        </>
      )}
    </div>
  );
}
