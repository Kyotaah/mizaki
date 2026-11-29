
import { useEffect, useState } from "react";
import type { FormEvent, ChangeEvent } from "react";
import { Link } from "react-router-dom";
import {
  Camera,
  ExternalLink,
  Gamepad2,
  Save,
  ShieldCheck,
  UserRound,
  ImagePlus,
  X,
  Trash2,
} from "lucide-react";

import type { AppSession } from "../lib/auth";
import {
  loadProfile,
  saveProfile,
  uploadProfileMedia,
  type MizakiProfile,
} from "../lib/profile";

export function Profile({ session }: { session: AppSession }) {
  const [profile, setProfile] = useState<MizakiProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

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
        error instanceof Error ? error.message : "Could not save profile."
      );
    } finally {
      setBusy(false);
    }
  }

  async function uploadMedia(file: File, type: "avatar" | "banner") {
    setBusy(true);
    setNotice("");

    try {
      const url = await uploadProfileMedia(session.user.id, file, type);

      const updatedProfile = await saveProfile({
        ...currentProfile,
        [type === "avatar" ? "avatar_url" : "banner_url"]: url,
      });

      setProfile(updatedProfile);
      setNotice(
        `${type === "avatar" ? "Avatar" : "Banner"} updated successfully.`
      );
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Image upload failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function removeMedia(type: "avatar" | "banner") {
    setBusy(true);
    setNotice("");

    try {
      const updatedProfile = await saveProfile({
        ...currentProfile,
        [type === "avatar" ? "avatar_url" : "banner_url"]: null,
      });

      setProfile(updatedProfile);
      setNotice(
        `${type === "avatar" ? "Avatar" : "Banner"} removed from your profile.`
      );
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not remove image."
      );
    } finally {
      setBusy(false);
    }
  }

  function handleFileChange(
    e: ChangeEvent<HTMLInputElement>,
    type: "avatar" | "banner"
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";

    if (file) void uploadMedia(file, type);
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
          <div
            className="profile-cover"
            style={
              profile.banner_url
                ? {
                    backgroundImage: `url("${profile.banner_url}")`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : undefined
            }
          >
            <label
              className="profile-media-button"
              style={{
                position: "absolute",
                right: 12,
                top: 12,
                cursor: busy ? "not-allowed" : "pointer",
                opacity: busy ? 0.5 : 1,
              }}
            >
              <ImagePlus size={15} />
              Change banner
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={busy}
                hidden
                onChange={(e) => handleFileChange(e, "banner")}
              />
            </label>

            {profile.banner_url && (
              <button
                type="button"
                onClick={() => void removeMedia("banner")}
                disabled={busy}
                aria-label="Remove banner"
                style={{
                  position: "absolute",
                  right: 12,
                  bottom: 12,
                  cursor: "pointer",
                }}
              >
                <Trash2 size={15} /> Remove
              </button>
            )}
          </div>

          <div className="profile-avatar">
            {profile.avatar_url ? (
              <button
                type="button"
                onClick={() => setZoomedImage(profile.avatar_url)}
                aria-label="Zoom avatar"
                style={{
                  width: "100%",
                  height: "100%",
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  cursor: "zoom-in",
                  overflow: "hidden",
                  borderRadius: "inherit",
                }}
              >
                <img
                  src={profile.avatar_url}
                  alt="Profile avatar"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                  }}
                />
              </button>
            ) : (
              (profile.display_name || "M").slice(0, 1).toUpperCase()
            )}

            <label
              title="Change avatar"
              style={{ cursor: busy ? "not-allowed" : "pointer" }}
            >
              <Camera size={13} />
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={busy}
                hidden
                onChange={(e) => handleFileChange(e, "avatar")}
              />
            </label>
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

            <Link
              to={`/u/${encodeURIComponent(profile.username)}`}
              className="profile-preview-foot"
              style={{ textDecoration: "none" }}
            >
              VIEW PUBLIC PROFILE <ExternalLink size={14} />
            </Link>

            {profile.avatar_url && (
              <button
                type="button"
                onClick={() => void removeMedia("avatar")}
                disabled={busy}
                style={{ marginTop: 12, cursor: "pointer" }}
              >
                <Trash2 size={14} /> Remove avatar
              </button>
            )}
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
            {busy ? "Working…" : "Save changes"}
          </button>
        </form>
      </div>

      {zoomedImage && (
        <div
          role="presentation"
          onClick={() => setZoomedImage(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0,0,0,0.88)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            cursor: "zoom-out",
          }}
        >
          <button
            type="button"
            onClick={() => setZoomedImage(null)}
            aria-label="Close image preview"
            style={{
              position: "absolute",
              top: 20,
              right: 20,
              cursor: "pointer",
            }}
          >
            <X size={24} />
          </button>

          <img
            src={zoomedImage}
            alt="Enlarged profile image"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "100%",
              maxHeight: "85vh",
              objectFit: "contain",
              borderRadius: 12,
              cursor: "default",
            }}
          />
        </div>
      )}
    </div>
  );
}
