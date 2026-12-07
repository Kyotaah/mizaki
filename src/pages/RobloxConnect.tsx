
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import {
  Search, Gamepad2, ExternalLink, BadgeCheck,
  CalendarDays, CircleAlert, LoaderCircle, UserRound,
  ShieldCheck, Copy, Check, Clock, RefreshCw, ChevronRight
} from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { RobloxActivityCard, type RobloxActivity } from "../components/RobloxActivityCard";
import { PlusMark } from "../components/RobloxShowcase";
import { haptic } from "../lib/haptics";
import { loadRobloxPlus, saveRobloxPlus, timeAgo, useShowcase } from "../lib/showcase";

interface RobloxPlayer {
  id: number;
  username: string;
  displayName: string;
  description: string;
  avatarUrl: string | null;
  created: string | null;
  isBanned: boolean;
  hasVerifiedBadge: boolean;
  profileUrl: string;
}

interface LinkedAccount {
  roblox_user_id: number;
  roblox_username: string;
  roblox_verified_at: string;
  /** The member's MIZAKI username, for the link to their public profile. */
  username?: string;
}

interface RobloxAltAccount {
  id: string;
  roblox_user_id: number;
  roblox_username: string;
  roblox_verified_at: string;
}

export function RobloxConnect() {
  const [username, setUsername] = useState("");
  const [player, setPlayer] = useState<RobloxPlayer | null>(null);
  const [activity, setActivity] = useState<RobloxActivity | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityUpdatedAt, setActivityUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [linked, setLinked] = useState<LinkedAccount | null>(null);
  const [altAccounts, setAltAccounts] = useState<RobloxAltAccount[]>([]);
  const [accountType, setAccountType] = useState<"main" | "alt">("main");
  const [accountsBusy, setAccountsBusy] = useState(false);
  const [confirmRemoveAltId, setConfirmRemoveAltId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);
  const [memberId, setMemberId] = useState<string | undefined>();
  const [plus, setPlus] = useState(false);
  const [toast, setToast] = useState("");
  const showcase = useShowcase(memberId, linked?.roblox_user_id);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!supabase) return;

    async function loadLinked() {
      const { data: { user } } = await supabase!.auth.getUser();
      if (!user) return;
      setMemberId(user.id);

      const { data } = await supabase!
        .from("profiles")
        .select("roblox_user_id, roblox_username, roblox_verified_at, username")
        .eq("id", user.id)
        .maybeSingle();

      if (data?.roblox_user_id) {
        const account = data as LinkedAccount;
        setLinked(account);
        setAccountType("alt");
        loadRobloxPlus(user.id).then(setPlus);
        try {
          const response = await fetch(`/api/roblox/user?username=${encodeURIComponent(account.roblox_username)}`);
          if (response.ok) setPlayer(await response.json() as RobloxPlayer);
        } catch {
          // The linked account summary remains available if Roblox is temporarily unavailable.
        }
      }
      await loadAccountList();
    }

    loadLinked();
  }, []);

  useEffect(() => {
    const robloxUserId = player?.id;
    if (!robloxUserId) {
      setActivity(null);
      setActivityUpdatedAt(null);
      setActivityLoading(false);
      return;
    }

    const encodedRobloxUserId = encodeURIComponent(String(robloxUserId));
    let cancelled = false;
    let inFlight = false;
    setActivityLoading(true);

    async function loadActivity() {
      if (cancelled || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;

      try {
        const response = await fetch(`/api/roblox/presence?userId=${encodedRobloxUserId}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Activity unavailable");
        const data = await response.json() as RobloxActivity;
        if (!cancelled) {
          setActivity(data);
          setActivityUpdatedAt(new Date());
        }
      } catch {
        // Preserve the last successful result if Roblox has a temporary outage.
        if (!cancelled) {
          setActivity((current) => current ?? {
            status: "unavailable",
            lastLocation: null,
            gameName: null,
            gameUrl: null,
          });
        }
      } finally {
        inFlight = false;
        if (!cancelled) setActivityLoading(false);
      }
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadActivity();
    };

    void loadActivity();
    const interval = window.setInterval(() => void loadActivity(), 20_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [player?.id]);

  useEffect(() => {
    if (!expiresAt) {
      setSecondsLeft(0);
      return;
    }

    const update = () => {
      setSecondsLeft(
        Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000))
      );
    };

    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  async function loadAccountList() {
    if (!supabase) return;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const response = await fetch("/api/roblox/accounts", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store",
    });
    if (!response.ok) return;
    const data = await response.json() as { main: LinkedAccount | null; alts: RobloxAltAccount[] };
    setLinked(data.main);
    setAltAccounts(data.alts || []);
    setAccountType(data.main ? "alt" : "main");
  }

  async function apiPost(path: string, body: object = {}) {
    if (!supabase) throw new Error("MIZAKI authentication is unavailable.");

    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      throw new Error("Please sign in to MIZAKI first.");
    }

    const response = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

 if (!response.ok) {
  throw new Error(
    `${data.error || "Request failed."} (HTTP ${response.status})\n${data.details || ""}`
  );
}

    return data;
  }

  async function searchPlayer(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || loading) return;

    setLoading(true);
    setError("");
    setPlayer(null);

    try {
      const response = await fetch(
        `/api/roblox/user?username=${encodeURIComponent(username.trim())}`
      );
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Player lookup failed.");
      setPlayer(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function startVerification() {
    if (!player || busy) return;

    setBusy(true);
    setVerifyMessage("");

    try {
      const data = await apiPost("/api/roblox/verification/start", {
        username: player.username,
        accountType,
      });

      setCode(data.code);
      setExpiresAt(data.expiresAt);
      setVerifyMessage("Code generated! Add it to your Roblox profile description.");
    } catch (err) {
      setVerifyMessage(
        err instanceof Error ? err.message : "Could not generate code."
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmVerification() {
    if (busy || !code || secondsLeft <= 0) return;

    setBusy(true);
    setVerifyMessage("");

    try {
      const data = await apiPost("/api/roblox/verification/confirm");

      if (data.accountType === "main") {
        setLinked({ roblox_user_id: data.robloxUserId, roblox_username: data.robloxUsername, roblox_verified_at: data.verifiedAt });
      }
      await loadAccountList();

      setCode("");
      setExpiresAt("");
      setVerifyMessage(data.accountType === "alt" ? "Alternative Roblox account added!" : "Main Roblox account updated!");
    } catch (err) {
      setVerifyMessage(
        err instanceof Error ? err.message : "Verification failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function promoteAltAccount(altAccountId: string) {
    if (accountsBusy) return;
    setAccountsBusy(true);
    try {
      await apiPost("/api/roblox/accounts/main", { altAccountId });
      await loadAccountList();
      setVerifyMessage("Main account updated. Your previous main is now an alternative account.");
    } catch (err) {
      setVerifyMessage(err instanceof Error ? err.message : "Could not change your main account.");
    } finally { setAccountsBusy(false); }
  }

  async function removeAltAccount(altAccountId: string) {
    if (confirmRemoveAltId !== altAccountId) {
      setConfirmRemoveAltId(altAccountId);
      return;
    }
    if (accountsBusy || !supabase) return;
    setAccountsBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Please sign in again.");
      const response = await fetch("/api/roblox/accounts/alt", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ altAccountId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not remove alternative account.");
      await loadAccountList();
      setConfirmRemoveAltId(null);
    } catch (err) {
      setVerifyMessage(err instanceof Error ? err.message : "Could not remove alternative account.");
    } finally { setAccountsBusy(false); }
  }

  async function togglePlus() {
    if (!memberId) return;
    const next = !plus;
    haptic(10);
    setPlus(next);
    try {
      await saveRobloxPlus(memberId, next);
      setToast(next ? "Roblox Plus sign is on." : "Roblox Plus sign is off.");
    } catch (err) {
      setPlus(!next);
      setToast(err instanceof Error ? err.message : "Could not save that.");
    }
  }

  async function refreshBadges() {
    if (showcase.refreshing) return;
    haptic(10);
    try {
      const result = await showcase.refresh();
      if (result.refreshed) setToast("Roblox badges updated.");
      else if (result.retryAfterSeconds > 0) setToast(`Already up to date. Try again in ${Math.max(1, Math.ceil(result.retryAfterSeconds / 60))} min.`);
      else setToast("Already up to date.");
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Roblox badges could not be refreshed.");
    }
  }

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setVerifyMessage("Copy failed. Please select and copy the code manually.");
    }
  }

  const verifyFailed = /fail|could not|please|unavailable|expired|error|http/i.test(verifyMessage);
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="roblox-page">
      <PageHeader title="Roblox" subtitle="Find players, explore public profiles and link your own Roblox account." />

      <form className="roblox-search" onSubmit={searchPlayer} role="search">
        <label className="field">
          <Search size={18} />
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Roblox username"
            aria-label="Roblox username"
            maxLength={20}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <button className="btn btn-primary" type="submit" disabled={loading || !username.trim()}>
          {loading && <LoaderCircle size={17} className="spin" />}
          {loading ? "Searching…" : "Find player"}
        </button>
      </form>

      {error && (
        <div className="banner banner-error" role="alert">
          <CircleAlert size={18} />
          <div>{error}</div>
        </div>
      )}

      <div className="stack roblox-results">
        {linked && (
          <section className="group" aria-label="Linked Roblox account">
            <div className="row has-tile">
              <span className="tile tile-green"><ShieldCheck size={17} /></span>
              <span className="row-body">
                <span className="row-title">Roblox account linked</span>
                <span className="row-sub">@{linked.roblox_username} · ID {linked.roblox_user_id} · verified {new Date(linked.roblox_verified_at).toLocaleDateString()}</span>
              </span>
              <span className="chip chip-green"><Check size={13} /> Verified</span>
            </div>
          </section>
        )}
        {linked && (
          <section aria-label="Alternative Roblox accounts">
            <h2 className="group-title">Your Roblox accounts</h2>
            <div className="group">
              <div className="row has-tile">
                <span className="tile tile-indigo"><ShieldCheck size={17} /></span>
                <span className="row-body">
                  <span className="row-title">@{linked.roblox_username}</span>
                  <span className="row-sub">Main account · ID {linked.roblox_user_id}</span>
                </span>
                <span className="chip chip-green">Main</span>
              </div>
              {altAccounts.map((account) => (
                <div className="row has-tile" key={account.id}>
                  <span className="tile tile-red"><UserRound size={17} /></span>
                  <span className="row-body">
                    <span className="row-title">@{account.roblox_username}</span>
                    <span className="row-sub">Alternative · ID {account.roblox_user_id}</span>
                  </span>
                  <button type="button" className="btn btn-tinted btn-sm" onClick={() => void promoteAltAccount(account.id)} disabled={accountsBusy}>Make main</button>
                  {confirmRemoveAltId === account.id ? (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void removeAltAccount(account.id)} disabled={accountsBusy}>Confirm</button>
                      <button type="button" className="btn btn-gray btn-sm" onClick={() => setConfirmRemoveAltId(null)} disabled={accountsBusy}>Cancel</button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-gray btn-sm" onClick={() => void removeAltAccount(account.id)} disabled={accountsBusy}>Remove</button>
                  )}
                </div>
              ))}
              {altAccounts.length === 0 && <p className="group-footer">No alternative accounts linked yet.</p>}
            </div>
          </section>
        )}

        {linked && (
          <section aria-labelledby="showcase-title">
            <h2 className="group-title" id="showcase-title">On your profile</h2>
            <div className="group">
              <div className="row has-tile">
                <span className="tile tile-clear"><PlusMark size={30} /></span>
                <span className="row-body">
                  <span className="row-title" id="plus-label">Roblox Plus sign</span>
                  <span className="row-sub">Roblox doesn't let apps check Plus, so this is your word. It shows as set by you.</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={plus}
                  aria-labelledby="plus-label"
                  className={`switch ${plus ? "on" : ""}`}
                  onClick={togglePlus}
                >
                  <i />
                </button>
              </div>
              <button type="button" className="row has-tile" onClick={refreshBadges} disabled={showcase.refreshing}>
                <span className="tile tile-blue"><RefreshCw size={17} className={showcase.refreshing ? "spin" : undefined} /></span>
                <span className="row-body">
                  <span className="row-title">Refresh Roblox badges</span>
                  <span className="row-sub">
                    {showcase.refreshing
                      ? "Asking Roblox…"
                      : showcase.fetchedAt
                        ? `Main account only. Updated ${timeAgo(showcase.fetchedAt)}, and it refreshes on its own every few hours.`
                        : "Not loaded yet."}
                  </span>
                </span>
              </button>
              {linked.username && (
                <Link className="row has-tile" to={`/u/${linked.username}`}>
                  <span className="tile tile-indigo"><UserRound size={17} /></span>
                  <span className="row-body"><span className="row-title">See your public profile</span></span>
                  <ChevronRight size={16} className="row-chevron" />
                </Link>
              )}
            </div>
          </section>
        )}

        {player && (
          <>
            <section className="roblox-card" aria-label="Player">
              <div className="roblox-cover" />
              <div className="roblox-player">
                {player.avatarUrl ? (
                  <img className="roblox-avatar" src={player.avatarUrl} alt="Roblox avatar" />
                ) : (
                  <span className="roblox-avatar roblox-avatar-empty"><UserRound size={40} /></span>
                )}
                <div className="roblox-name">
                  <h2>{player.displayName}</h2>
                  {player.hasVerifiedBadge && <BadgeCheck size={21} className="roblox-badge" aria-label="Verified on Roblox" />}
                </div>
                <span className="profile-handle">@{player.username} · ID {player.id}</span>
                {player.description && <p className="roblox-description">{player.description}</p>}
                <div className="profile-preview-meta">
                  <span className="chip"><UserRound size={14} /> Public profile</span>
                  {player.created && <span className="chip"><CalendarDays size={14} /> Joined {new Date(player.created).toLocaleDateString()}</span>}
                  {player.isBanned && <span className="chip chip-red">Account banned</span>}
                </div>
              </div>
              <div className="group roblox-links">
                <a className="row" href={player.profileUrl} target="_blank" rel="noreferrer">
                  <span className="row-body"><span className="row-title">View Roblox profile</span></span>
                  <ExternalLink size={16} className="row-chevron" />
                </a>
              </div>
            </section>

            <RobloxActivityCard activity={activity} loading={activityLoading} updatedAt={activityUpdatedAt} />

            <section aria-labelledby="verify-title" className="verify-section">
                <h2 className="group-title" id="verify-title">{linked ? "Add or change a Roblox account" : "Verify ownership"}</h2>
                <div className="group verify-card">
                  <p className="verify-intro">Choose whether this verified Roblox account should be your main or an alternative. Add the private code to its Roblox profile description, then confirm ownership.</p>
                  <div className="auth-actions">
                    <button type="button" className={accountType === "main" ? "btn btn-primary" : "btn btn-tinted"} onClick={() => setAccountType("main")} disabled={busy || Boolean(code)}>Add as Main</button>
                    <button type="button" className={accountType === "alt" ? "btn btn-primary" : "btn btn-tinted"} onClick={() => setAccountType("alt")} disabled={busy || Boolean(code) || !linked}>Add as Alt</button>
                  </div>

                  {!code ? (
                    <button className="btn btn-primary btn-block btn-lg" onClick={startVerification} disabled={busy}>
                      {busy ? <LoaderCircle size={18} className="spin" /> : <ShieldCheck size={18} />}
                      Get verification code
                    </button>
                  ) : (
                    <>
                      <div className="code-box">
                        <strong>{code}</strong>
                        <button type="button" className="btn btn-tinted btn-sm" onClick={copyCode}>
                          {copied ? <Check size={15} /> : <Copy size={15} />}
                          {copied ? "Copied" : "Copy"}
                        </button>
                      </div>

                      <div className={`chip countdown ${secondsLeft > 0 ? "" : "chip-red"}`} role="timer">
                        <Clock size={14} />
                        {secondsLeft > 0 ? `Expires in ${minutes}:${seconds}` : "Code expired. Get a new one."}
                      </div>

                      <ol className="steps">
                        <li>Copy the code above.</li>
                        <li>Open your Roblox profile and edit your About description.</li>
                        <li>Paste the code into the description and save it.</li>
                        <li>Come back here and confirm ownership.</li>
                      </ol>

                      <div className="auth-actions">
                        <button type="button" className="btn btn-primary btn-block btn-lg" onClick={confirmVerification} disabled={busy || secondsLeft <= 0}>
                          {busy ? <LoaderCircle size={18} className="spin" /> : <Check size={18} />}
                          Confirm ownership
                        </button>
                        <a className="btn btn-gray btn-block" href={player.profileUrl} target="_blank" rel="noreferrer">
                          Open Roblox profile <ExternalLink size={15} />
                        </a>
                        {secondsLeft <= 0 && (
                          <button type="button" className="btn btn-tinted btn-block" onClick={startVerification} disabled={busy}>
                            <RefreshCw size={16} /> Get a new code
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {verifyMessage && (
                    <div className={`banner ${verifyFailed ? "banner-error" : "banner-success"} pre-line`} role="status">{verifyMessage}</div>
                  )}
                </div>
              </section>
          </>
        )}
      </div>

      {!player && !loading && !error && (
        <div className="empty">
          <span className="tile tile-xl tile-red"><Gamepad2 size={28} /></span>
          <b>Ready to find a player?</b>
          <span>Search a Roblox username to see their public profile and start verification.</span>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
