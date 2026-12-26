import "server-only";
import { TRAINING_DECKS } from "@/lib/mesa/training";
import { listVrSources } from "./vr";

/** Decks that can sit at a match table: the viewer's, the community's and the ready-made ones. */
export async function listPlayDecks(viewer: string | null) {
  const mine = (await listVrSources(viewer)).filter((s) => s.source.startsWith("deck:")).map((s) => ({ source: s.source, label: s.label, group: s.group as string }));
  return [...mine, ...TRAINING_DECKS.map((d) => ({ source: d.source, label: d.title, group: "Prontos para jogar" }))];
}
