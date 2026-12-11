import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import type { AppSession } from "./auth";
import { listNotifications, markNotificationsRead, subscribeToNotifications, type NotificationRow } from "./social";

/** Mentions and replies waiting for the signed-in member. Filled by the database from messages. */
type Notifications = {
  items: NotificationRow[];
  unread: number;
  /** Marks everything (or just the given ids) as read. */
  markRead(ids?: number[]): void;
  refresh(): void;
};

const EMPTY: Notifications = { items: [], unread: 0, markRead() {}, refresh() {} };
const NotificationsContext = createContext<Notifications>(EMPTY);

export function useNotifications(): Notifications {
  return useContext(NotificationsContext);
}

export function NotificationsProvider({ session, children }: { session: AppSession; children: ReactNode }) {
  const live = Boolean(supabase) && !session.demo;
  const me = session.user.id;
  const [items, setItems] = useState<NotificationRow[]>([]);
  const timer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    if (!live) return;
    try {
      setItems(await listNotifications());
    } catch {
      // Notifications are a nice extra; a failed refresh just keeps the last list.
    }
  }, [live]);

  const refresh = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void load(); }, 300);
  }, [load]);

  useEffect(() => {
    if (!live) { setItems([]); return; }
    void load();
    const unsubscribe = subscribeToNotifications(me, refresh);
    const backstop = window.setInterval(() => { void load(); }, 60_000);
    return () => {
      unsubscribe();
      window.clearInterval(backstop);
      window.clearTimeout(timer.current);
    };
  }, [live, me, load, refresh]);

  const markRead = useCallback((ids?: number[]) => {
    const now = new Date().toISOString();
    setItems((current) => current.map((item) =>
      (!ids || ids.includes(item.id)) && !item.read_at ? { ...item, read_at: now } : item));
    markNotificationsRead(ids).catch(() => refresh());
  }, [refresh]);

  const value = useMemo<Notifications>(() => ({
    items,
    unread: items.filter((item) => !item.read_at).length,
    markRead,
    refresh,
  }), [items, markRead, refresh]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
