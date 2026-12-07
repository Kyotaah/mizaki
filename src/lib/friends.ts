import { supabase } from "./supabase";

export type FriendPerson = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

export type Friendship = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
  created_at: string;
  accepted_at: string | null;
  person: FriendPerson;
};

function db() {
  if (!supabase) throw new Error("Friends need a connected MIZAKI account.");
  return supabase;
}

function otherId(row: Pick<Friendship, "requester_id" | "addressee_id">, userId: string) {
  return row.requester_id === userId ? row.addressee_id : row.requester_id;
}

/** Loads incoming/outgoing requests and accepted friends for the signed-in member. */
export async function listFriendships(userId: string): Promise<Friendship[]> {
  const { data, error } = await db()
    .from("friendships")
    .select("id, requester_id, addressee_id, status, created_at, accepted_at")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .order("created_at", { ascending: false });

  if (error) throw error;
  const rows = (data ?? []) as Omit<Friendship, "person">[];
  if (!rows.length) return [];

  const ids = [...new Set(rows.map((row) => otherId(row, userId)))];
  const { data: people, error: peopleError } = await db()
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", ids);

  if (peopleError) throw peopleError;
  const byId = new Map(((people ?? []) as FriendPerson[]).map((person) => [person.id, person]));

  return rows.flatMap((row) => {
    const person = byId.get(otherId(row, userId));
    return person ? [{ ...row, person }] : [];
  });
}

/** Prefix-searches public usernames. Usernames are restricted to letters, digits and underscores. */
export async function searchMembers(query: string, ownId: string): Promise<FriendPerson[]> {
  const term = query.trim().replace(/^@+/, "").replace(/[^a-zA-Z0-9_]/g, "").slice(0, 20);
  if (term.length < 2) return [];

  const { data, error } = await db()
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .ilike("username", `${term}%`)
    .neq("id", ownId)
    .order("username", { ascending: true })
    .limit(8);

  if (error) throw error;
  return (data ?? []) as FriendPerson[];
}

export async function sendFriendRequest(requesterId: string, addresseeId: string): Promise<void> {
  const { error } = await db()
    .from("friendships")
    .insert({ requester_id: requesterId, addressee_id: addresseeId, status: "pending" });
  if (error) throw error;
}

export async function acceptFriendRequest(friendshipId: string, userId: string): Promise<void> {
  const { error } = await db()
    .from("friendships")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", friendshipId)
    .eq("addressee_id", userId)
    .eq("status", "pending");
  if (error) throw error;
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  const { error } = await db().from("friendships").delete().eq("id", friendshipId);
  if (error) throw error;
}

export function friendError(error: unknown): string {
  const message = typeof error === "object" && error !== null && "message" in error
    ? String((error as { message: unknown }).message)
    : "";
  if (/duplicate key|friendships_pair_unique/i.test(message)) {
    return "A request or friendship with this member already exists.";
  }
  if (/row-level security|permission denied/i.test(message)) {
    return "You do not have permission to do that.";
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return "Cannot reach MIZAKI right now. Check your connection.";
  }
  return message || "Something went wrong. Please try again.";
}
