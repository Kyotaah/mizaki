import { useEffect, useState } from "react";
import { ArrowUpRight, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import type { PersonRow } from "../lib/chat";
import { supabase } from "../lib/supabase";
import { profileAppearanceStyle } from "../lib/profile";
import { Avatar } from "./Avatar";
import { Sheet } from "./Sheet";

type Props = {
  person: PersonRow | null;
  onClose: () => void;
};

type ProfileDetails = {
  bio: string;
  banner_url: string | null;
  profile_appearance: unknown;
};

/** A quick profile card that keeps people inside the current chat. */
export function QuickProfilePreview({ person, onClose }: Props) {
  const [details, setDetails] = useState<ProfileDetails>({
    bio: "",
    banner_url: null,
    profile_appearance: null,
  });

  useEffect(() => {
    if (!person) return;
    let cancelled = false;
    setDetails({ bio: "", banner_url: null, profile_appearance: null });
    if (!supabase) return;

    void Promise.resolve(
      supabase
        .from("profiles")
        .select("bio, banner_url, profile_appearance")
        .eq("id", person.id)
        .maybeSingle()
    ).then(({ data, error }) => {
        if (cancelled || error || !data) return;
        setDetails({
          bio: typeof data.bio === "string" ? data.bio : "",
          banner_url: typeof data.banner_url === "string" ? data.banner_url : null,
          profile_appearance: data.profile_appearance ?? null,
        });
      }).catch(() => undefined);

    return () => { cancelled = true; };
  }, [person?.id]);

  if (!person) return null;

  const displayName = person.display_name || person.username || "MIZAKI member";

  return (
    <Sheet title="Profile preview" onClose={onClose} className="quick-profile-sheet">
      <div className="quick-profile-preview" style={profileAppearanceStyle(details.profile_appearance)}>
        <div className="quick-profile-banner">
          {details.banner_url && <img src={details.banner_url} alt="" loading="lazy" />}
        </div>
        <div className="quick-profile-identity">
          <Avatar name={displayName} src={person.avatar_url} size={72} decoration={person.decoration_id} />
          <div className="quick-profile-copy">
            <strong>{displayName}</strong>
            <span>@{person.username}</span>
          </div>
        </div>
        {details.bio ? (
          <p className="quick-profile-bio">{details.bio}</p>
        ) : (
          <p className="quick-profile-bio quick-profile-empty">No bio yet.</p>
        )}
        <div className="quick-profile-actions">
          <Link
            className="btn btn-primary"
            to={`/u/${encodeURIComponent(person.username)}`}
            onClick={onClose}
          >
            <UserRound size={16} /> Public Profile <ArrowUpRight size={15} />
          </Link>
        </div>
      </div>
    </Sheet>
  );
}
