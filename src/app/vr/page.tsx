import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/server/auth";
import { listVrSources, loadVrDeck } from "@/server/vr";
import { DEFAULT_SOURCE } from "@/lib/vr/types";
import { VrStage } from "@/components/vr/VrStage";

export const metadata: Metadata = {
  title: "Cartas na mão — decks em 3D, VR e AR",
  description: "Pegue as cartas dos seus decks na mão com o Meta Quest, em VR ou na sua sala com AR, ou examine cada uma em 3D no navegador.",
  alternates: { canonical: "/vr" },
};
export const dynamic = "force-dynamic";

const GUIDE = [
  {
    title: "Meta Quest, com controles",
    items: [
      ["Pegar", "Gatilho ou botão lateral, encostando na carta ou apontando de longe."],
      ["Virar", "Gire o pulso, ou aperte A / X com a carta na mão."],
      ["Ampliar", "Analógico para cima com a carta na mão."],
      ["Leque", "A / X com a mão vazia. O analógico para os lados troca as cartas."],
    ],
  },
  {
    title: "Meta Quest, só com as mãos",
    items: [
      ["Pegar", "Faça uma pinça com o polegar e o indicador."],
      ["Passar", "Pince a carta com a outra mão para trocar de mão."],
      ["Leque", "Toque no botão laranja da mesa. As cartas vão para a mão livre."],
      ["Sleeve", "O botão Sleeve da mesa troca o protetor do deck."],
      ["Soltar", "Na mesa a carta deita. No ar, ela fica parada onde você deixou."],
    ],
  },
  {
    title: "No navegador",
    items: [
      ["Pegar", "Clique ou toque na carta."],
      ["Virar", "Arraste a carta, clique nela ou aperte F."],
      ["Ampliar", "Roda do mouse ou pinça na tela."],
      ["Sleeve", "Botão Sleeve no alto: escolha um modelo ou envie sua imagem."],
      ["Próxima", "Setas do teclado. Esc devolve à mesa."],
    ],
  },
];

export default async function VrPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const { source } = await searchParams;
  const viewer = (await getViewer())?.id ?? null;
  const [sources, wanted] = await Promise.all([
    listVrSources(viewer),
    loadVrDeck(viewer, (source ?? DEFAULT_SOURCE).slice(0, 80)).catch(() => null),
  ]);
  // an unknown, private or empty deck falls back to the showcase instead of an empty table
  const missing = Boolean(source) && !wanted?.cards.length;
  const deck = wanted?.cards.length ? wanted : await loadVrDeck(viewer, DEFAULT_SOURCE).catch(() => null);

  return (
    <>
      <VrStage initial={deck ?? { source: DEFAULT_SOURCE, title: "Mesa vazia", subtitle: "As cartas não carregaram agora. Atualize a página.", cards: [] }} sources={sources} />
      <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-16 md:px-6 md:pt-24">
        {missing && <p className="mb-10 rounded-2xl border border-white/10 bg-ink-2 px-5 py-4 text-sm text-white/70">O deck pedido não existe, está vazio ou é um rascunho de outra pessoa. Mostramos a vitrine no lugar.</p>}
        <h2 className="display text-5xl md:text-7xl">Como <em className="italic text-[var(--accent)]">segurar</em></h2>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/60">
          As cartas têm o tamanho real: 6,3 por 8,8 centímetros. No headset, abra esta página no navegador do Quest e toque em Entrar em VR.
        </p>
        <div className="mt-12 grid gap-x-10 gap-y-12 md:grid-cols-3">
          {GUIDE.map((g) => (
            <section key={g.title}>
              <h3 className="border-b border-white/15 pb-3 text-white">{g.title}</h3>
              <dl className="mt-4 space-y-3 text-sm">
                {g.items.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[72px_1fr] gap-3">
                    <dt className="text-gold">{k}</dt>
                    <dd className="leading-relaxed text-white/65">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p className="mt-14 text-sm text-white/60">
          Quer jogar com alguém? Abra uma <Link href="/mesa" className="text-[var(--accent)] underline-offset-4 hover:underline">mesa de jogo</Link>. Quer ver outras cartas aqui? <Link href="/decks-tcg/novo" className="text-[var(--accent)] underline-offset-4 hover:underline">Monte um deck</Link> ou abra qualquer deck da <Link href="/comunidade" className="text-[var(--accent)] underline-offset-4 hover:underline">Comunidade</Link>.
        </p>
      </div>
    </>
  );
}
