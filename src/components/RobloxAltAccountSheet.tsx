import { useEffect, useState } from "react";
import { Award, BadgeCheck, CalendarDays, ExternalLink, Gamepad2, Users } from "lucide-react";
import { Sheet } from "./Sheet";
import { RobloxActivityCard, type RobloxActivity } from "./RobloxActivityCard";

export type PublicRobloxAltAccount = {
  id: string;
  roblox_user_id: number;
  roblox_username: string;
};

type RobloxAccountDetails = {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string;
  hasVerifiedBadge: boolean;
  created: string | null;
  friendsCount: number | null;
  followersCount: number | null;
  followingCount: number | null;
  description: string;
  isBanned: boolean;
};

type BadgeCount = {
  available: boolean;
  count: number | null;
  hasMore: boolean;
};

type Props = {
  account: PublicRobloxAltAccount;
  activity: RobloxActivity | null;
  onClose: () => void;
};

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="roblox-alt-stat">
      <strong>{typeof value === "number" ? value.toLocaleString() : value}</strong>
      <span>{label}</span>
    </div>
  );
}

export function RobloxAltAccountSheet({ account, activity, onClose }: Props) {
  const [details, setDetails] = useState<RobloxAccountDetails | null>(null);
  const [badgeCount, setBadgeCount] = useState<BadgeCount | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setDetails(null);
    setBadgeCount(null);
    setLoading(true);

    async function load() {
      const [profileResult, badgesResult] = await Promise.allSettled([
        fetch("/api/roblox/user?username=" + encodeURIComponent(account.roblox_username), { cache: "no-store" }),
        fetch("/api/roblox/badge-count?userId=" + encodeURIComponent(String(account.roblox_user_id)), { cache: "no-store" }),
      ]);

      if (cancelled) return;

      if (profileResult.status === "fulfilled" && profileResult.value.ok) {
        try {
          setDetails(await profileResult.value.json() as RobloxAccountDetails);
        } catch {
          setDetails(null);
        }
      }

      if (badgesResult.status === "fulfilled" && badgesResult.value.ok) {
        try {
          setBadgeCount(await badgesResult.value.json() as BadgeCount);
        } catch {
          setBadgeCount(null);
        }
      }

      if (!cancelled) setLoading(false);
    }

    void load();
    return () => { cancelled = true; };
  }, [account.roblox_user_id, account.roblox_username]);

  const profileUrl = details?.profileUrl ?? `https://www.roblox.com/users/${account.roblox_user_id}/profile`;
  const badgeValue = !badgeCount?.available || badgeCount.count === null
    ? "–"
    : (badgeCount.count + (badgeCount.hasMore ? "+" : ""));

  return (
    <Sheet title={`@${account.roblox_username}`} onClose={onClose}>
      <div className="roblox-alt-detail-head">
        {details?.avatarUrl ? (
          <img src={details.avatarUrl} alt={`${account.roblox_username}'s Roblox avatar`} />
        ) : (
          <span className="roblox-alt-avatar-fallback"><Gamepad2 size={27} /></span>
        )}
        <div>
          <strong>
            {details?.displayName ?? account.roblox_username}
            {details?.hasVerifiedBadge && <BadgeCheck size={16} className="roblox-badge" aria-label="Verified on Roblox" />}
          </strong>
          <span>@{account.roblox_username} · ID {account.roblox_user_id}</span>
          <span className="chip chip-green"><BadgeCheck size={13} /> Verified alternative account</span>
        </div>
      </div>

      {loading && !details ? (
        <div className="skeleton skeleton-card" aria-busy="true" aria-label="Loading account statistics" />
      ) : (
        <div className="roblox-alt-stat-grid" aria-label="Roblox account statistics">
          <Stat label="Game badges" value={badgeValue} />
          <Stat label="Friends" value={details?.friendsCount ?? "–"} />
          <Stat label="Followers" value={details?.followersCount ?? "–"} />
          <Stat label="Following" value={details?.followingCount ?? "–"} />
          <Stat
            label="Joined Roblox"
            value={details?.created
              ? new Date(details.created).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
              : "–"}
          />
        </div>
      )}

      {badgeCount?.available && badgeCount.hasMore && (
        <p className="group-footer">100+ means Roblox returned more game badges than the first page. This is a quick count preview, not a full badge gallery.</p>
      )}
      {!badgeCount?.available && !loading && (
        <p className="group-footer">Game badge count is unavailable right now. Other public account statistics may still be shown.</p>
      )}

      {activity && <RobloxActivityCard activity={activity} />}

      <div className="roblox-alt-detail-actions">
        {activity?.status === "in_game" && activity.joinUrl ? (
          <a className="btn btn-primary btn-block" href={activity.joinUrl} target="_blank" rel="noreferrer">
            <Gamepad2 size={16} /> Join current server
          </a>
        ) : activity?.status === "in_game" ? (
          <p className="group-footer">Roblox is showing this account in a game, but it isn't sharing a joinable server instance.</p>
        ) : null}
        <a className="btn btn-tinted btn-block" href={profileUrl} target="_blank" rel="noreferrer">
          View Roblox profile <ExternalLink size={15} />
        </a>
      </div>

      {details?.description && <p className="roblox-alt-description">{details.description}</p>}
      {details?.isBanned && <p className="group-footer">Roblox currently marks this account as banned.</p>}
      <p className="group-footer">Public statistics are supplied by Roblox and may be hidden or temporarily unavailable. A server Join link is best-effort and may stop working if the player leaves or privacy settings prevent joining.</p>
    </Sheet>
  );
}
