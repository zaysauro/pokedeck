import { dbConfigured, tx } from "@/server/db";

export const dynamic = "force-dynamic";

/** Tells a monitor whether the site answers and reaches its database. Cached for a minute so probes stay cheap. */
export async function GET() {
  let db: "ok" | "off" | "down" = "off";
  if (dbConfigured()) db = await tx(null, (c) => c.query("select 1")).then(() => "ok" as const, () => "down" as const);
  const ok = db !== "down";
  return Response.json({ ok, db }, { status: ok ? 200 : 503, headers: { "Cache-Control": ok ? "public, max-age=0, s-maxage=60" : "no-store" } });
}
