import { Kanit } from "next/font/google";

/** Lettering of the match: signs, buttons and numbers, on the page and on the 3D table. */
export const kanit = Kanit({ variable: "--font-game", subsets: ["latin"], weight: ["400", "500", "600", "800"], style: ["normal", "italic"], display: "swap", preload: false });

/** Family for canvas drawing. */
export const GAME_FONT = kanit.style.fontFamily;
/** The 3D table paints its signs once, so the font has to be there first. Never blocks for long. */
export const gameFontReady = () => Promise.race([
  Promise.all([400, 600, 800].map((w) => document.fonts.load(`${w} 40px ${GAME_FONT}`, "Aã0"))).catch(() => undefined),
  new Promise((r) => setTimeout(r, 2500)),
]);
