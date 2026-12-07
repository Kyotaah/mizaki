
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { DecoratedAvatar, ProfileAura, decorationInfo, profileTone } from "../components/decorations";
import {
  Camera,
  ChevronRight,
  Gamepad2,
  ImagePlus,
  Trash2,
  UserRound,
  X,
} from "lucide-react";

import type { AppSession } from "../lib/auth";
import { useEconomy, loadDecorationFor } from "../lib/rozaki";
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
  const [lightboxClosing, setLightboxClosing] = useState(false);
  const lightboxClosingRef = useRef(false);
  const lightboxCloseTimer = useRef<number | null>(null);
  const [decoration, setDecoration] = useState<string | null>(null);
  const { api } = useEconomy();

  function openAvatarLightbox(src: string) {
    if (lightboxCloseTimer.current !== null) window.clearTimeout(lightboxCloseTimer.current);
    lightboxClosingRef.current = false;
    setLightboxClosing(false);
    setZoomedImage(src);
  }

  function closeAvatarLightbox() {
    if (!zoomedImage || lightboxClosingRef.current) return;
    lightboxClosingRef.current = true;
    setLightboxClosing(true);
    lightboxCloseTimer.current = window.setTimeout(() => {
      setZoomedImage(null);
      setLightboxClosing(false);
      lightboxClosingRef.current = false;
      lightboxCloseTimer.current = null;
    }, 220);
  }

  useEffect(() => () => {
    if (lightboxCloseTimer.current !== null) window.clearTimeout(lightboxCloseTimer.current);
  }, []);

  useEffect(() => {
    if (!zoomedImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAvatarLightbox();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [zoomedImage]);

  // The decoration being worn comes from the shop, so it is read separately from the profile fields.
  useEffect(() => {
    let current = true;
    const read = session.demo ? api.equipped() : loadDecorationFor(session.user.id);
    read.then((id) => current && setDecoration(id)).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, session.demo, session.user.id]);

  useEffect(() => {
    loadProfile(session.user.id, session.user.email)
      .then(setProfile)
      .catch((e) => setNotice(e.message));
  }, [session.user.id, session.user.email]);

  if (!profile) {
    return (
      <div className="profile-page">
        <PageHeader title="Profile" />
        {notice ? (
          <div className="banner banner-error">Couldn't load your profile. {notice}</div>
        ) : (
          <div className="profile-layout" aria-busy="true" aria-label="Loading your profile">
            <div className="skeleton skeleton-card" />
            <div className="skeleton skeleton-card" />
          </div>
        )}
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

  const failed = /fail|could not|couldn't|unable|error|invalid|denied|too large|not allowed/i.test(notice);

  return (
    <div className="profile-page">
      <PageHeader title="Profile" subtitle="This is how other players see you across MIZAKI." />

      <div className="profile-layout">
        <section className={`profile-preview-card ${decoration ? "has-deco" : ""}`} style={profileTone(decoration)} aria-label="Profile preview">
          <div
            className="profile-cover"
            style={profile.banner_url ? { backgroundImage: `url("${profile.banner_url}")` } : undefined}
          >
            <ProfileAura decoration={decoration} />
            <label className={`chip chip-glass profile-cover-button ${busy ? "is-disabled" : ""}`}>
              <ImagePlus size={15} />
              {profile.banner_url ? "Change banner" : "Add banner"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={busy}
                hidden
                onChange={(e) => handleFileChange(e, "banner")}
              />
            </label>
          </div>

          <div className="profile-avatar-wrap">
            <DecoratedAvatar as="div" block className="profile-avatar" size={88} decoration={decoration}>
              {profile.avatar_url ? (
                <button
                  type="button"
                  className="profile-avatar-image"
                  onClick={() => openAvatarLightbox(profile.avatar_url!)}
                  aria-label="View avatar full size"
                >
                  <img src={profile.avatar_url} alt="" />
                </button>
              ) : (
                <span className="profile-avatar-letter">{(profile.display_name || "M").slice(0, 1).toUpperCase()}</span>
              )}
              <label className={`profile-avatar-edit ${busy ? "is-disabled" : ""}`} title="Change avatar">
                <Camera size={14} />
                <span className="sr-only">Change avatar</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  disabled={busy}
                  hidden
                  onChange={(e) => handleFileChange(e, "avatar")}
                />
              </label>
            </DecoratedAvatar>
          </div>

          <div className="profile-preview-body">
            <h2>{profile.display_name}</h2>
            <span className="profile-handle">@{profile.username}</span>
            <p>{profile.bio || "No bio yet. Add one so players know who you are."}</p>
            <div className="profile-preview-meta">
              <span className="chip"><UserRound size={14} /> MIZAKI player</span>
              <span className="chip"><Gamepad2 size={14} /> Gamer</span>
            </div>
          </div>

          <div className="group profile-links">
            <Link to="/shop" className="row">
              <span className="row-body"><span className="row-title">Avatar decoration</span></span>
              <span className="row-value">{decorationInfo(decoration)?.name ?? "None"}</span>
              <ChevronRight size={16} className="row-chevron" />
            </Link>
            <Link to={`/u/${encodeURIComponent(profile.username)}`} className="row">
              <span className="row-body"><span className="row-title">View public profile</span></span>
              <ChevronRight size={16} className="row-chevron" />
            </Link>
            {profile.banner_url && (
              <button type="button" className="row row-danger" onClick={() => void removeMedia("banner")} disabled={busy}>
                <span className="row-body"><span className="row-title">Remove banner</span></span>
                <Trash2 size={16} />
              </button>
            )}
            {profile.avatar_url && (
              <button type="button" className="row row-danger" onClick={() => void removeMedia("avatar")} disabled={busy}>
                <span className="row-body"><span className="row-title">Remove avatar</span></span>
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </section>

        <form className="profile-form" onSubmit={submit}>
          <h2 className="group-title">Your details</h2>
          <div className="group form-group">
            <label className="form-row" htmlFor="pf-name">
              <span>Name</span>
              <input
                id="pf-name"
                maxLength={32}
                value={profile.display_name}
                onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
                placeholder="Display name"
                required
              />
            </label>
            <label className="form-row" htmlFor="pf-username">
              <span>Username</span>
              <span className="at-prefix">@</span>
              <input
                id="pf-username"
                maxLength={24}
                minLength={3}
                pattern="[a-zA-Z0-9_]+"
                autoCapitalize="none"
                spellCheck={false}
                value={profile.username}
                onChange={(e) => setProfile({ ...profile, username: e.target.value.toLowerCase() })}
                placeholder="username"
                required
              />
            </label>
          </div>
          <p className="group-footer">Usernames use letters, numbers and underscores only.</p>

          <h2 className="group-title profile-form-gap">About you</h2>
          <div className="group">
            <textarea
              className="bio-input"
              aria-label="About you"
              maxLength={160}
              value={profile.bio}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
              placeholder="Tell players a little about yourself…"
            />
          </div>
          <p className="group-footer char-count" aria-live="polite">{profile.bio.length} of 160</p>

          {notice && (
            <div className={`banner ${failed ? "banner-error" : "banner-success"}`} role="status">{notice}</div>
          )}

          <button className="btn btn-primary btn-block btn-lg profile-save" disabled={busy}>
            {busy ? "Working…" : "Save changes"}
          </button>
        </form>
      </div>

      {zoomedImage && (
        <div className={`lightbox ${lightboxClosing ? "is-closing" : ""}`} role="dialog" aria-modal="true" aria-label="Avatar" onClick={closeAvatarLightbox}>
          <button type="button" className="icon-button lightbox-close" onClick={closeAvatarLightbox} aria-label="Close image preview">
            <X size={20} />
          </button>
          <img src={zoomedImage} alt="Enlarged profile avatar" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
