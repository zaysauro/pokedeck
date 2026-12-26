/** Ready-made 60-card lists, so anyone can sit down and play without building a deck first. */
export interface TrainingDeck { source: string; title: string; cards: [id: string, n: number][] }

const TRAINERS: [string, number][] = [
  ["sv01-181", 4], ["sv01-196", 3], ["sv01-189", 4], ["sv01-191", 3], ["sv01-176", 2],
  ["sv01-187", 2], ["sv01-194", 3], ["sv01-188", 2], ["sv01-171", 2],
];
export const TRAINING_DECKS: TrainingDeck[] = [
  {
    source: "treino:fogo", title: "Treino de Fogo",
    cards: [["sv01-036", 4], ["sv01-037", 3], ["sv01-038", 3], ["sv01-040", 3], ["sv01-041", 3], ["sv01-035", 3], ...TRAINERS, ["swsh12.5-153", 16]],
  },
  {
    source: "treino:agua", title: "Treino de Água",
    cards: [["sv01-052", 4], ["sv01-053", 3], ["sv01-054", 3], ["sv01-058", 3], ["sv01-060", 3], ["sv01-061", 2], ["sv01-048", 1], ...TRAINERS, ["swsh12.5-154", 16]],
  },
];
