import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

/**
 * The Roblox showcase: Roblox's own badges, game badges and the last game for a linked member.
 *
 * Roblox is slow and strict about how often it can be asked, so the Worker asks it, saves the answer
 * in the database, and the app only ever reads the saved copy. Opening a profile never waits on
 * Roblox. A copy that has gone stale is refreshed quietly in the background.
 *
 * These types mirror worker/lib/showcase.ts. Change them together.
 */

export type OfficialBadge = { id: number; name: string; description: string; imageUrl: string | null };

export type GameBadge = {
  id: number;
  name: string | null;
  description: string | null;
  iconUrl: string | null;
  awardedAt: string | null;
  universeId: number | null;
  gameName: string | null;
  placeId: number | null;
};

export type LastGame = {
  universeId: number;
  placeId: number | null;
  name: string | null;
  iconUrl: string | null;
  badgeName: string | null;
  awardedAt: string;
};

export type Showcase = {
  version: 1;
  created: string | null;
  verified: boolean | null;
  official: OfficialBadge[] | null;
  games: { total: number; complete: boolean; recent: GameBadge[] } | null;
  lastGame: LastGame | null;
};

/** A saved copy older than this is refreshed when someone opens the profile. */
export const STALE_MS = 6 * 60 * 60 * 1000;

type Saved = { showcase: Showcase | null; fetchedAt: string | null };

/** Reads the saved copy. A missing table (the database update was not run yet) is the same as no copy. */
export async function readShowcase(userId: string): Promise<Saved> {
  if (!supabase) return { showcase: null, fetchedAt: null };

  try {
    const { data, error } = await supabase
      .from("roblox_showcase")
      .select("data, fetched_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data) return { showcase: null, fetchedAt: null };

    const row = data as { data: Showcase | null; fetched_at: string };
    return { showcase: row.data?.version === 1 ? row.data : null, fetchedAt: row.fetched_at };
  } catch {
    return { showcase: null, fetchedAt: null };
  }
}

export type RefreshResult = {
  refreshed: boolean;
  fetchedAt: string | null;
  retryAfterSeconds: number;
  showcase: Showcase | null;
};

/** Asks the Worker to refresh a member's showcase. Needs a signed-in member. */
export async function requestShowcaseRefresh(userId: string): Promise<RefreshResult> {
  if (!supabase) throw new Error("Sign in to refresh Roblox badges.");

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to refresh Roblox badges.");

  const response = await fetch("/api/roblox/showcase/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ userId }),
  });

  const body = (await response.json().catch(() => ({}))) as Partial<RefreshResult> & { error?: string };
  if (!response.ok) throw new Error(body.error || "Roblox badges could not be refreshed.");

  return {
    refreshed: body.refreshed === true,
    fetchedAt: body.fetchedAt ?? null,
    retryAfterSeconds: body.retryAfterSeconds ?? 0,
    showcase: body.showcase ?? null,
  };
}

/** Whether a member says they have Roblox Plus. Quietly false if the column does not exist yet. */
export async function loadRobloxPlus(userId: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.from("profiles").select("roblox_plus").eq("id", userId).maybeSingle();
    if (error) return false;
    return (data as { roblox_plus: boolean } | null)?.roblox_plus === true;
  } catch {
    return false;
  }
}

export async function saveRobloxPlus(userId: string, value: boolean): Promise<void> {
  if (!supabase) throw new Error("Sign in to change this.");
  const { error } = await supabase.from("profiles").update({ roblox_plus: value }).eq("id", userId);
  if (error) {
    throw new Error(
      /roblox_plus|permission|column/i.test(error.message)
        ? "This needs the latest database update. See SETUP.md, step 1f."
        : error.message
    );
  }
}

export type ShowcaseState = {
  showcase: Showcase | null;
  fetchedAt: string | null;
  /** True until the first read finishes. */
  loading: boolean;
  /** True while the Worker is asking Roblox. */
  refreshing: boolean;
  refresh: () => Promise<RefreshResult>;
};

/**
 * Loads a member's saved showcase, and refreshes it in the background when it is missing or stale
 * and the viewer is signed in. Pass `robloxUserId` so a relink starts a fresh read.
 */
export function useShowcase(userId: string | undefined, robloxUserId: number | null | undefined): ShowcaseState {
  const [saved, setSaved] = useState<Saved>({ showcase: null, fetchedAt: null });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) throw new Error("No profile to refresh.");
    setRefreshing(true);
    try {
      const result = await requestShowcaseRefresh(userId);
      if (alive.current && result.showcase) setSaved({ showcase: result.showcase, fetchedAt: result.fetchedAt });
      return result;
    } finally {
      if (alive.current) setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId || !robloxUserId) {
      setSaved({ showcase: null, fetchedAt: null });
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    readShowcase(userId).then(async (copy) => {
      if (cancelled) return;
      setSaved(copy);
      setLoading(false);

      const age = copy.fetchedAt ? Date.now() - Date.parse(copy.fetchedAt) : Infinity;
      if (age < STALE_MS) return;

      // Quietly top it up. Signed-out visitors and any failure just keep the copy they have.
      try {
        const result = await requestShowcaseRefresh(userId);
        if (!cancelled && result.showcase) setSaved({ showcase: result.showcase, fetchedAt: result.fetchedAt });
      } catch {
        /* The saved copy, if any, stays on screen. */
      }
    });

    return () => {
      cancelled = true;
    };
  }, [userId, robloxUserId]);

  return { showcase: saved.showcase, fetchedAt: saved.fetchedAt, loading, refreshing, refresh };
}

const stamp = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function formatDay(iso: string | null | undefined): string {
  const time = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(time) ? stamp.format(time) : "";
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  const time = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
