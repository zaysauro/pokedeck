import type { Metadata } from "next";
import { getViewer } from "@/server/auth";
import { listPlayDecks } from "@/server/play-decks";
import { Room } from "@/components/mesa/Lobby";

export const metadata: Metadata = { title: "Convite para a mesa", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, viewer] = await Promise.all([params, getViewer()]);
  return <Room code={code.toUpperCase().slice(0, 6)} decks={await listPlayDecks(viewer?.id ?? null)} signedIn={Boolean(viewer)} />;
}
