"use client";

import { load, save } from "@/lib/storage";
import type { SleeveChoice } from "./sleeves";

/** Sleeve choices live in this browser only. */
export interface SavedSleeves { byDeck: Record<string, SleeveChoice>; custom: string | null }
const KEY = "vr-sleeves-v1";
export const loadSleeves = async (): Promise<SavedSleeves> => ({ byDeck: {}, custom: null, ...(await load<SavedSleeves>(KEY)) });
export const saveSleeves = (s: SavedSleeves) => save(KEY, s);
