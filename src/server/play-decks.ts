import "server-only";
import { TRAINING_DECKS } from "@/lib/mesa/training";
import { MIN_DECK } from "@/lib/mesa/game";
import type { DeckSummary } from "@/lib/social/types";
import { exploreDecks, getDeck, listMyDecks, listSavedDecks } from "./community";
import { dbConfigured } from "./db";

export interface PlayDeck { source: string; label: string; group: string; /** set when the viewer can edit it */ edit?: string; /** too few cards to play */ short?: boolean }

const option = (group: string, own = false) => (d: DeckSummary): PlayDeck => ({
  source: `deck:${d.id}`, group, label: d.card_count === 60 ? d.title : `${d.title} (${d.card_count} cartas)`,
  ...(own ? { edit: `/decks-tcg/${d.id}` } : {}), ...(d.card_count < MIN_DECK ? { short: true } : {}),
});

/** Decks that can sit at a match table: the viewer's (drafts too), the ones they saved, the community's and the ready-made ones. */
export async function listPlayDecks(viewer: string | null, wanted?: string): Promise<PlayDeck[]> {
  const out: PlayDeck[] = [];
  if (dbConfigured()) {
    const [mine, saved, pub] = await Promise.all([
      viewer ? listMyDecks(viewer).catch(() => []) : [], viewer ? listSavedDecks(viewer).catch(() => []) : [], exploreDecks(viewer, "new", 12).catch(() => []),
    ]);
    out.push(...mine.map(option("Seus decks", true)));
    for (const [list, group] of [[saved, "Decks salvos"], [pub, "Comunidade"]] as const) {
      const known = new Set(out.map((d) => d.source));
      out.push(...list.filter((d) => !known.has(`deck:${d.id}`)).map(option(group)));
    }
    // a deck opened by its link may be in none of the lists
    if (wanted?.startsWith("deck:") && !out.some((d) => d.source === wanted)) {
      const d = await getDeck(viewer, wanted.slice(5)).catch(() => null);
      if (d) out.push(option("Comunidade")(d));
    }
  }
  return [...out, ...TRAINING_DECKS.map((d) => ({ source: d.source, label: d.title, group: "Prontos para jogar" }))];
}
