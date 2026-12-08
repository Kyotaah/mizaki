import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import type { AppSession } from "./auth";
import { sumUnread, tabTitle, unreadByConversation } from "./inbox";

/**
 * What is waiting for the signed-in member: unread direct messages and friend requests.
 *
 * The database does the counting (see the unread messages migration). This provider asks for
 * the numbers, keeps them fresh with Realtime plus a slow refresh as a backstop, and puts the
 * total in the browser tab title. If the migration has not been applied yet, the counts simply
 * stay at zero and nothing else breaks.
 */

export type Unread = {
  /** Unread direct messages across every conversation. */
  messages: number;
  byConversation: Record<string, number>;
  /** Friend requests waiting for an answer. */
  requests: number;
  /** Messages plus requests. */
  total: number;
  /** Marks a conversation as read. Safe to call often. */
  markRead(conversationId: string): void;
  refresh(): void;
};

const EMPTY: Unread = {
  messages: 0, byConversation: {}, requests: 0, total: 0,
  markRead() {}, refresh() {},
};

const UnreadContext = createContext<Unread>(EMPTY);

export function useUnread(): Unread {
  return useContext(UnreadContext);
}

const BACKSTOP_MS = 30_000;
const DEBOUNCE_MS = 350;

export function UnreadProvider({ session, children }: { session: AppSession; children: ReactNode }) {
  const live = Boolean(supabase) && !session.demo;
  const me = session.user.id;
  const [byConversation, setByConversation] = useState<Record<string, number>>({});
  const [requests, setRequests] = useState(0);
  const ticket = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const missing = useRef(false);

  const load = useCallback(async () => {
    if (!supabase || !live || missing.current) return;
    const mine = ++ticket.current;
    const [counts, pending] = await Promise.all([
      supabase.rpc("dm_unread_counts"),
      supabase.from("friendships").select("id", { count: "exact", head: true })
        .eq("addressee_id", me).eq("status", "pending"),
    ]);
    if (mine !== ticket.current) return;
    if (counts.error) {
      // The function is not there until the migration is applied. Stop asking.
      if (/could not find the function|does not exist|schema cache/i.test(counts.error.message)) missing.current = true;
    } else {
      setByConversation(unreadByConversation((counts.data ?? []) as { conversation_id: string; unread: number }[]));
    }
    if (!pending.error) setRequests(pending.count ?? 0);
  }, [live, me]);

  const refresh = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void load(); }, DEBOUNCE_MS);
  }, [load]);

  useEffect(() => {
    if (!live || !supabase) {
      setByConversation({});
      setRequests(0);
      return;
    }
    const client = supabase;
    void load();
    const tick = () => { if (document.visibilityState === "visible") void load(); };
    const interval = window.setInterval(tick, BACKSTOP_MS);
    document.addEventListener("visibilitychange", tick);
    const channel = client
      .channel(`inbox:${me}:${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "dm_messages" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships", filter: `addressee_id=eq.${me}` }, refresh)
      .subscribe();
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", tick);
      void client.removeChannel(channel);
    };
  }, [live, load, me, refresh]);

  const markRead = useCallback((conversationId: string) => {
    if (!supabase || !live || !conversationId) return;
    setByConversation((current) => {
      if (!current[conversationId]) return current;
      const next = { ...current };
      delete next[conversationId];
      return next;
    });
    void supabase.rpc("mark_dm_read", { p_conversation: conversationId }).then(({ error }) => {
      if (!error) refresh();
    });
  }, [live, refresh]);

  const messages = useMemo(
    () => sumUnread(Object.keys(byConversation).map((id) => ({ unread: byConversation[id] }))),
    [byConversation]
  );
  const total = messages + requests;

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\)\s*/, "");
    document.title = tabTitle(base, total);
    return () => { document.title = base; };
  }, [total]);

  const value = useMemo<Unread>(
    () => ({ messages, byConversation, requests, total, markRead, refresh }),
    [messages, byConversation, requests, total, markRead, refresh]
  );
  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}
