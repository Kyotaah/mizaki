import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import type { AppSession } from "./auth";
import { announcedStatus, isStatus, shownStatus, type ShownStatus, type Status } from "./discord";
import { loadMyStatus, saveMyStatus, type MyStatus } from "./social";

/**
 * Who is online. Everyone who is signed in joins one Realtime presence room and announces
 * their status (online, idle or do not disturb). Invisible people announce nothing, so they
 * look offline to everyone else. Nothing is stored: when the tab closes, the person drops off.
 *
 * Idle is automatic: after five quiet minutes an "online" person is announced as idle until
 * they touch the app again.
 */

type Presence = {
  /** The status the person picked for themselves. Null until it has loaded. */
  mine: MyStatus | null;
  /** Looks up how someone should appear. `chosen` is only a fallback hint. */
  statusOf(userId: string, chosen?: Status | null): ShownStatus;
  /** Changes status, custom status or read receipts and tells everyone. */
  update(change: { status?: Status; custom?: string; readReceipts?: boolean }): Promise<void>;
};

const EMPTY: Presence = {
  mine: null,
  statusOf: () => "offline",
  update: async () => undefined,
};

const PresenceContext = createContext<Presence>(EMPTY);

export function usePresence(): Presence {
  return useContext(PresenceContext);
}

const TICK_MS = 30_000;

export function PresenceProvider({ session, children }: { session: AppSession; children: ReactNode }) {
  const live = Boolean(supabase) && !session.demo;
  const me = session.user.id;
  const [mine, setMine] = useState<MyStatus | null>(null);
  const [room, setRoom] = useState<Record<string, ShownStatus>>({});
  const lastActive = useRef(Date.now());
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const subscribed = useRef(false);
  const announced = useRef<ShownStatus | null | undefined>(undefined);
  const chosenRef = useRef<Status>("online");

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    loadMyStatus(me)
      .then((row) => { if (!cancelled && row) setMine(row); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [live, me]);

  const chosen: Status = mine && isStatus(mine.status) ? mine.status : "online";
  chosenRef.current = chosen;

  const announce = useCallback(async () => {
    const channel = channelRef.current;
    if (!channel || !subscribed.current) return;
    const next = announcedStatus(chosenRef.current, lastActive.current, Date.now());
    if (next === announced.current) return;
    announced.current = next;
    if (next === null) await channel.untrack();
    else await channel.track({ status: next, at: Date.now() });
  }, []);

  useEffect(() => {
    if (!live || !supabase) return;
    const db = supabase;
    const channel = db.channel("presence:everyone", { config: { presence: { key: me } } });

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState() as Record<string, { status?: string }[]>;
      const next: Record<string, ShownStatus> = {};
      for (const [id, entries] of Object.entries(state)) {
        const states = entries.map((entry) => entry.status);
        // If someone has two tabs open, the most "present" one wins.
        const best = states.includes("online") ? "online"
          : states.includes("dnd") ? "dnd"
          : states.includes("idle") ? "idle" : "online";
        next[id] = best;
      }
      setRoom(next);
    });

    channel.subscribe((status: string) => {
      subscribed.current = status === "SUBSCRIBED";
      if (subscribed.current) {
        announced.current = undefined;
        void announce();
      }
    });
    channelRef.current = channel;

    const touch = () => {
      const wasIdle = Date.now() - lastActive.current >= 5 * 60 * 1000;
      lastActive.current = Date.now();
      if (wasIdle) void announce();
    };
    const events = ["pointerdown", "keydown", "touchstart", "focus"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    const onVisible = () => { if (document.visibilityState === "visible") touch(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void announce(), TICK_MS);

    return () => {
      events.forEach((name) => window.removeEventListener(name, touch));
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      subscribed.current = false;
      channelRef.current = null;
      announced.current = undefined;
      void db.removeChannel(channel);
    };
  }, [live, me, announce]);

  // Changing my own status announces it straight away.
  useEffect(() => { void announce(); }, [chosen, announce]);

  const update = useCallback<Presence["update"]>(async (change) => {
    await saveMyStatus(change);
    setMine((current) => ({
      status: change.status ?? current?.status ?? "online",
      custom_status: change.custom !== undefined ? change.custom.trim() : current?.custom_status ?? "",
      read_receipts: change.readReceipts ?? current?.read_receipts ?? true,
    }));
  }, []);

  const value = useMemo<Presence>(() => ({
    mine,
    statusOf(userId, hint) {
      if (userId === me) return chosen === "invisible" ? "offline" : shownStatus(chosen, true, room[me]);
      const inRoom = userId in room;
      return shownStatus(hint ?? "online", inRoom, room[userId]);
    },
    update,
  }), [mine, room, me, chosen, update]);

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}
