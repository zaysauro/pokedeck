import { NextRequest } from "next/server";
import { getViewer } from "@/server/auth";
import { createTable } from "@/server/mesa";
import { fail, headers, seatRequest } from "./input";

export const dynamic = "force-dynamic";

/** Opens a table. The tokens in the answer are the seats' keys and are never shown again. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const solo = typeof body.solo === "string" ? body.solo.slice(0, 80) : null;
    return Response.json(await createTable((await getViewer())?.id ?? null, seatRequest(body), solo), { headers });
  } catch (e) {
    return fail(e);
  }
}
