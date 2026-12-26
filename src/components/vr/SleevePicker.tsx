"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { drawSleeve, prepareImage, SLEEVES, type SleeveChoice, type SleeveId } from "@/lib/vr/sleeves";
import { toast } from "@/components/ui/Toast";

function Thumb({ id, custom }: { id: SleeveId; custom: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void drawSleeve(ref.current, id, custom).catch(() => {});
  }, [id, custom]);
  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />;
}

interface Props {
  deckTitle: string;
  choice: SleeveChoice;
  custom: string | null;
  onChoose(choice: SleeveChoice): void;
  /** a new picture was prepared; it is also put on the current deck */
  onImage(image: string): void;
  onClose(): void;
}

export function SleevePicker({ deckTitle, choice, custom, onChoose, onImage, onClose }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      onImage(await prepareImage(f));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível usar esta imagem.", "warn");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };

  return (
    <div role="dialog" aria-label="Escolher sleeve" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
      className="pointer-events-auto w-[min(340px,calc(100vw-2rem))] rounded-3xl border border-white/15 bg-ink/90 p-4 backdrop-blur-xl">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm text-white">Sleeve deste deck<span className="block truncate text-xs text-white/60">{deckTitle}</span></p>
        <button type="button" autoFocus onClick={onClose} aria-label="Fechar sleeves" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"><X size={16} /></button>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-x-3 gap-y-3">
        {SLEEVES.filter((s) => s.id !== "custom" || custom).map((s) => {
          const on = s.id === choice.id;
          return (
            <button key={s.id} type="button" aria-pressed={on} onClick={() => onChoose({ ...choice, id: s.id })} className="group text-center">
              <span className={`relative block aspect-[63/88] overflow-hidden rounded-md outline outline-2 outline-offset-2 transition ${on ? "outline-[var(--accent)]" : "outline-transparent group-hover:outline-white/40"}`}>
                {s.id === "none"
                  ? <span className="absolute inset-0 grid place-items-center rounded-md border border-dashed border-white/30 text-white/50"><X size={16} /></span>
                  : <Thumb id={s.id} custom={s.id === "custom" ? custom : null} />}
              </span>
              <span className={`mt-2 block text-[11px] leading-tight ${on ? "text-white" : "text-white/65"}`}>{s.label}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" aria-pressed={choice.holo} disabled={choice.id === "none"} onClick={() => onChoose({ ...choice, holo: !choice.holo })}
          className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-full border text-xs transition disabled:opacity-40 ${choice.holo && choice.id !== "none" ? "border-transparent bg-white text-ink" : "border-white/20 text-white/80 hover:border-white/50"}`}>
          <Sparkles size={14} /> Holográfico
        </button>
        <button type="button" disabled={busy} onClick={() => file.current?.click()} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-white/20 text-xs text-white/80 transition hover:border-white/50 disabled:opacity-60">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} {custom ? "Trocar imagem" : "Sua imagem"}
        </button>
        <input ref={file} type="file" accept="image/*" aria-label="Enviar imagem do sleeve" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-white/55">A imagem e as escolhas ficam só neste navegador. No Quest, escolha de novo por lá.</p>
    </div>
  );
}
