
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { Sheet } from "../components/Sheet";
import { DecoratedAvatar, ProfileAura, decorationInfo, profileTone } from "../components/decorations";
import { ProfileEffectLayer } from "../components/profile-effects/ProfileEffectLayer";
import { loadEffectFor } from "../lib/profileEffects";
import {
  Camera,
  KeyRound,
  Sparkles,
  ChevronRight,
  ChevronDown,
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
  changeUsernameWithPassword,
  profileAppearanceStyle,
  type MizakiProfile,
} from "../lib/profile";

function hexToHsl(hex: string): [number, number, number] {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "172033";
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}
function hslToHex(h: number, s: number, l: number): string {
  const saturation = s / 100, lightness = l / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lightness - chroma / 2;
  const [r, g, b] = h < 60 ? [chroma, x, 0] : h < 120 ? [x, chroma, 0] : h < 180 ? [0, chroma, x] : h < 240 ? [0, x, chroma] : h < 300 ? [x, 0, chroma] : [chroma, 0, x];
  return "#" + [r, g, b].map((part) => Math.round((part + m) * 255).toString(16).padStart(2, "0")).join("");
}

export function Profile({ session, embedded = false }: { session: AppSession; embedded?: boolean }) {
  const [profile, setProfile] = useState<MizakiProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [lightboxClosing, setLightboxClosing] = useState(false);
  const lightboxClosingRef = useRef(false);
  const lightboxCloseTimer = useRef<number | null>(null);
  const [decoration, setDecoration] = useState<string | null>(null);
  const [effect, setEffect] = useState<string | null>(null);
  const [savedUsername, setSavedUsername] = useState<string | null>(null);
  const [usernamePasswordOpen, setUsernamePasswordOpen] = useState(false);
  const [usernamePassword, setUsernamePassword] = useState("");
  const [usernamePasswordError, setUsernamePasswordError] = useState("");
  const [appearanceSectionsOpen, setAppearanceSectionsOpen] = useState({
    colors: true,
    effects: false,
    layout: false,
  });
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
    if (!session.demo) loadEffectFor(session.user.id).then((id) => current && setEffect(id));
    return () => {
      current = false;
    };
  }, [api, session.demo, session.user.id]);

  useEffect(() => {
    loadProfile(session.user.id, session.user.email)
      .then((loaded) => {
        setProfile(loaded);
        setSavedUsername(loaded.username);
      })
      .catch((e) => setNotice(e.message));
  }, [session.user.id, session.user.email]);

  if (!profile) {
    return (
      <div className="profile-page">
        {!embedded && <PageHeader title="Profile" />}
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

  async function saveCurrentProfile() {
    setBusy(true);
    setNotice("");
    try {
      const updatedProfile = await saveProfile(currentProfile);
      setProfile(updatedProfile);
      setSavedUsername(updatedProfile.username);
      setNotice("Profile saved successfully.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setNotice("");
    if (!session.demo && savedUsername !== null && currentProfile.username !== savedUsername) {
      setUsernamePassword("");
      setUsernamePasswordError("");
      setUsernamePasswordOpen(true);
      return;
    }
    await saveCurrentProfile();
  }

  async function confirmUsernameChange() {
    if (!profile || !usernamePassword || busy) return;
    setBusy(true);
    setUsernamePasswordError("");
    setNotice("");
    try {
      const verifiedUsername = await changeUsernameWithPassword(profile.username, usernamePassword);
      const updatedProfile = await saveProfile({ ...profile, username: verifiedUsername });
      setProfile(updatedProfile);
      setSavedUsername(updatedProfile.username);
      setUsernamePasswordOpen(false);
      setUsernamePassword("");
      setNotice("Username verified and profile saved.");
    } catch (error) {
      setUsernamePasswordError(error instanceof Error ? error.message : "Could not verify your password.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadMedia(file: File, type: "avatar" | "banner") {
    setBusy(true);
    setNotice("");

    try {
      await uploadProfileMedia(session.user.id, file, type);
      setNotice(
        `${type === "avatar" ? "Avatar" : "Banner"} received. It will appear after MIZAKI safety review.`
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
    <div className={`profile-page ${embedded ? "profile-page-embedded" : ""}`}>
      {!embedded && <PageHeader title="Profile" subtitle="This is how other players see you across MIZAKI." />}

      <div className="profile-layout">
        <section className="profile-preview-card profile-studio-preview" style={{ ...profileAppearanceStyle(profile.profile_appearance), ...profileTone(decoration) } as React.CSSProperties} data-profile-effect={profile.profile_appearance.effect} data-profile-layout={profile.profile_appearance.layout} aria-label="Live profile preview">
          <div
            className="profile-cover"
            style={profile.banner_url ? { backgroundImage: `url("${profile.banner_url}")` } : undefined}
          >
            <ProfileAura decoration={decoration} />
            <ProfileEffectLayer effect={effect} />
            <label className={`chip chip-glass profile-cover-button ${busy ? "is-disabled" : ""}`} style={{ position: "absolute", inset: "auto 12px 12px auto" }}>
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
          <div className="profile-details-fields">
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
                maxLength={20}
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

          </div>
          <div className="profile-appearance-fields">
          <h2 className="group-title profile-form-gap">Profile appearance</h2>
          <section className="profile-appearance-editor" aria-label="Free-form profile appearance editor">
            <div className="profile-editor-intro">
              <span className="tile tile-purple"><Sparkles size={17} /></span>
              <div><b>Make it yours</b><small>Customize your profile while keeping it safe and readable.</small></div>
            </div>
            <div className="profile-colors-toggle-row">
              <span><b>Colors & gradients</b><small>Use your own colors instead of your selected MIZAKI theme.</small></span>
              <button type="button" role="switch" aria-label="Custom profile colors and gradients"
                aria-checked={profile.profile_appearance.colorsEnabled}
                className={`switch ${profile.profile_appearance.colorsEnabled ? "on" : ""}`}
                onClick={() => setProfile({ ...profile, profile_appearance: {
                  ...profile.profile_appearance,
                  colorsEnabled: !profile.profile_appearance.colorsEnabled,
                } })}>
                <i />
              </button>
            </div>
            {profile.profile_appearance.colorsEnabled ? (
            <section className="profile-editor-disclosure">
              <button type="button" className="profile-editor-disclosure-trigger" aria-expanded={appearanceSectionsOpen.colors}
                onClick={() => setAppearanceSectionsOpen((current) => ({ ...current, colors: !current.colors }))}>
                <span><b>Colors & gradients</b></span>
                <ChevronDown className={appearanceSectionsOpen.colors ? "is-open" : ""} size={19} />
              </button>
              {appearanceSectionsOpen.colors && (
                <div className="profile-editor-disclosure-body">
                  <div className="profile-editor-color-grid profile-color-picker-grid">
                    {([
                      ["background", "Base color"],
                      ["gradient", "Gradient color"],
                      ["accent", "Highlight color"],
                    ] as const).map(([key, label]) => {
                      const [hue, saturation, lightness] = hexToHsl(profile.profile_appearance[key]);
                      const updateColor = (nextHue: number, nextSaturation: number, nextLightness: number) => {
                        setProfile({ ...profile, profile_appearance: {
                          ...profile.profile_appearance,
                          [key]: hslToHex(nextHue, nextSaturation, nextLightness),
                        } });
                      };
                      const presets = ["#172033", "#35234c", "#b8a2ff", "#78b7ff", "#78d7b0", "#f19ac7", "#f0ad76", "#f5f5f5", "#111827", "#dc6b78", "#e0bd69", "#45a7a0"];
                      return (
                        <div className="profile-editor-color profile-custom-picker" key={key}>
                          <div className="profile-picker-heading">
                            <span>{label}</span>
                            <span className="profile-picker-swatch" style={{ background: profile.profile_appearance[key] }} aria-label={label + " preview"} />
                          </div>
                          <div className="profile-spectrum-picker">
                            <div className="profile-spectrum-wheel-wrap">
                              <div
                                className="profile-spectrum-wheel"
                                role="slider"
                                tabIndex={0}
                                aria-label={label + " color wheel"}
                                aria-valuemin={0}
                                aria-valuemax={360}
                                aria-valuenow={hue}
                                onPointerDown={(event) => {
                                  event.currentTarget.setPointerCapture(event.pointerId);
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  const angle = Math.atan2(event.clientY - rect.top - rect.height / 2, event.clientX - rect.left - rect.width / 2) * 180 / Math.PI;
                                  updateColor((angle + 360 + 90) % 360, saturation, lightness);
                                }}
                                onPointerMove={(event) => {
                                  if (event.buttons !== 1) return;
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  const angle = Math.atan2(event.clientY - rect.top - rect.height / 2, event.clientX - rect.left - rect.width / 2) * 180 / Math.PI;
                                  updateColor((angle + 360 + 90) % 360, saturation, lightness);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === "ArrowRight" || event.key === "ArrowUp") updateColor((hue + 1) % 360, saturation, lightness);
                                  if (event.key === "ArrowLeft" || event.key === "ArrowDown") updateColor((hue + 359) % 360, saturation, lightness);
                                }}
                              >
                                <span className="profile-spectrum-wheel-indicator" style={{ transform: `rotate(${hue}deg) translateY(-61px)` }} />
                                <span className="profile-spectrum-wheel-center"><span style={{ background: profile.profile_appearance[key] }} /></span>
                              </div>
                              <div className="profile-spectrum-shade"
                                role="group"
                                aria-label={label + " saturation and brightness"}
                                style={{ backgroundColor: `hsl(${hue} ${saturation}% 50%)` }}
                                onPointerDown={(event) => {
                                  event.currentTarget.setPointerCapture(event.pointerId);
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  updateColor(hue, Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)), Math.max(5, Math.min(95, 95 - ((event.clientY - rect.top) / rect.height) * 90)));
                                }}
                                onPointerMove={(event) => {
                                  if (event.buttons !== 1) return;
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  updateColor(hue, Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)), Math.max(5, Math.min(95, 95 - ((event.clientY - rect.top) / rect.height) * 90)));
                                }}
                              >
                                <span className="profile-spectrum-shade-indicator" style={{ left: `${saturation}%`, top: `${(95 - lightness) / 90 * 100}%` }} />
                              </div>
                            </div>
                            <div className="profile-picker-presets" role="group" aria-label={label + " suggested colors"}>
                              {presets.map((preset) => (
                                <button type="button" key={preset} className={profile.profile_appearance[key].toLowerCase() === preset ? "profile-picker-preset selected" : "profile-picker-preset"}
                                  style={{ background: preset }} aria-label={label + " " + preset}
                                  aria-pressed={profile.profile_appearance[key].toLowerCase() === preset}
                                  onClick={() => setProfile({ ...profile, profile_appearance: { ...profile.profile_appearance, [key]: preset } })} />
                              ))}
                            </div>
                            <label className="profile-picker-slider">
                              <span>Brightness</span>
                              <input type="range" min="5" max="95" value={lightness} aria-label={label + " brightness"}
                                onChange={(event) => updateColor(hue, saturation, Number(event.target.value))} />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
            ) : (
              <div className="profile-colors-theme-note">
                <span className="tile tile-gray"><Sparkles size={16} /></span>
                <div><b>Following your MIZAKI theme</b><small>Your profile automatically uses the theme you selected in Settings. Turn on Colors & gradients to create a custom look.</small></div>
              </div>
            )}
            <section className="profile-editor-disclosure">
              <button type="button" className="profile-editor-disclosure-trigger" aria-expanded={appearanceSectionsOpen.effects}
                onClick={() => setAppearanceSectionsOpen((current) => ({ ...current, effects: !current.effects }))}>
                <span><b>Atmosphere effects</b></span>
                <ChevronDown className={appearanceSectionsOpen.effects ? "is-open" : ""} size={19} />
              </button>
              {appearanceSectionsOpen.effects && (
                <div className="profile-editor-disclosure-body">
                  <div className="profile-editor-options" role="group" aria-label="Profile atmosphere">
                    {([
                      ["none", "Clean"], ["aurora", "Aurora"], ["sparkle", "Starlight"], ["grid", "Tech grid"],
                    ] as const).map(([value, label]) => (
                      <button key={value} type="button" className={profile.profile_appearance.effect === value ? "profile-editor-option selected" : "profile-editor-option"} aria-pressed={profile.profile_appearance.effect === value}
                        onClick={() => setProfile({ ...profile, profile_appearance: { ...profile.profile_appearance, effect: value } })}
                      >{label}</button>
                    ))}
                  </div>
                </div>
              )}
            </section>
            <section className="profile-editor-disclosure">
              <button type="button" className="profile-editor-disclosure-trigger" aria-expanded={appearanceSectionsOpen.layout}
                onClick={() => setAppearanceSectionsOpen((current) => ({ ...current, layout: !current.layout }))}>
                <span><b>Layout & shape</b></span>
                <ChevronDown className={appearanceSectionsOpen.layout ? "is-open" : ""} size={19} />
              </button>
              {appearanceSectionsOpen.layout && (
                <div className="profile-editor-disclosure-body">
                  <div className="profile-editor-block">
                    <span className="profile-editor-label">Profile layout</span>
                    <div className="profile-editor-options" role="group" aria-label="Profile layout">
                      {([
                        ["classic", "Classic"], ["wide", "Wide"], ["compact", "Compact"],
                      ] as const).map(([value, label]) => (
                        <button key={value} type="button" className={profile.profile_appearance.layout === value ? "profile-editor-option selected" : "profile-editor-option"} aria-pressed={profile.profile_appearance.layout === value}
                          onClick={() => setProfile({ ...profile, profile_appearance: { ...profile.profile_appearance, layout: value } })}
                        >{label}</button>
                      ))}
                    </div>
                  </div>
                  <label className="profile-editor-block profile-radius-control">
                    <span className="profile-editor-label">Corner shape <b>{profile.profile_appearance.radius}px</b></span>
                    <input type="range" min={12} max={36} step={1} value={profile.profile_appearance.radius} aria-label="Profile corner radius"
                      onChange={(event) => setProfile({ ...profile, profile_appearance: { ...profile.profile_appearance, radius: Number(event.target.value) } })}
                    />
                  </label>
                </div>
              )}
            </section>
            <p className="profile-editor-safety">MIZAKI accepts safe color values and built-in effects only. Custom scripts, HTML, and SVG uploads are not allowed.</p>
          </section>
          </div>

          {notice && (
            <div className={`banner ${failed ? "banner-error" : "banner-success"}`} role="status">{notice}</div>
          )}

          <button className="btn btn-primary btn-block btn-lg profile-save" disabled={busy}>
            {busy ? "Working…" : "Save changes"}
          </button>
        </form>
      </div>


      {usernamePasswordOpen && (
        <Sheet title="Confirm username change" onClose={() => setUsernamePasswordOpen(false)}>
          <div className="stack-sm">
            <div className="banner"><KeyRound size={18} /><p>For your security, enter your current MIZAKI password to change your username to <b>@{profile.username}</b>.</p></div>
            <label className="field-label" htmlFor="profile-username-password">Current password</label>
            <input id="profile-username-password" className="text-input" type="password" autoComplete="current-password" value={usernamePassword}
              onChange={(event) => setUsernamePassword(event.target.value)} placeholder="Enter your current password" />
            {usernamePasswordError && <div className="banner banner-error" role="alert">{usernamePasswordError}</div>}
            <button type="button" className="btn btn-primary btn-block" disabled={busy || !usernamePassword} onClick={() => void confirmUsernameChange()}>
              {busy ? "Verifying…" : "Verify and save"}
            </button>
            <button type="button" className="btn btn-plain btn-block" onClick={() => setUsernamePasswordOpen(false)}>Cancel</button>
          </div>
        </Sheet>
      )}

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
