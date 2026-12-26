"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, BookOpen, CircleDollarSign, Eye, EyeOff, Flag, Glasses, Link2, Loader2, LogOut, ScanEye, Search, Shuffle, X } from "lucide-react";
import { MARKS, SLOTS, type Action, type CardDef, type Seat, type TableView } from "@/lib/mesa/game";
import { cardImage } from "@/lib/tcg/constants";
import { copyText } from "@/lib/download";
import { loadSleeves } from "@/lib/vr/sleeve-store";
import { NO_SLEEVE } from "@/lib/vr/sleeves";
import { toast } from "@/components/ui/Toast";
import type { MatchEngine, Ref } from "@/components/vr/engine/match";
import type { XrMode } from "@/components/vr/engine/engine";
import { useTable, type SavedSeat } from "./api";
import { gameFontReady } from "@/lib/mesa/font";
import { plain } from "@/lib/mesa/battle";
import { Attacks } from "./Attacks";
import { RulesBook } from "./RulesBook";
import { Scoreboard } from "./Scoreboard";

const btn = "flex h-10 items-center justify-center gap-2 rounded-full border border-white/15 bg-ink/75 px-3.5 text-[13px] text-white/90 backdrop-blur-xl transition hover:border-white/45 disabled:opacity-40";
const item = "min-h-10 rounded-xl bg-white/[.07] px-3 py-2 text-left text-[13px] leading-snug text-white/90 transition hover:bg-white/15 disabled:opacity-35";
const src = (c: { image: string | null }, q: "low" | "high") => cardImage(c.image, q);

function CardFace({ card, q = "low", className = "" }: { card: { name: string; image: string | null }; q?: "low" | "high"; className?: string }) {
  const url = src(card, q);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={card.name} draggable={false} className={`aspect-[63/88] w-full rounded-[4.5%] object-cover ${className}`} />
    : <span className={`grid aspect-[63/88] w-full place-items-center rounded-[4.5%] border border-white/20 bg-ink-2 p-2 text-center text-xs text-white/80 ${className}`}>{card.name}</span>;
}

export function MatchStage({ code, seat }: { code: string; seat: SavedSeat }) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<MatchEngine | null>(null);
  const [side, setSide] = useState(0);
  const [ready, setReady] = useState<"loading" | "ok" | "failed">("loading");
  const [support, setSupport] = useState<Record<XrMode, boolean> | null>(null);
  const [session, setSession] = useState<XrMode | null>(null);
  const [sel, setSel] = useState<Ref | null>(null);
  const [rules, setRules] = useState(false);
  const [zoom, setZoom] = useState<{ name: string; image: string | null } | null>(null);
  const [pile, setPile] = useState<Seat | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [sure, setSure] = useState(false);

  const live = useMemo(() => ({
    presence: () => engine.current?.presence() ?? null,
    onPresence: (p: number[] | null, away: boolean) => engine.current?.setPresence(p, away),
  }), []);
  const { view, act, offline, gone, away } = useTable(code, seat.tokens[side], live);
  const viewRef = useRef<TableView | null>(null);
  const actRef = useRef(act);
  useEffect(() => { actRef.current = act; }, [act]);

  useEffect(() => {
    let alive = true;
    Promise.all([import("@/components/vr/engine/match"), gameFontReady()]).then(async ([{ MatchEngine }]) => {
      if (!alive || !host.current) return;
      const e = new MatchEngine(host.current, { onSelect: (r) => { setSel(r); setSure(false); }, onAct: (a) => actRef.current(a), onSession: setSession });
      engine.current = e;
      if (process.env.NODE_ENV !== "production") (window as unknown as { __mesa?: MatchEngine }).__mesa = e;
      if (viewRef.current) e.setView(viewRef.current);
      setReady("ok");
      const s = await MatchEngine.supported();
      if (alive) setSupport(s);
    }).catch((err) => { console.error("[mesa]", err); if (alive) setReady("failed"); });
    return () => { alive = false; engine.current?.dispose(); engine.current = null; };
  }, []);

  useEffect(() => {
    viewRef.current = view;
    if (view) engine.current?.setView(view);
  }, [view]);
  const you = view?.you;
  useEffect(() => {
    if (ready !== "ok" || you !== 0 && you !== 1 || seat.tokens.length > 1) return;
    void loadSleeves().then((s) => engine.current?.setOwnSleeve(s.byDeck[seat.source] ?? NO_SLEEVE, s.custom));
  }, [ready, you, seat]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (zoom) setZoom(null); else if (pile !== null) setPile(null); else engine.current?.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom, pile]);

  // who has to put a new Pokémon in the Active spot before the match goes on
  const choosing = view?.phase === "play" ? ([0, 1] as Seat[]).find((k) => { const p = view.sides[k]!; return !p.slots.active.cards.length && SLOTS.some((x) => p.slots[x].cards.length); }) ?? null : null;
  // playing alone: take the seat of whoever has to act, once the blow has been shown
  const next = view?.solo && view.phase === "play" ? choosing ?? view.turn : null;
  useEffect(() => {
    if (next === null || next === side || you !== side) return;
    let t: ReturnType<typeof setTimeout>;
    const wait = () => { t = setTimeout(() => { if (engine.current?.busy) wait(); else { engine.current?.select(null); setSide(next); } }, 700); };
    wait();
    return () => clearTimeout(t);
  }, [next, side, you]);

  // the result is announced once the last card has fallen apart
  const over = view?.phase === "over";
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (!over) return;
    const t = setInterval(() => { if (!engine.current?.busy) { clearInterval(t); setTold(true); } }, 200);
    return () => { clearInterval(t); setTold(false); };
  }, [over]);

  if (gone) return <Shell><div className="grid h-full place-items-center p-6 text-center"><div><p className="text-white/80">{gone}</p><Link href="/mesa" className={`${btn} mx-auto mt-5 w-fit`}>Abrir outra mesa</Link></div></div></Shell>;

  const me = view?.sides[view.you], them = view?.sides[1 - view.you];
  const enter = (m: XrMode) => engine.current?.enter(m).catch((e) => { console.error("[mesa] session", e); toast("O headset não abriu a sessão. Confira a permissão de VR do navegador.", "warn"); });
  const invite = async () => toast((await copyText(`${location.origin}/mesa/${code}`)) ? "Convite copiado. Mande para o seu adversário." : "Não foi possível copiar.");
  const status = !view ? "Abrindo a mesa…" : view.phase === "waiting" ? "Esperando o adversário" : view.phase === "over" ? `${view.sides[view.winner!]!.name} venceu` : view.phase === "setup" ? "Preparação" : choosing !== null ? (choosing === view.you ? "Escolha o seu novo Ativo" : `${them?.name} escolhe o novo Ativo`) : view.turn === view.you ? (view.turnNo === 1 ? "Seu turno. Quem começa não ataca" : "Seu turno") : `Turno de ${them?.name}`;
  const send = (a: Action) => { act(a); engine.current?.select(null); };
  const hasBasic = me?.hand?.some((c) => view!.cards[c].cat === "P" && view!.cards[c].kind === "Básico");
  const deckOpen = me?.deckCards && !session;

  return (
    <Shell>
      <div ref={host} className="absolute inset-0 select-none" />
      {ready !== "ok" && <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-white/65">{ready === "loading" ? <span className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Preparando a mesa…</span> : "Este navegador não abriu a cena 3D. Verifique se a aceleração de hardware (WebGL) está ativada."}</p>}

      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start gap-2 p-3">
        <Link href="/mesa" aria-label="Sair da mesa" className={`${btn} pointer-events-auto w-10 !px-0`}><LogOut size={15} /></Link>
        <div className="order-last flex w-full justify-center md:absolute md:left-1/2 md:top-3 md:w-auto md:-translate-x-1/2">
          {view && view.phase !== "waiting" ? <Scoreboard view={view} status={status} note={offline ? "Sem conexão. Tentando de novo…" : away && !view.solo ? `${them?.name} está ausente` : null} />
            : <p aria-live="polite" className="rounded-2xl bg-ink/75 px-4 py-2 text-sm text-white backdrop-blur-xl">{status}</p>}
        </div>
        <div className="pointer-events-auto ml-auto flex flex-wrap justify-end gap-2">
          {view?.solo && <button type="button" onClick={() => { engine.current?.select(null); setSide((s) => 1 - s); }} className={btn}><ArrowLeftRight size={15} /> Trocar de lado</button>}
          {support?.["immersive-vr"] && <button type="button" onClick={() => void enter("immersive-vr")} className={`${btn} !border-transparent !bg-[var(--accent)] !text-[var(--on-accent)]`}><Glasses size={15} /> VR</button>}
          {support?.["immersive-ar"] && <button type="button" onClick={() => void enter("immersive-ar")} className={`${btn} !bg-white !text-ink`}><ScanEye size={15} /> AR</button>}
          <button type="button" aria-expanded={rules} onClick={() => setRules((v) => !v)} className={btn}><BookOpen size={15} /> Regras</button>
        </div>
      </header>

      {view?.phase === "waiting" && (
        <div className="absolute inset-0 z-10 grid place-items-center p-6">
          <div className="w-full max-w-sm rounded-3xl bg-ink/90 p-6 text-center backdrop-blur-xl">
            <p className="text-sm text-white/70">Código da mesa</p>
            <p className="mt-1 font-mono text-5xl tracking-[.12em] text-white">{code}</p>
            <p className="mt-3 text-sm leading-relaxed text-white/65">Seu adversário entra em {window.location.host}/mesa e digita o código, ou abre o convite.</p>
            <button type="button" onClick={() => void invite()} className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--on-accent)]"><Link2 size={16} /> Copiar convite</button>
          </div>
        </div>
      )}

      {/* what happened on the table */}
      {view && view.phase !== "waiting" && (
        <div className="pointer-events-none absolute left-3 top-[172px] z-10 w-[min(230px,58vw)] md:top-[62px]">
          <button type="button" onClick={() => setShowLog((v) => !v)} aria-expanded={showLog} className="pointer-events-auto w-full rounded-2xl bg-ink/65 px-3 py-2 text-left text-[12px] leading-snug text-white/75 backdrop-blur-xl hover:bg-ink/85">
            <span className={`block space-y-1 overflow-y-auto ${showLog ? "max-h-[42vh]" : ""}`}>
              {view.log.slice(showLog ? -60 : -2).reverse().map((l) => (
                <span key={l.n} className={`block ${l.by === null ? "text-gold" : ""}`} onClick={(e) => { if (l.card) { e.stopPropagation(); setZoom(l.card); } }}>
                  {l.by !== null && <b className="font-medium text-white">{view.sides[l.by]!.name} </b>}{l.text}
                </span>
              ))}
            </span>
          </button>
        </div>
      )}

      {/* selected card */}
      {view && me && sel && !session && !zoom && (
        <Panel view={view} sel={sel} send={send} act={act} onZoom={setZoom} onPile={(s) => { engine.current?.select(null); setPile(s); }} onClose={() => engine.current?.select(null)} />
      )}

      {/* turn controls */}
      {view && me && view.phase !== "waiting" && !session && (
        <div className={`absolute bottom-3 right-3 z-10 w-[min(210px,46vw)] flex-col items-stretch gap-2 md:w-[190px] ${sel ? "hidden md:flex" : "flex"} max-md:bottom-[27vh]`}>
          {view.phase === "play" && choosing === null && !view.todo && <Attacks view={view} act={(a) => { act(a); engine.current?.select(null); }} />}
          {view.phase === "play" && view.turn === view.you && <p className="rounded-xl bg-ink/65 px-3 py-1.5 text-[11px] leading-relaxed text-white/70 max-md:hidden">Energia: {me.used.energy ? "já ligou" : "disponível"}<br />Apoiador: {me.used.supporter ? "já usou" : "disponível"}</p>}
          <div className="grid grid-cols-4 gap-1.5">
            <button type="button" title="Jogar a moeda" aria-label="Jogar a moeda" onClick={() => act({ t: "coin" })} disabled={view.phase === "over"} className={`${btn} !px-0`}><CircleDollarSign size={16} /></button>
            <button type="button" title="Embaralhar" aria-label="Embaralhar o baralho" onClick={() => act({ t: "shuffle" })} disabled={view.phase === "over"} className={`${btn} !px-0`}><Shuffle size={15} /></button>
            <button type="button" title={me.showHand ? "Esconder a mão" : "Mostrar a mão ao adversário"} aria-label={me.showHand ? "Esconder a mão" : "Mostrar a mão ao adversário"} onClick={() => act({ t: "show", on: !me.showHand })} disabled={view.phase === "over"} className={`${btn} !px-0 ${me.showHand ? "!bg-white !text-ink" : ""}`}>{me.showHand ? <Eye size={16} /> : <EyeOff size={16} />}</button>
            <button type="button" title="Desistir" aria-label="Desistir da partida" onClick={() => { if (sure) { act({ t: "concede" }); setSure(false); } else { setSure(true); toast("Toque de novo na bandeira para desistir."); } }} disabled={view.phase === "over"} className={`${btn} !px-0 ${sure ? "!bg-red-600" : ""}`}><Flag size={15} /></button>
          </div>
          {view.phase === "setup" && !me.ready && !hasBasic && !SLOTS.some((k) => me.slots[k].cards.length) && <button type="button" onClick={() => act({ t: "mulligan" })} className={`${btn} h-11`}>Trocar mão</button>}
          <button type="button" onClick={() => act({ t: view.phase === "over" ? "again" : view.phase === "setup" ? "ready" : "pass" })}
            disabled={view.phase === "setup" ? me.ready || !me.slots.active.cards.length : view.phase === "play" && (view.turn !== view.you || choosing !== null)}
            className="h-12 rounded-full bg-[var(--accent)] px-5 text-sm font-medium text-[var(--on-accent)] transition hover:brightness-110 disabled:bg-white/15 disabled:text-white/55">
            {view.phase === "over" ? "Jogar de novo" : view.phase === "setup" ? (me.ready ? "Aguardando" : "Estou pronto") : "Passar turno"}
          </button>
        </div>
      )}
      {view && view.phase === "play" && !sel && !session && (choosing === view.you || (view.todo && view.turn === view.you)) && (
        <div role="status" className="pointer-events-none absolute inset-x-3 top-[166px] z-20 mx-auto w-fit max-w-[560px] rounded-2xl bg-ink/95 px-5 py-3 text-center text-[13px] leading-relaxed text-white/90 md:top-[69%]">
          {choosing === view.you ? "Arraste um Pokémon do Banco até o lugar ATIVO" : <><b className="font-medium text-gold">Falta resolver:</b> {view.todo} Depois, toque em Passar turno.</>}
        </div>
      )}
      {view && over && told && !session && (
        <div className="match-result pointer-events-none absolute inset-x-0 top-[30%] z-10 bg-[linear-gradient(transparent,rgb(11_11_13/.8)_22%,rgb(11_11_13/.8)_78%,transparent)] py-12 text-center">
          <p className="display text-6xl text-white [text-shadow:0_4px_30px_#000] md:text-8xl">{view.solo ? `${view.sides[view.winner!]!.name} venceu` : view.winner === view.you ? "Você venceu" : "Você perdeu"}</p>
          <p className="mt-3 text-lg text-white/85 [text-shadow:0_2px_12px_#000]">{view.log.filter((l) => l.by === null && / venceu: /.test(l.text)).at(-1)?.text.split(" venceu: ")[1]}</p>
          {!view.solo && <p className="mx-auto mt-2 max-w-md px-4 text-base text-gold [text-shadow:0_2px_12px_#000]">{!view.ranked ? "Esta partida não contou no ranking: os dois precisam entrar na conta." : view.winner === view.you && view.records?.[view.you] ? `${view.records[view.you]} ${view.records[view.you] === 1 ? "vitória" : "vitórias"} no ranking` : null}</p>}
        </div>
      )}
      {view?.phase === "setup" && me && !me.ready && !me.slots.active.cards.length && !sel && (
        <p className="pointer-events-none absolute inset-x-0 top-[71%] z-10 mx-auto w-fit max-w-[86vw] rounded-full bg-ink/85 px-4 py-2 text-center text-[13px] text-white/90">{hasBasic ? "Arraste um Pokémon Básico até o lugar ATIVO" : "Nenhum Pokémon Básico na mão: use Trocar mão"}</p>
      )}

      {/* deck search and discard piles */}
      {view && me && deckOpen && (
        <Grid title="Seu baralho" note="Ao fechar, ele é embaralhado." cards={me.deckCards!} view={view} onZoom={setZoom} onClose={() => act({ t: "search", on: false })}
          actions={(c, d) => [["Para a mão", () => act({ t: "move", c, to: "hand" })], ...(d.cat === "P" && d.kind === "Básico" ? [["Para o Banco", () => { const free = SLOTS.find((k) => k !== "active" && !me.slots[k].cards.length); if (free) act({ t: "move", c, to: free }); else toast("Seu Banco está cheio.", "warn"); }] as [string, () => void]] : []), ["Descartar", () => act({ t: "move", c, to: "discard" })]]} />
      )}
      {view && pile !== null && view.sides[pile] && !deckOpen && (
        <Grid title={pile === view.you ? "Seu descarte" : `Descarte de ${view.sides[pile]!.name}`} cards={[...view.sides[pile]!.discard].reverse()} view={view} onZoom={setZoom} onClose={() => setPile(null)}
          actions={(c) => (pile === view.you && view.phase === "play" ? [["Para a mão", () => act({ t: "move", c, to: "hand" })], ["Topo do baralho", () => act({ t: "move", c, to: "deck" })]] : [])} />
      )}

      {rules && <RulesBook onClose={() => setRules(false)} />}
      {zoom && (
        <button type="button" onClick={() => setZoom(null)} aria-label={`Fechar ${zoom.name}`} className="absolute inset-0 z-40 grid place-items-center bg-black/75 p-5">
          <span className="block h-[min(84vh,calc(92vw*1.397))] aspect-[63/88]"><CardFace card={zoom} q="high" className="h-full" /></span>
        </button>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const old = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = old; };
  }, []);
  return <section aria-label="Mesa de jogo" className="fixed inset-0 z-[80] overflow-hidden bg-[#0a0908]">{children}</section>;
}

function Grid({ title, note, cards, view, actions, onZoom, onClose }: {
  title: string; note?: string; cards: number[]; view: TableView; actions(c: number, d: CardDef): [string, () => void][]; onZoom(c: CardDef): void; onClose(): void;
}) {
  return (
    <div role="dialog" aria-label={title} className="absolute inset-0 z-20 flex flex-col bg-ink/95 p-4 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div><h2 className="display text-3xl text-white">{title}</h2><p className="mt-1 text-xs text-white/60">{cards.length} carta(s). {note}</p></div>
        <button type="button" onClick={onClose} className={btn}><X size={15} /> Fechar</button>
      </div>
      <div className="mt-4 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(112px,1fr))] content-start gap-x-3 gap-y-5 overflow-y-auto pb-6">
        {cards.map((c) => view.cards[c] && (
          <div key={c}>
            <button type="button" onClick={() => onZoom(view.cards[c])} aria-label={`Ver ${view.cards[c].name}`} className="block w-full"><CardFace card={view.cards[c]} /></button>
            <div className="mt-1.5 grid gap-1">{actions(c, view.cards[c]).map(([l, f]) => <button key={l} type="button" onClick={f} className="min-h-8 rounded-lg bg-white/10 px-2 text-xs text-white/90 hover:bg-white/20">{l}</button>)}</div>
          </div>
        ))}
        {!cards.length && <p className="col-span-full text-sm text-white/60">Nenhuma carta aqui.</p>}
      </div>
    </div>
  );
}

/** What can be done with the selected card. Everything here can also be done by dragging. */
function Panel({ view, sel, send, act, onZoom, onPile, onClose }: {
  view: TableView; sel: Ref; send(a: Action): void; act(a: Action): void; onZoom(c: CardDef): void; onPile(s: Seat): void; onClose(): void;
}) {
  const me = view.sides[view.you]!;
  const card = "c" in sel ? view.cards[sel.c] : null;
  const setup = view.phase === "setup", play = view.phase === "play";
  const free = SLOTS.find((k) => k !== "active" && !me.slots[k].cards.length);
  const mons = SLOTS.filter((k) => me.slots[k].cards.length);
  const top = (k: (typeof SLOTS)[number], s = me) => { const l = s.slots[k].cards.filter((c) => view.cards[c].cat === "P"); return view.cards[l.at(-1) ?? s.slots[k].cards[0]]; };
  const opts: [string, () => void, boolean?][] = [];
  let title = card?.name ?? "", extra: React.ReactNode = null;

  if (sel.kind === "hand" && card) {
    const c = sel.c;
    if (card.cat === "P" && card.kind === "Básico") {
      opts.push(["Colocar como Ativo", () => send({ t: "move", c, to: "active" }), me.slots.active.cards.length > 0], ["Colocar no Banco", () => free && send({ t: "move", c, to: free }), !free]);
    } else if (play && (card.cat === "P" || card.cat === "E" || card.kind === "Ferramenta")) {
      for (const k of mons) opts.push([`${card.cat === "P" ? "Evoluir" : "Ligar a"} ${top(k).name}${k === "active" ? " (Ativo)" : ` (Banco ${k.slice(-1).replace(/\d/, (d) => String(+d + 1))})`}`, () => send({ t: "move", c, to: k })]);
    } else if (play && card.kind === "Estádio") opts.push(["Colocar o Estádio", () => send({ t: "move", c, to: "stadium" })]);
    else if (play) {
      opts.push([`Usar ${card.kind ?? "carta"}`, () => send({ t: "move", c, to: "discard", use: true })]);
      if (/fóssil|fossil/i.test(card.name)) opts.push(["Colocar no Banco", () => free && send({ t: "move", c, to: free }), !free]);
    }
    if (play) opts.push(["Descartar", () => send({ t: "move", c, to: "discard" })], ["Topo do baralho", () => send({ t: "move", c, to: "deck" })], ["Fundo do baralho", () => send({ t: "move", c, to: "deck", bottom: true })]);
  } else if (sel.kind === "slot") {
    const s = view.sides[sel.seat]!, x = s.slots[sel.slot], mine = sel.seat === view.you, d = top(sel.slot, s);
    const attached = Boolean(card && card.cat !== "P" && x.cards.some((c) => view.cards[c].cat === "P"));
    if (attached && mine && play) {
      const c = (sel as { c: number }).c;
      opts.push(["Descartar esta carta", () => send({ t: "move", c, to: "discard" })], ["Devolver à mão", () => send({ t: "move", c, to: "hand" })]);
      for (const k of mons) if (k !== sel.slot) opts.push([`Mover para ${top(k).name}`, () => send({ t: "move", c, to: k })]);
    } else if (d) {
      title = d.name;
      if (mine && (play || (setup && !me.ready))) {
        if (sel.slot !== "active") opts.push([me.slots.active.cards.length ? "Trocar com o Ativo" : "Colocar como Ativo", () => send({ t: "stack", from: sel.slot, to: "active" })]);
        if (play) opts.push(["Nocauteado: descartar tudo", () => send({ t: "stack", from: sel.slot, to: "discard" })]);
        opts.push(["Devolver tudo à mão", () => send({ t: "stack", from: sel.slot, to: "hand" })]);
      }
      const max = d.hp ? d.hp + x.cards.reduce((n, c) => n + (view.cards[c].hpPlus ?? 0), 0) : 0;
      const rest = x.cards.filter((c) => view.cards[c].cat !== "P").map((c) => view.cards[c].name);
      const count = [...new Set(rest)].map((n) => { const k = rest.filter((r) => r === n).length; return k > 1 ? `${k}× ${n}` : n; });
      extra = play ? (
        <>
          <p className="mt-2 text-xs text-white/70">{count.length ? `Ligadas: ${count.join(", ")}` : "Nenhuma carta ligada"}</p>
          {(d.attacks ?? []).filter((a) => a.text).map((a) => <p key={a.name} className="mt-2 text-xs leading-relaxed text-white/75"><b className="font-medium text-white">{a.name}</b> {plain(a.text!)}</p>)}
          <p className="mt-3 text-xs text-white/60">Ajustar o dano à mão</p>
          <div className="mt-1.5 flex items-center gap-1.5">
            {[-10, 10, 50, 100].map((n) => <button key={n} type="button" aria-label={`${n > 0 ? "Somar" : "Tirar"} ${Math.abs(n)} de dano`} onClick={() => act({ t: "damage", seat: sel.seat, slot: sel.slot, by: n })} className="h-10 flex-1 rounded-xl bg-white/10 text-[13px] text-white hover:bg-white/20">{n > 0 ? `+${n}` : `−${-n}`}</button>)}
          </div>
          <p className="mt-1.5 text-xs text-white/70">Dano: <b className="text-white">{x.damage}</b>{max ? ` de ${max} PS` : ""}</p>
          {sel.slot === "active" && <div className="mt-3 flex flex-wrap gap-1.5">{MARKS.map((m) => <button key={m} type="button" aria-pressed={x.marks.includes(m)} onClick={() => act({ t: "mark", seat: sel.seat, slot: sel.slot, mark: m })} className={`h-8 rounded-full px-2.5 text-xs ${x.marks.includes(m) ? "bg-white text-ink" : "bg-white/10 text-white/85 hover:bg-white/20"}`}>{m}</button>)}</div>}
        </>
      ) : null;
    }
  } else if (sel.kind === "deck") {
    const mine = sel.seat === view.you, s = view.sides[sel.seat]!;
    title = mine ? "Seu baralho" : `Baralho de ${s.name}`;
    extra = <p className="mt-1 text-xs text-white/70">{s.deck} cartas</p>;
    if (mine && view.phase !== "over") { opts.push(["Comprar 1 carta", () => act({ t: "draw" })]); if (play) opts.push(["Procurar uma carta", () => send({ t: "search", on: true })]); opts.push(["Embaralhar", () => send({ t: "shuffle" })]); }
  } else if (sel.kind === "discard") {
    title = sel.seat === view.you ? "Seu descarte" : `Descarte de ${view.sides[sel.seat]!.name}`;
    extra = <p className="mt-1 text-xs text-white/70">{view.sides[sel.seat]!.discard.length} cartas</p>;
    opts.push(["Ver todas", () => onPile(sel.seat)]);
  } else if (sel.kind === "prize") {
    const mine = sel.seat === view.you;
    title = mine ? "Seus prêmios" : `Prêmios de ${view.sides[sel.seat]!.name}`;
    if (mine && play) opts.push(["Pegar este prêmio", () => send({ t: "prize", i: sel.i })]);
  } else if (sel.kind === "stadium" && card && view.cards[(sel as { c: number }).c].owner === view.you && play) {
    opts.push(["Descartar o Estádio", () => send({ t: "move", c: sel.c, to: "discard" })]);
  }

  const shown = sel.kind === "slot" && title && card?.name !== title ? top(sel.slot, view.sides[sel.seat]!) : card;
  return (
    <div role="dialog" aria-label={title} className="absolute right-3 z-10 w-[min(250px,72vw)] rounded-3xl border border-white/10 bg-ink/90 p-4 backdrop-blur-xl max-md:bottom-[26vh] md:bottom-[150px]">
      <div className="flex items-start gap-3">
        {shown && <button type="button" onClick={() => onZoom(shown)} aria-label={`Ver ${shown.name} de perto`} className="w-14 shrink-0"><CardFace card={shown} /></button>}
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug text-white">{title}</p>
          {shown && <button type="button" onClick={() => onZoom(shown)} className="mt-1 inline-flex min-h-8 items-center gap-1.5 text-xs text-[var(--accent)]"><Search size={12} /> Ver de perto</button>}
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/65 hover:bg-white/10"><X size={15} /></button>
      </div>
      {extra}
      {opts.length > 0 && <div className="mt-3 grid max-h-[34vh] gap-1.5 overflow-y-auto">{opts.map(([l, f, off]) => <button key={l} type="button" disabled={off} onClick={f} className={item}>{l}</button>)}</div>}
    </div>
  );
}
