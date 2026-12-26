"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, FlipHorizontal2, Glasses, Layers, Link2, Loader2, ScanEye, X } from "lucide-react";
import type { VrDeck, VrSource } from "@/lib/vr/types";
import { copyText } from "@/lib/download";
import { toast } from "@/components/ui/Toast";
import { loadSleeves, saveSleeves, type SavedSleeves } from "@/lib/vr/sleeve-store";
import { NO_SLEEVE, SLEEVES, type SleeveChoice } from "@/lib/vr/sleeves";
import { SleevePicker } from "./SleevePicker";
import type { CardTableEngine, XrMode } from "./engine/engine";

const pill = "flex h-11 items-center justify-center gap-2 rounded-full px-4 text-sm transition";
const ghost = `${pill} border border-white/15 bg-ink/70 text-white/85 backdrop-blur-xl hover:border-white/40 hover:text-white`;

/** Browser + headset card table. The WebGL engine is loaded on demand, only on this page. */
export function VrStage({ initial, sources }: { initial: VrDeck; sources: VrSource[] }) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<CardTableEngine | null>(null);
  const deckRef = useRef(initial);
  const [deck, setDeck] = useState(initial);
  const [ready, setReady] = useState<"loading" | "ok" | "failed">("loading");
  const [support, setSupport] = useState<Record<XrMode, boolean> | null>(null);
  const [session, setSession] = useState<XrMode | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const [sleeves, setSleeves] = useState<SavedSleeves>({ byDeck: {}, custom: null });
  const [picking, setPicking] = useState(false);
  const choice = sleeves.byDeck[deck.source] ?? NO_SLEEVE;

  useEffect(() => { void loadSleeves().then(setSleeves); }, []);
  useEffect(() => {
    if (ready !== "ok") return;
    engine.current?.setSleeve(choice, sleeves.custom).catch((e) => console.error("[vr] sleeve", e));
  }, [ready, choice, sleeves.custom]);

  const storeSleeves = useCallback((next: SavedSleeves) => { setSleeves(next); void saveSleeves(next); }, []);
  const choose = (c: SleeveChoice, custom = sleeves.custom) => {
    storeSleeves({ custom, byDeck: { ...sleeves.byDeck, [deck.source]: c } });
    // show the back, so the change is visible
    if (c.id !== "none") engine.current?.showBack();
  };
  const nextSleeve = () => {
    const ids = SLEEVES.filter((s) => s.id !== "custom" || sleeves.custom).map((s) => s.id);
    choose({ ...choice, id: ids[(ids.indexOf(choice.id) + 1) % ids.length] });
  };
  const sleeveRef = useRef(nextSleeve);
  useEffect(() => { sleeveRef.current = nextSleeve; });

  const load = useCallback(async (source: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/vr?source=${encodeURIComponent(source)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      deckRef.current = data;
      setDeck(data);
      engine.current?.setDeck(data);
      window.history.replaceState(null, "", `/vr?source=${encodeURIComponent(source)}`);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Não foi possível abrir este deck.", "warn");
    } finally {
      setBusy(false);
    }
  }, []);

  const nextDeck = useCallback(() => {
    if (sources.length < 2) return;
    const i = sources.findIndex((s) => s.source === deckRef.current.source);
    void load(sources[(i + 1) % sources.length].source);
  }, [load, sources]);
  const nextRef = useRef(nextDeck);
  useEffect(() => { nextRef.current = nextDeck; }, [nextDeck]);

  useEffect(() => {
    let live = true;
    const el = host.current!;
    import("./engine/engine").then(async ({ CardTableEngine }) => {
      if (!live) return;
      const e = new CardTableEngine(el, { onInspect: setIndex, onSession: setSession, onNextDeck: () => nextRef.current(), onNextSleeve: () => sleeveRef.current() });
      engine.current = e;
      if (process.env.NODE_ENV !== "production") (window as unknown as { __vr?: CardTableEngine }).__vr = e;
      e.setDeck(deckRef.current);
      setReady("ok");
      const s = await CardTableEngine.supported();
      if (live) setSupport(s);
    }).catch((err) => {
      console.error("[vr]", err);
      if (live) setReady("failed");
    });
    return () => { live = false; engine.current?.dispose(); engine.current = null; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey) return;
      const x = engine.current;
      if (!x) return;
      if (e.key === "ArrowRight") x.step(1);
      else if (e.key === "ArrowLeft") x.step(-1);
      else if (e.key === "Escape") x.inspect(null);
      else if (e.key.toLowerCase() === "f") x.flipInspected();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const enter = async (mode: XrMode) => {
    try {
      await engine.current?.enter(mode);
    } catch (e) {
      console.error("[vr] session", e);
      toast("O headset não abriu a sessão. Confira a permissão de VR do navegador e tente de novo.", "warn");
    }
  };

  const card = index === null ? null : deck.cards[index];
  const groups = [...new Set(sources.map((s) => s.group))];
  const listed = sources.some((s) => s.source === deck.source);
  const canXr = support && (support["immersive-vr"] || support["immersive-ar"]);

  return (
    <section aria-label={`Mesa 3D: ${deck.title}`} className="relative h-[88svh] min-h-[560px] overflow-hidden bg-[#0a0908] lg:h-[100svh]">
      <div ref={host} className="absolute inset-0" />

      <div className="pointer-events-none absolute inset-x-0 top-20 z-10 mx-auto flex max-w-[1440px] flex-wrap items-start justify-between gap-3 px-4 md:top-24 md:px-6">
        <div className={`transition-opacity duration-300 ${card ? "opacity-0 md:opacity-100" : ""}`}>
          <h1 className="display text-4xl text-white md:text-6xl">{deck.title}</h1>
          <p className="mt-2 text-xs text-white/60">{deck.subtitle}</p>
        </div>
        <div className="flex flex-col items-start gap-2 md:items-end">
        <div className="flex gap-2">
        <label className={`pointer-events-auto transition-opacity ${card ? "invisible opacity-0" : ""}`}>
          <span className="sr-only">Escolher deck</span>
          <select
            value={listed ? deck.source : ""}
            disabled={busy}
            onChange={(e) => void load(e.target.value)}
            className="h-11 max-w-[52vw] rounded-full border border-white/15 bg-ink/70 px-4 text-sm text-white outline-none backdrop-blur-xl focus-visible:border-[var(--accent)] disabled:opacity-60 [&_*]:bg-ink-2"
          >
            {!listed && <option value="">{deck.title}</option>}
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {sources.filter((s) => s.group === g).map((s) => <option key={s.source} value={s.source}>{s.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="button" aria-expanded={picking} disabled={ready !== "ok"} onClick={() => setPicking((v) => !v)} className={`${ghost} pointer-events-auto disabled:opacity-60`}><Layers size={15} /> Sleeve</button>
        </div>
        {picking && !session && (
          <SleevePicker deckTitle={deck.title} choice={choice} custom={sleeves.custom} onChoose={choose} onClose={() => setPicking(false)}
            onImage={(img) => choose({ ...choice, id: "custom" }, img)} />
        )}
        </div>
      </div>

      {ready !== "ok" && (
        <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-white/60">
          {ready === "loading" ? (
            <span className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Preparando a mesa…</span>
          ) : "Este navegador não conseguiu abrir a cena 3D. Verifique se a aceleração de hardware (WebGL) está ativada."}
        </p>
      )}

      <p className="sr-only" aria-live="polite">{card ? `Carta na mão: ${card.name}` : ""}</p>

      <div className={`absolute inset-x-0 bottom-24 flex-col items-center gap-3 px-4 lg:bottom-8 ${picking && !session ? "hidden md:flex" : "flex"}`}>
        {session ? (
          <button type="button" onClick={() => engine.current?.exit()} className={ghost}><X size={15} /> Sair do modo {session === "immersive-ar" ? "AR" : "VR"}</button>
        ) : card ? (
          <>
            <p className="max-w-full truncate rounded-full bg-ink/70 px-4 py-1.5 text-sm text-white backdrop-blur-xl">
              {card.name}{card.quantity > 1 && <span className="ml-2 font-mono text-xs text-white/60">{card.quantity}×</span>}
            </p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => engine.current?.step(-1)} aria-label="Carta anterior" className={`${ghost} w-11 !px-0`}><ChevronLeft size={17} /></button>
              <button type="button" onClick={() => engine.current?.flipInspected()} className={`${pill} bg-[var(--accent)] font-medium text-[var(--on-accent)] hover:brightness-110`}><FlipHorizontal2 size={15} /> Virar</button>
              <button type="button" onClick={() => engine.current?.step(1)} aria-label="Próxima carta" className={`${ghost} w-11 !px-0`}><ChevronRight size={17} /></button>
              <Link href={`/cards/${encodeURIComponent(card.id)}`} aria-label={`Abrir a página de ${card.name}`} className={`${ghost} w-11 !px-0`}><ExternalLink size={15} /></Link>
              <button type="button" onClick={() => engine.current?.inspect(null)} aria-label="Devolver à mesa" className={`${ghost} w-11 !px-0`}><X size={16} /></button>
            </div>
          </>
        ) : ready === "ok" ? (
          <>
            {canXr ? (
              <div className="flex flex-wrap justify-center gap-2">
                {support["immersive-vr"] && <button type="button" onClick={() => void enter("immersive-vr")} className={`${pill} h-12 bg-[var(--accent)] px-6 font-medium text-[var(--on-accent)] hover:brightness-110`}><Glasses size={17} /> Entrar em VR</button>}
                {support["immersive-ar"] && <button type="button" onClick={() => void enter("immersive-ar")} className={`${pill} h-12 bg-white px-6 font-medium text-ink hover:bg-white/90`}><ScanEye size={17} /> Ver na minha sala (AR)</button>}
              </div>
            ) : support ? (
              <button
                type="button"
                onClick={async () => toast((await copyText(window.location.href)) ? "Link copiado. Abra no navegador do headset." : "Não foi possível copiar o link.")}
                className={ghost}
              >
                <Link2 size={15} /> Copiar link para abrir no Meta Quest
              </button>
            ) : null}
            <p className="rounded-full bg-ink/60 px-3 py-1 text-xs text-white/65">Clique em uma carta para pegar · arraste para olhar em volta</p>
          </>
        ) : null}
      </div>
    </section>
  );
}
