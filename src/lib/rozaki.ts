import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import type { AppSession } from "./auth";
import { DECORATIONS, type DecorationKind } from "../components/decorations/catalog";

/**
 * Rozaki: MIZAKI's play currency.
 *
 * The rules live in the database (see the Rozaki migration). This file only
 * asks the database to do things and shows what comes back, so nothing here
 * can be used to hand out Rozaki. In preview mode (no database) a small
 * wallet is kept in the browser so every screen still works.
 */

export type Wallet = {
  balance: number;
  lifetime_earned: number;
  streak: number;
  can_claim: boolean;
  next_claim: number;
  weekend_boost: boolean;
  message_reward: number;
  messages_today: number;
  messages_cap: number;
};

export type CatalogEntry = { id: string; kind: DecorationKind; price: number; sort_order: number };

export type LedgerEntry = {
  id: number;
  amount: number;
  kind: string;
  note: string;
  created_at: string;
};

export type EconomyApi = {
  wallet(): Promise<Wallet>;
  catalog(): Promise<CatalogEntry[]>;
  owned(): Promise<string[]>;
  equipped(): Promise<string | null>;
  ledger(limit: number): Promise<LedgerEntry[]>;
  claimDaily(): Promise<{ amount: number; streak: number; balance: number }>;
  buy(id: string): Promise<{ balance: number }>;
  equip(id: string | null): Promise<void>;
};

/** Thrown when the Rozaki tables are not in the database yet (the migration has not been run). */
export class EconomyUnavailableError extends Error {
  constructor() {
    super("Rozaki is not set up yet.");
    this.name = "EconomyUnavailableError";
  }
}

type DbError = { message?: string; code?: string } | null;

/** The database raises plain-English messages for expected problems (not enough Rozaki, already owned). */
function explain(error: NonNullable<DbError>): Error {
  const code = error.code ?? "";
  const text = error.message ?? "";

  if (code === "PGRST202" || code === "42P01" || code === "PGRST205" || /could not find the function|does not exist|schema cache/i.test(text)) {
    return new EconomyUnavailableError();
  }
  if (code === "P0001" && text) return new Error(text);
  if (code === "28000") return new Error("Please sign in again.");
  return new Error("Something went wrong. Please try again.");
}

function required<T>(result: { data: T | null; error: DbError }): T {
  if (result.error) throw explain(result.error);
  if (result.data === null || result.data === undefined) throw new Error("Something went wrong. Please try again.");
  return result.data;
}

const cleanWallet = (raw: Wallet): Wallet => ({
  balance: Number(raw.balance),
  lifetime_earned: Number(raw.lifetime_earned),
  streak: Number(raw.streak),
  can_claim: Boolean(raw.can_claim),
  next_claim: Number(raw.next_claim),
  weekend_boost: Boolean(raw.weekend_boost),
  message_reward: Number(raw.message_reward),
  messages_today: Number(raw.messages_today),
  messages_cap: Number(raw.messages_cap),
});

/* ---------- Real database ---------- */

function databaseApi(userId: string): EconomyApi {
  const db = () => {
    if (!supabase) throw new EconomyUnavailableError();
    return supabase;
  };

  return {
    async wallet() {
      return cleanWallet(required(await db().rpc("get_wallet")) as Wallet);
    },

    async catalog() {
      const { data, error } = await db().from("decorations").select("id, kind, price, sort_order").order("sort_order");
      if (error) throw explain(error);
      return (data ?? []) as CatalogEntry[];
    },

    async owned() {
      const { data, error } = await db().from("user_decorations").select("decoration_id").eq("user_id", userId);
      if (error) throw explain(error);
      return (data ?? []).map((row: { decoration_id: string }) => row.decoration_id);
    },

    async equipped() {
      return loadDecorationFor(userId);
    },

    async ledger(limit) {
      const { data, error } = await db()
        .from("rozaki_ledger")
        .select("id, amount, kind, note, created_at")
        .eq("user_id", userId)
        .order("id", { ascending: false })
        .limit(limit);
      if (error) throw explain(error);
      return (data ?? []).map((row: LedgerEntry) => ({ ...row, amount: Number(row.amount) }));
    },

    async claimDaily() {
      return required(await db().rpc("claim_daily")) as { amount: number; streak: number; balance: number };
    },

    async buy(id) {
      return required(await db().rpc("buy_decoration", { p_id: id })) as { balance: number };
    },

    async equip(id) {
      const { error } = await db().rpc("equip_decoration", { p_id: id });
      if (error) throw explain(error);
    },
  };
}

/** Which decoration a member is wearing. Quietly returns nothing if the database does not have the column yet. */
export async function loadDecorationFor(userId: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from("profiles").select("decoration_id").eq("id", userId).maybeSingle();
    if (error) return null;
    return (data as { decoration_id: string | null } | null)?.decoration_id ?? null;
  } catch {
    return null;
  }
}

/* ---------- Preview mode: a small wallet kept in this browser ---------- */

const DEMO_KEY = "mizaki-demo-economy";

type DemoState = {
  balance: number;
  lifetime: number;
  streak: number;
  lastCheckin: string | null;
  owned: string[];
  equipped: string | null;
  ledger: LedgerEntry[];
};

const DEMO_START: DemoState = { balance: 1200, lifetime: 1200, streak: 0, lastCheckin: null, owned: [], equipped: null, ledger: [] };

function readDemo(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return { ...DEMO_START, ...JSON.parse(raw) };
  } catch {
    // Storage can be blocked; the preview then starts fresh each visit.
  }
  return { ...DEMO_START, ledger: [demoLine("welcome", 1200, "Preview gift")] };
}

function writeDemo(state: DemoState) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(state));
  } catch {
    // Ignore unavailable storage.
  }
}

function demoLine(kind: string, amount: number, note: string): LedgerEntry {
  return { id: Date.now() + Math.floor(Math.random() * 1000), amount, kind, note, created_at: new Date().toISOString() };
}

const MANILA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });
const MANILA_WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", weekday: "short" });

const manilaDay = (at = new Date()) => MANILA_DAY.format(at);
const isWeekend = (at = new Date()) => ["Sat", "Sun"].includes(MANILA_WEEKDAY.format(at));
const dayBefore = (day: string) => manilaDay(new Date(new Date(`${day}T12:00:00+08:00`).getTime() - 86_400_000));

function demoApi(): EconomyApi {
  const priceOf = (id: string) => DECORATIONS.find((item) => item.id === id)?.price;

  return {
    async wallet() {
      const state = readDemo();
      const today = manilaDay();
      const streak = state.lastCheckin && state.lastCheckin >= dayBefore(today) ? state.streak : 0;
      const next = state.lastCheckin === dayBefore(today) ? state.streak + 1 : 1;
      return {
        balance: state.balance,
        lifetime_earned: state.lifetime,
        streak,
        can_claim: state.lastCheckin !== today,
        next_claim: 20 + 5 * Math.min(next, 7),
        weekend_boost: isWeekend(),
        message_reward: isWeekend() ? 2 : 1,
        messages_today: 0,
        messages_cap: 200,
      };
    },

    async catalog() {
      return DECORATIONS.map((item, index) => ({ id: item.id, kind: item.kind, price: item.price, sort_order: index + 1 }));
    },

    async owned() {
      return readDemo().owned;
    },

    async equipped() {
      return readDemo().equipped;
    },

    async ledger(limit) {
      return readDemo().ledger.slice(0, limit);
    },

    async claimDaily() {
      const state = readDemo();
      const today = manilaDay();
      if (state.lastCheckin === today) throw new Error("You already checked in today. Come back tomorrow.");
      const streak = state.lastCheckin === dayBefore(today) ? state.streak + 1 : 1;
      const amount = 20 + 5 * Math.min(streak, 7);
      const next: DemoState = {
        ...state,
        balance: state.balance + amount,
        lifetime: state.lifetime + amount,
        streak,
        lastCheckin: today,
        ledger: [demoLine("daily", amount, `Daily check-in, day ${streak}`), ...state.ledger],
      };
      writeDemo(next);
      return { amount, streak, balance: next.balance };
    },

    async buy(id) {
      const state = readDemo();
      const price = priceOf(id);
      if (price === undefined) throw new Error("That decoration is not available.");
      if (state.owned.includes(id)) throw new Error("You already own this decoration.");
      if (state.balance < price) throw new Error("Not enough Rozaki yet.");
      const next: DemoState = {
        ...state,
        balance: state.balance - price,
        owned: [...state.owned, id],
        ledger: [demoLine("purchase", -price, "Bought a decoration"), ...state.ledger],
      };
      writeDemo(next);
      return { balance: next.balance };
    },

    async equip(id) {
      const state = readDemo();
      if (id !== null && !state.owned.includes(id)) throw new Error("You do not own that decoration yet.");
      writeDemo({ ...state, equipped: id });
    },
  };
}

/* ---------- Shared wallet for the whole app ---------- */

type EconomyStatus = "loading" | "ready" | "unavailable";

export type Economy = {
  api: EconomyApi;
  status: EconomyStatus;
  wallet: Wallet | null;
  /** Re-reads the wallet. Safe to call as often as needed. */
  refresh: () => Promise<void>;
  /** The last increase, shown briefly as a "+N" next to the balance. */
  gain: { amount: number; key: number } | null;
};

const idleApi: EconomyApi = {
  wallet: async () => { throw new EconomyUnavailableError(); },
  catalog: async () => [],
  owned: async () => [],
  equipped: async () => null,
  ledger: async () => [],
  claimDaily: async () => { throw new EconomyUnavailableError(); },
  buy: async () => { throw new EconomyUnavailableError(); },
  equip: async () => { throw new EconomyUnavailableError(); },
};

const EconomyContext = createContext<Economy>({ api: idleApi, status: "unavailable", wallet: null, refresh: async () => undefined, gain: null });

export function useEconomy(): Economy {
  return useContext(EconomyContext);
}

export function EconomyProvider({ session, children }: { session: AppSession; children: ReactNode }) {
  const userId = session.user.id;
  const live = !session.demo && Boolean(supabase);
  const api = useMemo(() => (live ? databaseApi(userId) : demoApi()), [live, userId]);

  const [status, setStatus] = useState<EconomyStatus>("loading");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [gain, setGain] = useState<Economy["gain"]>(null);
  const lastBalance = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await api.wallet();
      const before = lastBalance.current;
      lastBalance.current = next.balance;
      if (before !== null && next.balance > before) setGain({ amount: next.balance - before, key: Date.now() });
      setWallet(next);
      setStatus("ready");
    } catch (error) {
      if (error instanceof EconomyUnavailableError) setStatus("unavailable");
      // Any other problem (offline, a hiccup) keeps showing the last known wallet.
    }
  }, [api]);

  useEffect(() => {
    lastBalance.current = null;
    setStatus("loading");
    void refresh();
  }, [refresh]);

  // Fresh numbers when the person comes back to the tab.
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  // The balance moves the moment Rozaki arrives (messages, achievements), when realtime is on.
  useEffect(() => {
    if (!live || !supabase) return;
    let timer: number | undefined;
    const channel = supabase
      .channel(`wallet-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "wallets", filter: `user_id=eq.${userId}` }, () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => void refresh(), 350);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase?.removeChannel(channel);
    };
  }, [live, userId, refresh]);

  useEffect(() => {
    if (!gain) return;
    const timer = window.setTimeout(() => setGain(null), 2400);
    return () => window.clearTimeout(timer);
  }, [gain]);

  const value = useMemo<Economy>(() => ({ api, status, wallet, refresh, gain }), [api, status, wallet, refresh, gain]);
  return createElement(EconomyContext.Provider, { value }, children);
}

/** What an achievement pays, by rarity. Mirrors rozaki_achievement_reward in the database (the database is what really pays). */
const ACHIEVEMENT_REWARDS: Record<string, number> = {
  common: 25,
  uncommon: 50,
  rare: 100,
  epic: 200,
  legendary: 500,
  mythical: 1000,
  secret: 300,
  limited: 300,
};

export const achievementReward = (rarity: string) => ACHIEVEMENT_REWARDS[rarity.toLowerCase()] ?? 25;

/** 1,250 style numbers. */
export const formatRozaki = (value: number) => value.toLocaleString("en-US");
