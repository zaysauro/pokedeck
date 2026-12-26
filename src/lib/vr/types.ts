/** Data the 3D / VR card viewer works with. One entry per distinct card; `quantity` is informative. */
export interface VrCard {
  id: string;
  name: string;
  /** TCGdex base asset URL (append /low.webp or /high.webp); null when there is no scan */
  image: string | null;
  rarity: string | null;
  quantity: number;
}

export interface VrDeck {
  source: string;
  title: string;
  subtitle: string;
  cards: VrCard[];
}

export interface VrSource {
  source: string;
  label: string;
  group: "Seus decks" | "Comunidade" | "PokéDeck";
}

/** The table fits 60 distinct cards at real size, which is also the size of a full deck. */
export const VR_MAX_CARDS = 60;
export const DEFAULT_SOURCE = "vitrine";
