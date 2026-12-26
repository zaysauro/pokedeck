import { NextRequest } from "next/server";
import { getViewer } from "@/server/auth";
import { AppError } from "@/server/db";
import { describeTable, joinTable, syncTable } from "@/server/mesa";
import { parseAction, type Action } from "@/lib/mesa/game";
import { fail, headers, seatRequest } from "../input";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ code: string }> };

const codeOf = async (ctx: Ctx) => {
  const code = (await ctx.params).code.toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) throw new AppError("NOT_FOUND", "Esta mesa não existe.");
  return code;
};

export async function GET(_: NextRequest, ctx: Ctx) {
  try { return Response.json(await describeTable(await codeOf(ctx)), { headers }); } catch (e) { return fail(e); }
}

/** `op: "join"` takes the second seat; anything else is a heartbeat that may carry moves. */
export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const code = await codeOf(ctx);
    const text = await req.text();
    if (text.length > 8000) throw new AppError("INVALID_INPUT");
    let b: Record<string, unknown> | null = null;
    try { b = JSON.parse(text); } catch { /* handled below */ }
    if (!b || typeof b !== "object") throw new AppError("INVALID_INPUT");
    if (b.op === "join") return Response.json(await joinTable((await getViewer())?.id ?? null, code, seatRequest(b)), { headers });

    const raw = Array.isArray(b.actions) ? b.actions.slice(0, 12) : [];
    const actions = raw.map(parseAction);
    if (actions.some((a) => !a)) throw new AppError("INVALID_INPUT", "Jogada inválida.");
    // head and hands: a flat list of numbers, nothing else gets through to the other player
    const p = b.presence;
    const presence = Array.isArray(p) && p.length <= 24 && p.every((n) => typeof n === "number" && Math.abs(n) < 10) ? p : null;
    return Response.json(await syncTable(code, String(b.token ?? "").slice(0, 64), Number.isInteger(b.rev) ? Number(b.rev) : 0, presence, actions as Action[]), { headers });
  } catch (e) {
    return fail(e);
  }
}
