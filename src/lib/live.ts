import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase";
import { TYPING_SEND_EVERY_MS, TYPING_TTL_MS, activeTypers } from "./discord";

/**
 * Typing indicators. They travel over a Supabase Realtime broadcast channel, so nothing is
 * stored and there is no database traffic. `key` is a channel id or a conversation id.
 */
export function useTyping(key: string | null, me: string, enabled = true) {
  const [seen, setSeen] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const readyRef = useRef(false);
  const lastSentRef = useRef(0);

  useEffect(() => {
    setSeen({});
    readyRef.current = false;
    if (!supabase || !key || !enabled) return;

    const db = supabase;
    const channel = db.channel(`typing:${key}`, { config: { broadcast: { self: false } } });
    channel
      .on("broadcast", { event: "typing" }, ({ payload }: { payload?: { user_id?: string; stop?: boolean } }) => {
        const id = payload?.user_id;
        if (!id || id === me) return;
        setSeen((current) => {
          const next = { ...current };
          if (payload?.stop) delete next[id];
          else next[id] = Date.now();
          return next;
        });
      })
      .subscribe((status: string) => {
        readyRef.current = status === "SUBSCRIBED";
      });
    channelRef.current = channel;

    return () => {
      readyRef.current = false;
      channelRef.current = null;
      void db.removeChannel(channel);
    };
  }, [key, me, enabled]);

  // Expire people who stopped typing without saying so.
  useEffect(() => {
    if (Object.keys(seen).length === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [seen]);

  const typers = useMemo(() => activeTypers(seen, now, TYPING_TTL_MS), [seen, now]);

  /** Call on every keystroke; it only sends every couple of seconds. */
  const notifyTyping = useCallback(() => {
    const channel = channelRef.current;
    if (!channel || !readyRef.current) return;
    const at = Date.now();
    if (at - lastSentRef.current < TYPING_SEND_EVERY_MS) return;
    lastSentRef.current = at;
    void channel.send({ type: "broadcast", event: "typing", payload: { user_id: me } });
  }, [me]);

  /** Call after sending so the indicator vanishes right away. */
  const stopTyping = useCallback(() => {
    const channel = channelRef.current;
    lastSentRef.current = 0;
    if (!channel || !readyRef.current) return;
    void channel.send({ type: "broadcast", event: "typing", payload: { user_id: me, stop: true } });
  }, [me]);

  return { typers, notifyTyping, stopTyping };
}
