"use client";

import { load, save } from "@/lib/storage";

/**
 * Card sleeves: PokéDeck's own designs, drawn on a canvas, plus one image the person provides.
 * No WebGL here, so the picker can draw thumbnails without loading the 3D engine.
 */
export const SLEEVE_W = 630, SLEEVE_H = 880;
export type SleeveId = "none" | "brasa" | "mare" | "mata" | "noite" | "solar" | "custom";

export interface Sleeve { id: SleeveId; label: string; /** film colour around the card front */ color: string }
export const SLEEVES: Sleeve[] = [
  { id: "none", label: "Sem sleeve", color: "#b8b2a8" },
  { id: "brasa", label: "Brasa", color: "#a3300f" },
  { id: "mare", label: "Maré", color: "#0f5c74" },
  { id: "mata", label: "Mata", color: "#23573a" },
  { id: "noite", label: "Noite", color: "#1b1c3a" },
  { id: "solar", label: "Solar", color: "#a87a22" },
  { id: "custom", label: "Sua imagem", color: "#17151a" },
];
export const sleeveOf = (id: SleeveId) => SLEEVES.find((s) => s.id === id) ?? SLEEVES[0];

export interface SleeveChoice { id: SleeveId; holo: boolean }
export const NO_SLEEVE: SleeveChoice = { id: "none", holo: false };

/* ------------------------------------------------------------------ storage (this browser only) */

export interface SavedSleeves { byDeck: Record<string, SleeveChoice>; custom: string | null }
const KEY = "vr-sleeves-v1";
export const loadSleeves = async (): Promise<SavedSleeves> => ({ byDeck: {}, custom: null, ...(await load<SavedSleeves>(KEY)) });
export const saveSleeves = (s: SavedSleeves) => save(KEY, s);

/** Crops any picture to the card shape and shrinks it, so a phone photo does not fill the storage. */
export async function prepareImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.size > 25 * 1024 * 1024) throw new Error("Escolha uma imagem de até 25 MB.");
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("Não foi possível ler esta imagem. Tente JPG ou PNG."); });
  const el = document.createElement("canvas");
  el.width = SLEEVE_W; el.height = SLEEVE_H;
  const k = Math.max(SLEEVE_W / bmp.width, SLEEVE_H / bmp.height);
  const c = el.getContext("2d")!;
  c.fillStyle = "#17151a"; c.fillRect(0, 0, SLEEVE_W, SLEEVE_H);
  c.imageSmoothingQuality = "high";
  c.drawImage(bmp, (SLEEVE_W - bmp.width * k) / 2, (SLEEVE_H - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  bmp.close();
  return el.toDataURL("image/jpeg", 0.88);
}

/* ------------------------------------------------------------------ designs */

type C = CanvasRenderingContext2D;
const W = SLEEVE_W, H = SLEEVE_H;

function ground(c: C, inner: string, outer: string) {
  const g = c.createRadialGradient(W / 2, H * 0.46, 30, W / 2, H / 2, H * 0.68);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

const DESIGNS: Record<Exclude<SleeveId, "none" | "custom">, (c: C) => void> = {
  // rising tongues of heat, stacked from the bottom edge
  brasa(c) {
    ground(c, "#8a2a0c", "#1d0906");
    const tones = ["#5e1a09", "#8f2a0b", "#c4430f", "#f06d1f", "#ffb04d"];
    tones.forEach((t, k) => {
      const base = H * (0.42 + k * 0.125);
      c.fillStyle = t; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) {
        const u = x / W;
        const lick = Math.pow(Math.abs(Math.sin(u * Math.PI * (2.5 + k * 0.5) + k * 1.3)), 2.6);
        c.lineTo(x, base - lick * (190 - k * 22) + Math.sin(u * 21 + k) * 7);
      }
      c.lineTo(W, H); c.closePath(); c.fill();
    });
  },
  // overlapping round waves
  mare(c) {
    ground(c, "#0f6a80", "#06222e");
    const r = 70;
    for (let row = 0; row * 34 < H + r; row++) for (let i = -1; i * r * 2 < W + r * 2; i++) {
      const x = i * r * 2 + (row % 2) * r, y = row * 34 + 30, t = row / (H / 34);
      for (let k = 0; k < 4; k++) {
        c.fillStyle = k % 2 ? `hsl(${192 - t * 14} 70% ${15 + (1 - t) * 11}%)` : `hsl(${184 - t * 10} 62% ${27 + (1 - t) * 27}%)`;
        c.beginPath(); c.arc(x, y, r - 3 - k * 16, Math.PI, 0); c.fill();
      }
    }
  },
  // mirrored fern climbing the middle
  mata(c) {
    ground(c, "#2c6b45", "#0b2015");
    const leaf = (x: number, y: number, len: number, a: number, fill: string) => {
      c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = fill;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.45, -len * 0.27, len, 0); c.quadraticCurveTo(len * 0.45, len * 0.27, 0, 0); c.fill();
      c.strokeStyle = "rgba(8,28,17,.55)"; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(len * 0.92, 0); c.stroke(); c.restore();
    };
    for (let i = 0; i < 11; i++) {
      const y = H - 60 - i * 72, len = 285 - i * 17, tone = `hsl(${140 - i * 5} 42% ${23 + i * 3.6}%)`;
      leaf(W / 2, y, len, -0.62, tone); leaf(W / 2, y, len, Math.PI + 0.62, tone);
    }
    c.strokeStyle = "#cfe0a3"; c.lineWidth = 5; c.beginPath(); c.moveTo(W / 2, H); c.lineTo(W / 2, 70); c.stroke();
  },
  // star trails turning around a point
  noite(c) {
    ground(c, "#2a2c60", "#08091a");
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.lineCap = "round";
    for (let i = 0; i < 210; i++) {
      const r = 26 + Math.pow(rnd(), 0.75) * 640, a = rnd() * Math.PI * 2;
      c.strokeStyle = `hsla(${rnd() < 0.2 ? 38 : 225 + rnd() * 25} 80% ${66 + rnd() * 26}% / ${0.28 + rnd() * 0.6})`;
      c.lineWidth = 1.5 + rnd() * 3.2;
      c.beginPath(); c.arc(W * 0.5, H * 0.42, r, a, a + 0.2 + rnd() * 0.5); c.stroke();
    }
    c.fillStyle = "#fff3d6"; c.beginPath(); c.arc(W * 0.5, H * 0.42, 9, 0, 7); c.fill();
  },
  // engraved sunburst
  solar(c) {
    ground(c, "#e0ad48", "#6b4410");
    c.save(); c.translate(W / 2, H / 2);
    for (let i = 0; i < 48; i++) {
      c.rotate(Math.PI / 24);
      c.fillStyle = i % 2 ? "rgba(64,37,5,.62)" : "rgba(255,226,150,.30)";
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-17, -620); c.lineTo(17, -620); c.closePath(); c.fill();
    }
    for (const [r, f] of [[168, "#4a2b07"], [150, "#e9bd5c"], [116, "#4a2b07"], [104, "#f7dc93"]] as const) { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); }
    c.fillStyle = "#4a2b07";
    for (let i = 0; i < 12; i++) { c.rotate(Math.PI / 6); c.beginPath(); c.moveTo(0, -92); c.lineTo(9, -34); c.lineTo(-9, -34); c.closePath(); c.fill(); }
    c.restore();
  },
};

/** Draws a sleeve back. `custom` needs the prepared image; without it the plain film shows. */
export async function drawSleeve(el: HTMLCanvasElement, id: SleeveId, custom: string | null) {
  el.width = W; el.height = H;
  const c = el.getContext("2d")!;
  const color = sleeveOf(id).color;
  c.fillStyle = color; c.fillRect(0, 0, W, H);
  if (id === "custom") {
    if (custom) {
      const img = new Image();
      img.src = custom;
      await img.decode();
      c.drawImage(img, 0, 0, W, H);
    }
    return;
  }
  if (id === "none") return;
  c.save(); c.beginPath(); c.roundRect(20, 20, W - 40, H - 40, 20); c.clip();
  DESIGNS[id](c);
  c.restore();
  c.strokeStyle = "rgba(255,240,214,.45)"; c.lineWidth = 3; c.beginPath(); c.roundRect(20, 20, W - 40, H - 40, 20); c.stroke();
}
