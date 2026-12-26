import { tcgTypeColor } from "./constants";

/** Basic energies in Portuguese, used to fill a deck with one tap. */
export const BASIC_ENERGIES = ([
  ["swsh12.5-152", "Energia de Grama", "Planta"], ["swsh12.5-153", "Energia de Fogo", "Fogo"], ["swsh12.5-154", "Energia de Água", "Água"], ["swsh12.5-155", "Energia de Raios", "Elétrico"],
  ["swsh12.5-156", "Energia Psíquica", "Psíquico"], ["swsh12.5-157", "Energia de Luta", "Lutador"], ["swsh12.5-158", "Energia Noturna", "Sombrio"], ["swsh12.5-159", "Energia de Metal", "Metal"],
] as const).map(([id, name, type]) => ({ id, name, type, color: tcgTypeColor(type), image: `https://assets.tcgdex.net/pt/swsh/swsh12.5/${id.slice(-3)}` }));

/** Basic energies have no copy limit. Older prints do not say "Básica" in the name. */
export const isBasicEnergyName = (name: string) => /b[aá]sica/i.test(name) || /^Energia (de )?(Grama|Planta|Fogo|Água|Raios|Elétrica|Psíquica|Luta|Noturna|Escuridão|Metal|Fada)$/i.test(name.trim());
