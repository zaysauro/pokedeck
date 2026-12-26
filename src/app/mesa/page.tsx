import type { Metadata } from "next";
import { getViewer } from "@/server/auth";
import { listPlayDecks } from "@/server/play-decks";
import { getRanking } from "@/server/ranking";
import { RankingBoard } from "@/components/mesa/RankingBoard";
import { Lobby } from "@/components/mesa/Lobby";

export const metadata: Metadata = {
  title: "Mesa de jogo — teste seus decks com amigos",
  description: "Sente frente a frente com um amigo e jogue com os seus decks TCG no navegador, em VR ou em AR. Com livro de regras na mesa.",
  alternates: { canonical: "/mesa" },
};
export const dynamic = "force-dynamic";

export default async function MesaPage({ searchParams }: { searchParams: Promise<{ deck?: string }> }) {
  const [{ deck }, viewer] = await Promise.all([searchParams, getViewer()]);
  const [decks, ranking] = await Promise.all([listPlayDecks(viewer?.id ?? null, deck), getRanking(viewer?.id ?? null).catch((e) => { console.error("[mesa] ranking", e); return null; })]);
  const mine = ranking?.all.find((r) => r.user_id === viewer?.id);
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-32 md:px-6 md:pt-40">
      <h1 className="display text-6xl text-white md:text-8xl">Mesa de <em className="italic text-[var(--accent)]">jogo</em></h1>
      <p className="mt-5 max-w-xl leading-relaxed text-white/65">Dois jogadores, frente a frente. A mesa embaralha, separa os prêmios e guarda o segredo da sua mão. Os ataques e os nocautes acontecem sozinhos.</p>
      {mine && <p className="mt-6 text-lg text-white/75"><b className="mr-1.5 text-4xl tabular-nums text-gold">{mine.wins}</b>{mine.wins === 1 ? "vitória sua" : "vitórias suas"}, {mine.place}º lugar no ranking geral</p>}
      <Lobby decks={decks} wanted={deck} signedIn={Boolean(viewer)} />
      {ranking && <RankingBoard ranking={ranking} me={viewer?.id ?? null} />}
      {!viewer && <p className="mt-10 text-sm text-white/55">Para jogar com os seus próprios decks, e entrar no ranking, entre na sua conta antes. Com um baralho pronto, não precisa de conta.</p>}
    </div>
  );
}
