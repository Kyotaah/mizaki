import { ExternalLink, Gamepad2, Play, Users } from "lucide-react";

export type RobloxActivity = {
  status: "offline" | "online" | "in_game" | "in_studio" | "unavailable";
  lastLocation: string | null;
  gameName: string | null;
  gameUrl: string | null;
  /** Best-effort legacy Roblox deep link to the exact live server instance. */
  joinUrl?: string | null;
  gameThumbnailUrl?: string | null;
  playing?: number | null;
  maxPlayers?: number | null;
  visits?: number | null;
  gameDescription?: string | null;
  creatorName?: string | null;
  genre?: string | null;
};

type Props = {
  activity: RobloxActivity | null;
  loading?: boolean;
  updatedAt?: Date | null;
};

/** What a player is doing on Roblox right now, as a grouped list (used on two pages). */
export function RobloxActivityCard({ activity, loading = false, updatedAt = null }: Props) {
  const unavailable = !activity || activity.status === "unavailable";
  const label = unavailable
    ? "Unavailable"
    : activity.status === "offline"
      ? "Offline"
      : activity.status === "online"
        ? "Online"
        : activity.status === "in_studio"
          ? "Creating in Studio"
          : "Playing";
  const tone = unavailable || activity.status === "offline" ? "off" : activity.status === "in_studio" ? "studio" : "on";
  const detail = unavailable
    ? loading
      ? "Checking…"
      : "Hidden by Roblox privacy settings, or not available right now."
    : activity.status === "offline"
      ? "Offline, or presence isn't shared."
      : activity.status === "online"
        ? "Currently on Roblox."
        : activity.status === "in_studio"
          ? "Building something in Roblox Studio."
          : activity.gameName || activity.lastLocation || "A Roblox experience";

  return (
    <section aria-label="Live Roblox activity">
      <h2 className="group-title">Live activity</h2>
      <div className="group">
        <div className="row has-tile">
          <span className="tile tile-indigo"><Gamepad2 size={17} /></span>
          <span className="row-body">
            <span className="row-title">{label}</span>
            <span className="row-sub">{detail}</span>
          </span>
          <span className={`status-dot ${tone}`} aria-hidden="true" />
        </div>

        {activity && activity.status === "in_game" && (
          <div className="roblox-game">
            {activity.gameThumbnailUrl && <img src={activity.gameThumbnailUrl} alt="" loading="lazy" />}
            <div>
              <b>{activity.gameName || "Roblox experience"}</b>
              {(activity.creatorName || activity.genre) && (
                <span>
                  {activity.creatorName ? `By ${activity.creatorName}` : ""}
                  {activity.creatorName && activity.genre ? " · " : ""}
                  {activity.genre || ""}
                </span>
              )}
              <div className="profile-preview-meta">
                {activity.playing !== null && activity.playing !== undefined && (
                  <span className="chip">
                    <Users size={13} /> {activity.playing.toLocaleString()} playing
                    {typeof activity.maxPlayers === "number" ? ` · ${activity.maxPlayers.toLocaleString()} max` : ""}
                  </span>
                )}
                {typeof activity.visits === "number" && (
                  <span className="chip"><Play size={13} /> {activity.visits.toLocaleString()} visits</span>
                )}
              </div>
              {activity.gameDescription && (
                <p>
                  {activity.gameDescription.length > 220
                    ? `${activity.gameDescription.slice(0, 220).trim()}…`
                    : activity.gameDescription}
                </p>
              )}
              {activity.gameUrl && (
                <a className="btn btn-tinted btn-sm" href={activity.gameUrl} target="_blank" rel="noreferrer">
                  View game <ExternalLink size={14} />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
      <p className="group-footer">
        {updatedAt ? `Checks about every 20 seconds while this page is open. Updated ${updatedAt.toLocaleTimeString()}.` : "Checks about every 20 seconds while this page is open."}
      </p>
    </section>
  );
}
