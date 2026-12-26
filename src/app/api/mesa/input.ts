import { AppError } from "@/server/db";
import type { SeatRequest } from "@/server/mesa";
import { SLEEVES } from "@/lib/vr/sleeves";

export const headers = { "Cache-Control": "private, no-store" };

export function seatRequest(b: Record<string, unknown>): SeatRequest {
  const name = String(b.name ?? "").replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 24);
  if (!name) throw new AppError("INVALID_INPUT", "Diga como quer ser chamado na mesa.");
  const s = (b.sleeve ?? {}) as { id?: unknown; holo?: unknown };
  // a personal picture stays on the person's device, so the opponent sees the plain back instead
  const known = SLEEVES.some((x) => x.id === s.id) && s.id !== "custom";
  return { name, source: String(b.source ?? "").slice(0, 80), sleeve: { id: known ? String(s.id) : "none", holo: s.holo === true } };
}

const STATUS: Record<string, number> = { NOT_FOUND: 404, NOT_ALLOWED: 403, INVALID_INPUT: 400, RATE_LIMIT: 429, SERVICE_UNAVAILABLE: 503 };
export function fail(e: unknown) {
  if (e instanceof AppError) return Response.json({ error: e.message }, { status: STATUS[e.code] ?? 500, headers });
  console.error("[api/mesa]", e);
  return Response.json({ error: "Algo deu errado. Tente novamente." }, { status: 500, headers });
}
