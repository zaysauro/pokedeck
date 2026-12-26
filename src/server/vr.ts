import "server-only";
import { getCard, getCardsByIds } from "@/services/tcgdex";
import { POPULAR_CARD_IDS } from "@/lib/tcg/constants";
import { FORMATS, labelOf } from "@/lib/social/types";
import { DEFAULT_SOURCE, VR_MAX_CARDS, type VrCard, type VrDeck, type VrSource } from "@/lib/vr/types";
import { exploreDecks, getDeck, listMyDecks } from "./community";
import { listMyCollection } from "./trading";
import { dbConfigured } from "./db";

const rarityOf = (r?: string | null) => (r && r !== "None" ? r : null);

/** Decks the viewer can open: their own (drafts included), the newest public ones and the showcase. */
export async function listVrSources(viewer: string | null): Promise<VrSource[]> {
  const out: VrSource[] = [];
  if (dbConfigured()) {
    if (viewer) {
      const mine = await listMyDecks(viewer).catch(() => []);
      out.push(...mine.filter((d) => d.card_count > 0).slice(0, 20).map((d) => ({ source: `deck:${d.id}`, label: d.title, group: "Seus decks" as const })));
      out.push({ source: "colecao", label: "Minha Coleção", group: "Seus decks" });
    }
    const pub = await exploreDecks(viewer, "new", 12).catch(() => []);
    out.push(...pub.filter((d) => d.card_count > 0).map((d) => ({ source: `deck:${d.id}`, label: d.title, group: "Comunidade" as const })));
  }
  out.push({ source: DEFAULT_SOURCE, label: "Vitrine PokéDeck", group: "PokéDeck" });
  return out;
}

/**
 * Resolves `deck:<uuid>`, `card:<id>`, `colecao` or `vitrine` into cards.
 * Decks and collections go through the RLS-scoped data layer, so a private deck stays private here too.
 */
export async function loadVrDeck(viewer: string | null, source: string): Promise<VrDeck | null> {
  if (source.startsWith("deck:")) {
    const deck = await getDeck(viewer, source.slice(5));
    if (!deck) return null;
    const rows = deck.cards.slice(0, VR_MAX_CARDS);
    // Deck rows do not store the rarity, which drives the foil. Missing it only costs the finish.
    const full = new Map((await getCardsByIds(rows.map((c) => c.card_id))).map((c) => [c.id, c]));
    return {
      source,
      title: deck.title,
      subtitle: `${labelOf(FORMATS, deck.format)} · ${deck.card_count} cartas`,
      cards: rows.map((c) => ({
        id: c.card_id, name: c.card_name, image: c.card_image, quantity: c.quantity, rarity: rarityOf(full.get(c.card_id)?.rarity),
      })),
    };
  }

  if (source.startsWith("card:")) {
    const c = await getCard(source.slice(5));
    if (!c) return null;
    return {
      source, title: c.name, subtitle: `${c.set.name} · ${c.localId}`,
      cards: [{ id: c.id, name: c.name, image: c.image ?? null, quantity: 1, rarity: rarityOf(c.rarity) }],
    };
  }

  if (source === "colecao") {
    if (!viewer) return null;
    const { items } = await listMyCollection(viewer);
    const byCard = new Map<string, VrCard>();
    // favourites first, so they are the ones shown when the collection is larger than the table
    for (const i of [...items].sort((a, b) => Number(b.favorite) - Number(a.favorite))) {
      const hit = byCard.get(i.card_id);
      if (hit) hit.quantity += i.quantity;
      else byCard.set(i.card_id, { id: i.card_id, name: i.card_name, image: i.card_image, quantity: i.quantity, rarity: i.rarity });
    }
    const cards = [...byCard.values()];
    return {
      source, title: "Minha Coleção",
      subtitle: cards.length > VR_MAX_CARDS ? `${VR_MAX_CARDS} de ${cards.length} cartas` : `${cards.length} carta(s)`,
      cards: cards.slice(0, VR_MAX_CARDS),
    };
  }

  if (source !== DEFAULT_SOURCE) return null;
  const cards = await getCardsByIds(POPULAR_CARD_IDS);
  return {
    source: DEFAULT_SOURCE, title: "Vitrine PokéDeck", subtitle: "Favoritas dos colecionadores",
    cards: cards.map((c) => ({ id: c.id, name: c.name, image: c.image ?? null, quantity: 1, rarity: rarityOf(c.rarity) })),
  };
}
