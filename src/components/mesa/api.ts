"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, TableView } from "@/lib/mesa/game";
import type { TableSleeve } from "@/lib/mesa/game";
import { toast } from "@/components/ui/Toast";

/** Seat keys live in this browser: closing the tab and coming back keeps the place at the table. */
export interface SavedSeat { tokens: string[]; source: string }
const key = (code: string) => `pokedeck:mesa:${code}`;
export function savedSeat(code: string): SavedSeat | null {
  try { return JSON.parse(localStorage.getItem(key(code)) ?? "null"); } catch { return null; }
}
export function saveSeat(code: string, s: SavedSeat) {
  try { localStorage.setItem(key(code), JSON.stringify(s)); } catch { /* the match still works until the tab closes */ }
}

export async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Sem conexão com a mesa."), { status: res.status });
  return data as T;
}
export interface SeatForm { name: string; source: string; sleeve: TableSleeve }

interface Sync { rev: number; view: TableView | null; presence: number[] | null; away: number | null; error?: string }

/** Keeps the table in step with the server: moves go out at once, news arrive by short polling. */
export function useTable(code: string, token: string, live: { presence(): number[] | null; onPresence(p: number[] | null, away: boolean): void }) {
  const [view, setView] = useState<TableView | null>(null);
  const [offline, setOffline] = useState(false);
  const [gone, setGone] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const queue = useRef<Action[]>([]);
  const kick = useRef<() => void>(() => undefined);
  const liveRef = useRef(live);
  useEffect(() => { liveRef.current = live; });

  useEffect(() => {
    let stop = false, rev = 0, timer: ReturnType<typeof setTimeout> | undefined, busy = false, fails = 0;
    queue.current = [];
    const round = async () => {
      if (stop || busy) return;
      clearTimeout(timer);
      busy = true;
      const actions = queue.current.splice(0, 12);
      let again = 1000;
      try {
        const presence = liveRef.current.presence();
        const r = await call<Sync>(`/api/mesa/${code}`, { token, rev, presence, actions });
        if (stop) return;
        fails = 0; setOffline(false);
        if (r.view) { rev = r.rev; setView(r.view); }
        if (r.error) toast(r.error, "warn");
        const absent = r.away === null || r.away > 12;
        setAway(absent);
        liveRef.current.onPresence(absent ? null : r.presence, absent);
        // hands should look alive when someone is in a headset; a hidden tab only needs to stay seated
        again = document.hidden && !presence ? 4000 : presence || r.presence ? 350 : 1000;
      } catch (e) {
        if (stop) return;
        const status = (e as { status?: number }).status;
        if (status === 404 || status === 403) { setGone((e as Error).message); return; }
        // a move that never got an answer may or may not have counted: never send it twice by itself
        if (actions.length) toast("A conexão falhou nessa jogada. Confira a mesa e repita se preciso.", "warn");
        fails++; setOffline(fails > 1); again = Math.min(1000 * 2 ** fails, 8000);
      } finally { busy = false; }
      if (!stop) timer = setTimeout(round, queue.current.length ? 0 : again);
    };
    kick.current = () => void round();
    void round();
    const back = () => { if (!document.hidden) void round(); };
    document.addEventListener("visibilitychange", back);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [code, token]);

  const act = useCallback((a: Action) => { queue.current.push(a); kick.current(); }, []);
  return { view, act, offline, gone, away };
}
