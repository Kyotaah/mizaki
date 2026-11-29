
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Camera,
  ExternalLink,
  Gamepad2,
  Save,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import type { AppSession } from "../lib/auth";
import {
  loadProfile,
  saveProfile,
  type MizakiProfile,
} from "../lib/profile";

export function Profile({ session }: { session: AppSession }) {
  const [profile, setProfile] = useState<MizakiProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    loadProfile(session.user.id, session.user.email)
      .then(setProfile)
      .catch((e) => setNotice(e.message));
  }, [session.user.id, session.user.email]);

  
  if (!profile) {
    return (
      <div className="loading-card">
        {notice ? `Profile error: ${notice}` : "Loading player profile…"}
      </div>
    );
  }

  // Keep a non-null profile reference for the submit handler.
  const currentProfile = profile;

  async function submit(e: FormEvent) {
    e.preventDefault();

    setBusy(true);
    setNotice("");

    try {
      const updatedProfile = await saveProfile(currentProfile);
      setProfile(updatedProfile);
      setNotice("Profile saved successfully.");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not save profile."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inner-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PLAYER IDENTITY</span>
          <h1>My profile</h1>
          <p>Shape how other players see you across MIZAKI.</p>
        </div>
        <div className="profile-shield">
          <ShieldCheck size={22} />
        </div>
      </div>

      <div className="profile-layout">
        <div className="profile-preview-card">
          <div className="profile-cover" />
          <div className="profile-avatar">
            {(profile.display_name || "M").slice(0, 1).toUpperCase()}
            <span>
              <Camera size={13} />
            </span>
          </div>

          <div className="profile-preview-body">
            <h2>{profile.display_name}</h2>
            <span className="profile-handle">@{profile.username}</span>
            <p>{profile.bio || "No bio yet."}</p>

            <div className="profile-preview-meta">
              <span>
                <UserRound size={14} /> MIZAKI PLAYER
              </span>
              <span>
                <Gamepad2 size={14} /> GAMER
              </span>
            </div>

            <div className="profile-preview-foot">
              PLAYER PROFILE <ExternalLink size={14} />
            </div>
          </div>
        </div>

        <form className="edit-profile-card" onSubmit={submit}>
          <div className="panel-title">
            <div>
              <span className="eyebrow">PERSONAL DETAILS</span>
              <h3>Edit profile</h3>
            </div>
            <span className="private-label">
              <ShieldCheck size={13} /> PRIVATE
            </span>
          </div>

          <label>Display name</label>
          <input
            className="text-input"
            maxLength={32}
            value={profile.display_name}
            onChange={(e) =>
              setProfile({ ...profile, display_name: e.target.value })
            }
            required
          />

          <label>Username</label>
          <div className="username-input">
            <span>@</span>
            <input
              className="text-input"
              maxLength={24}
              minLength={3}
              pattern="[a-zA-Z0-9_]+"
              value={profile.username}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  username: e.target.value.toLowerCase(),
                })
              }
              required
            />
          </div>

          <small className="field-help">
            Letters, numbers and underscores only.
          </small>

          <label>About you</label>
          <textarea
            className="text-input bio-input"
            maxLength={160}
            value={profile.bio}
            onChange={(e) =>
              setProfile({ ...profile, bio: e.target.value })
            }
            placeholder="Tell players a little about yourself…"
          />

          <div className="char-count">{profile.bio.length}/160</div>

          {notice && <div className="form-message">{notice}</div>}

          <button className="primary-button save-button" disabled={busy}>
            <Save size={16} />
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
      </div>
    </div>
  );
}