import "server-only";
import { tx } from "./db";

export interface RankRow { user_id: string; username: string; display_name: string | null; avatar_dex: number; wins: number; losses: number; place: number }
export interface Ranking { month: RankRow[]; all: RankRow[] }
const TOP = 10;

/** The first ten, plus the viewer's own line when it is further down. */
export async function getRanking(viewer: string | null): Promise<Ranking> {
  const list = (since: string) => tx(viewer, async (db) => (await db.query(
    `with games as (
       select winner as user_id, 1 as w, 0 as l from app.mesa_results where ended_at >= ${since}
       union all select loser, 0, 1 from app.mesa_results where ended_at >= ${since}
     ), total as (
       select p.user_id, p.username::text, p.display_name, p.avatar_dex, sum(w)::int as wins, sum(l)::int as losses
         from games join app.profiles p using (user_id) group by p.user_id
     ), placed as (select *, rank() over (order by wins desc, losses)::int as place from total where wins > 0)
     select * from placed where place <= $1 or user_id = $2 order by place, username limit $1 + 1`, [TOP, viewer])).rows as RankRow[]);
  const [month, all] = await Promise.all([list("date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'"), list("'-infinity'::timestamptz")]);
  return { month, all };
}

/** Ranked wins of each player, in the same order; null for guests. */
export async function winsOf(users: (string | null)[]): Promise<(number | null)[]> {
  const ids = users.filter((u) => u !== null);
  if (!ids.length) return users.map(() => null);
  const rows = await tx(null, async (db) => (await db.query("select winner, count(*)::int as n from app.mesa_results where winner = any($1) group by winner", [ids])).rows as { winner: string; n: number }[]);
  return users.map((u) => (u === null ? null : rows.find((r) => r.winner === u)?.n ?? 0));
}

/** Writes down a finished match; the database decides whether it counts. */
export const recordResult = (code: string) => tx(null, async (db) => { await db.query("select app.mesa_result($1)", [code]); });
