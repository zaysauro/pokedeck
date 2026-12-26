import { NextRequest } from "next/server";
import { getViewer } from "@/server/auth";
import { loadVrDeck } from "@/server/vr";
import { DEFAULT_SOURCE } from "@/lib/vr/types";

export const dynamic = "force-dynamic";

/** Lets the scene switch decks without leaving the headset session. */
export async function GET(req: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const source = (req.nextUrl.searchParams.get("source") ?? DEFAULT_SOURCE).slice(0, 80);
  try {
    const viewer = await getViewer();
    const deck = await loadVrDeck(viewer?.id ?? null, source);
    if (!deck) return Response.json({ error: "Deck não encontrado." }, { status: 404, headers });
    return Response.json(deck, { headers });
  } catch (e) {
    console.error("[api/vr]", e);
    return Response.json({ error: "Não foi possível carregar este deck agora." }, { status: 502, headers });
  }
}
