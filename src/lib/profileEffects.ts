import { supabase } from "./supabase";
import { PROFILE_EFFECTS } from "../components/profile-effects/catalog";

/**
 * Buying and wearing profile effects. The database does the real work
 * (buy_profile_effect and equip_profile_effect check the balance and ownership);
 * this file only asks. If the database update has not been applied yet, every
 * call reports "unavailable" instead of failing noisily.
 */

export class EffectsUnavailableError extends Error {
  constructor() {
    super("Profile effects need one more database update before they can start.");
    this.name = "EffectsUnavailableError";
  }
}

type DbError = { code?: string; message?: string } | null;

function explain(error: NonNullable<DbError>): Error {
  const code = error.code ?? "";
  const text = error.message ?? "";
  if (code === "PGRST202" || code === "42P01" || code === "PGRST205" || /could not find the function|does not exist|schema cache/i.test(text)) {
    return new EffectsUnavailableError();
  }
  if (code === "P0001" && text) return new Error(text);
  if (code === "28000") return new Error("Please sign in again.");
  return new Error("Something went wrong. Please try again.");
}

function client() {
  if (!supabase) throw new EffectsUnavailableError();
  return supabase;
}

/** Real prices from the database, falling back to the catalogue's own. */
export async function loadEffectPrices(): Promise<Record<string, number>> {
  const prices: Record<string, number> = Object.fromEntries(PROFILE_EFFECTS.map((item) => [item.id, item.price]));
  const { data, error } = await client().from("profile_effects").select("id, price");
  if (error) throw explain(error);
  for (const row of (data ?? []) as { id: string; price: number }[]) prices[row.id] = Number(row.price);
  return prices;
}

export async function loadOwnedEffects(userId: string): Promise<string[]> {
  const { data, error } = await client().from("user_profile_effects").select("effect_id").eq("user_id", userId);
  if (error) throw explain(error);
  return ((data ?? []) as { effect_id: string }[]).map((row) => row.effect_id);
}

export async function buyEffect(id: string): Promise<{ balance: number }> {
  const { data, error } = await client().rpc("buy_profile_effect", { p_id: id });
  if (error) throw explain(error);
  return { balance: Number((data as { balance: number }).balance) };
}

export async function equipEffect(id: string | null): Promise<void> {
  const { error } = await client().rpc("equip_profile_effect", { p_id: id });
  if (error) throw explain(error);
}

/** The effect a member has on. Quietly returns nothing if the database does not have the column yet. */
export async function loadEffectFor(userId: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from("profiles").select("profile_effect_id").eq("id", userId).maybeSingle();
    if (error) return null;
    return (data as { profile_effect_id: string | null } | null)?.profile_effect_id ?? null;
  } catch {
    return null;
  }
}
