
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Award,
  Check,
  ChevronDown,
  Edit3,
  Image,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";

type AccessState = "checking" | "authorized" | "unauthorized" | "error";
type AdminRole = "owner" | "admin";

type Achievement = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  rarity: string;
  icon: string;
  requirement_type: string;
  requirement_value: Record<string, unknown>;
  award_mode: string;
  is_secret: boolean;
  is_active: boolean;
  sort_order: number;
};

type Member = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

type AchievementForm = {
  slug: string;
  name: string;
  description: string;
  category: string;
  rarity: string;
  icon: string;
  requirement_type: string;
  requirement_value: string;
  award_mode: string;
  is_secret: boolean;
  is_active: boolean;
  sort_order: string;
};

const RICKROLL_VIDEO =
  "https://fzlxobdhqhiujpzxzsdw.supabase.co/storage/v1/object/public/admin-media/rick-astley-never-gonna-give-you-up-official-video-4k-remaster-ytmp4.savetube.vip.mp4";

const EMPTY_FORM: AchievementForm = {
  slug: "",
  name: "",
  description: "",
  category: "Community",
  rarity: "Common",
  icon: "🏆",
  requirement_type: "manual",
  requirement_value: "{}",
  award_mode: "manual",
  is_secret: false,
  is_active: true,
  sort_order: "0",
};

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured.");

  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  const token = data.session?.access_token;

  if (!token) {
    throw new Error("Your session expired. Please sign in again.");
  }

  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      [
        result.error || `Request failed (${response.status}).`,
        result.details ? `Details: ${result.details}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  return result as T;
}

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function isImageUrl(value: string) {
  return /^https?:\/\/.+/i.test(value);
}

const BUILT_IN_ICONS = [
  "🏆", "⭐", "🎯", "🛡️", "⚔️", "💎",
  "🔥", "👑", "🚀", "🎮", "🌟", "🏅",
];


type DropdownOption = { value: string; label: string };

function CustomDropdown({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <div className="admin-dropdown">
      <button
        type="button"
        className="admin-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selected?.label || placeholder || "Choose an option..."}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="admin-dropdown-menu" role="listbox">
          {options.map((option) => (
            <button
              type="button"
              role="option"
              aria-selected={value === option.value}
              className={`admin-dropdown-option ${value === option.value ? "selected" : ""}`}
              key={option.value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              {option.label}
              {value === option.value && <Check size={13} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Admin() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [access, setAccess] = useState<AccessState>("checking");
  const [role, setRole] = useState<AdminRole | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [pendingArchive, setPendingArchive] = useState<Achievement | null>(null);
  const [archiving, setArchiving] = useState(false);

  const [editing, setEditing] = useState<Achievement | null>(null);
  const [form, setForm] = useState<AchievementForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  const [memberQuery, setMemberQuery] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [memberLoading, setMemberLoading] = useState(false);
  const [selectedAchievement, setSelectedAchievement] = useState("");
  const [awardLoading, setAwardLoading] = useState(false);
  const [awardMode, setAwardMode] = useState<"award" | "revoke">("award");

  const checkAccess = useCallback(async () => {
    setAccess("checking");
    setError("");

    try {
      const result = await apiRequest<{
        authorized?: boolean;
        role?: string;
      }>("/api/admin/me");

      if (
        result.authorized &&
        (result.role === "owner" || result.role === "admin")
      ) {
        setRole(result.role);
        setAccess("authorized");
      } else {
        setAccess("unauthorized");
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Something went wrong.";

      if (
        message.toLowerCase().includes("sign in") ||
        message.toLowerCase().includes("session expired")
      ) {
        setAccess("unauthorized");
      } else {
        setError(message);
        setAccess("error");
      }
    }
  }, []);

  const loadAchievements = useCallback(async () => {
    setLoading(true);
    setPageError("");

    try {
      const result = await apiRequest<{
        achievements?: Achievement[];
      }>("/api/admin/achievements");

      setAchievements(result.achievements || []);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not load achievements.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAccess();
  }, [checkAccess, attempt]);

  useEffect(() => {
    if (access === "authorized") loadAchievements();
  }, [access, loadAchievements]);

  useEffect(() => {
    if (access !== "unauthorized") return;

    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1;

    video.play().catch(() => {
      navigate("/", { replace: true });
    });
  }, [access, navigate]);

  useEffect(() => {
    if (access !== "authorized" || memberQuery.trim().length < 2) {
      setMembers([]);
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setMemberLoading(true);

      try {
        const result = await apiRequest<{ members?: Member[] }>(
          `/api/admin/members?q=${encodeURIComponent(memberQuery.trim())}`,
        );

        if (!cancelled) setMembers(result.members || []);
      } catch (err) {
        if (!cancelled) {
          setPageError(
            err instanceof Error ? err.message : "Member search failed.",
          );
        }
      } finally {
        if (!cancelled) setMemberLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [memberQuery, access]);

  function updateForm<K extends keyof AchievementForm>(
    key: K,
    value: AchievementForm[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function uploadAchievementIcon(file: File) {
    setPageError("");
    setNotice("");

    const allowedTypes: Record<string, string[]> = {
      "image/png": ["png"],
      "image/jpeg": ["jpg", "jpeg"],
      "image/webp": ["webp"],
      "image/gif": ["gif"],
    };
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const validExtensions = allowedTypes[file.type];

    if (!validExtensions || !validExtensions.includes(extension)) {
      setPageError("Only matching PNG, JPG, JPEG, WebP, and GIF image files are allowed.");
      return;
    }

    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setPageError("Icon files must be smaller than 5 MB.");
      return;
    }

    try {
      const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      const matchesSignature =
        (file.type === "image/png" &&
          [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) ||
        (file.type === "image/jpeg" &&
          bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
        (file.type === "image/gif" &&
          String.fromCharCode(...bytes.slice(0, 6)).match(/^GIF8[79]a$/) !== null) ||
        (file.type === "image/webp" &&
          String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
          String.fromCharCode(...bytes.slice(8, 12)) === "WEBP");

      if (!matchesSignature) {
        throw new Error("The selected file does not match its image type.");
      }

      if (!supabase) throw new Error("Supabase is not configured.");

      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!userData.user) throw new Error("Your session expired. Please sign in again.");

      setUploadingIcon(true);
      const path = `${userData.user.id}/achievement-icons/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("profile-media")
        .upload(path, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("profile-media").getPublicUrl(path);
      updateForm("icon", data.publicUrl);
      setNotice("Icon uploaded. Save the achievement to apply it.");
    } catch (err) {
      setPageError(err instanceof Error ? err.message : "Could not upload the icon.");
    } finally {
      setUploadingIcon(false);
    }
  }

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowEditor(true);
    setPageError("");
  }

  function openEdit(item: Achievement) {
    setEditing(item);
    setForm({
      slug: item.slug,
      name: item.name,
      description: item.description || "",
      category: item.category || "Community",
      rarity: item.rarity || "Common",
      icon: item.icon || "🏆",
      requirement_type: item.requirement_type || "manual",
      requirement_value: JSON.stringify(
        item.requirement_value || {},
        null,
        2,
      ),
      award_mode: item.award_mode || "automatic",
      is_secret: item.is_secret,
      is_active: item.is_active,
      sort_order: String(item.sort_order ?? 0),
    });
    setShowEditor(true);
    setPageError("");
  }

  async function saveAchievement(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setPageError("");
    setNotice("");

    let requirementValue: Record<string, unknown>;

    try {
      requirementValue = JSON.parse(form.requirement_value || "{}");

      if (
        !requirementValue ||
        typeof requirementValue !== "object" ||
        Array.isArray(requirementValue)
      ) {
        throw new Error("Requirement value must be a JSON object.");
      }
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Invalid requirement JSON.",
      );
      setSaving(false);
      return;
    }

    const payload = {
      slug: form.slug.trim() || makeSlug(form.name),
      name: form.name.trim(),
      description: form.description.trim(),
      category: form.category.trim(),
      rarity: form.rarity,
      icon: form.icon.trim() || "🏆",
      requirement_type: form.requirement_type,
      requirement_value: requirementValue,
      award_mode: form.award_mode,
      is_secret: form.is_secret,
      is_active: form.is_active,
      sort_order: Number(form.sort_order) || 0,
    };

    if (!payload.name || !payload.slug) {
      setPageError("Achievement name and slug are required.");
      setSaving(false);
      return;
    }

    try {
      if (editing) {
        await apiRequest(`/api/admin/achievements/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setNotice("Achievement updated successfully.");
      } else {
        await apiRequest("/api/admin/achievements", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setNotice("Achievement created successfully.");
      }

      setShowEditor(false);
      setEditing(null);
      await loadAchievements();
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not save achievement.",
      );
    } finally {
      setSaving(false);
    }
  }

  function archiveAchievement(item: Achievement) {
    setPendingArchive(item);
  }

  async function confirmArchiveAchievement() {
    if (!pendingArchive || archiving) return;

    const item = pendingArchive;
    setArchiving(true);
    setPageError("");
    setNotice("");

    try {
      await apiRequest(`/api/admin/achievements/${item.id}`, {
        method: "DELETE",
      });

      setPendingArchive(null);
      setNotice(`"${item.name}" has been archived.`);
      await loadAchievements();
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not archive achievement.",
      );
    } finally {
      setArchiving(false);
    }
  }

  async function submitAward(event: React.FormEvent) {
    event.preventDefault();

    if (!selectedMember || !selectedAchievement) {
      setPageError("Choose a member and an achievement first.");
      return;
    }

    setAwardLoading(true);
    setPageError("");
    setNotice("");

    try {
      await apiRequest("/api/admin/awards", {
        method: awardMode === "award" ? "POST" : "DELETE",
        body: JSON.stringify({
          user_id: selectedMember.id,
          achievement_id: selectedAchievement,
        }),
      });

      setNotice(
        awardMode === "award"
          ? `Achievement awarded to ${selectedMember.username}.`
          : `Achievement revoked from ${selectedMember.username}.`,
      );

      if (awardMode === "revoke") {
        setSelectedMember(null);
        setMemberQuery("");
      }
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Could not update member award.",
      );
    } finally {
      setAwardLoading(false);
    }
  }

  const visibleAchievements = achievements.filter((item) => {
    const matchesSearch = [
      item.name,
      item.slug,
      item.category,
      item.rarity,
    ].some((value) =>
      String(value || "").toLowerCase().includes(search.toLowerCase()),
    );

    return (
      matchesSearch &&
      (showArchived ? !item.is_active : item.is_active)
    );
  });

  const activeCount = achievements.filter((item) => item.is_active).length;
  const archivedCount = achievements.length - activeCount;

  const styles = `
    .admin-studio {
      color: #f2eff8;
      width: 100%;
      max-width: 1120px;
      margin: 0 auto;
      padding: 28px 18px 60px;
      font-family: Manrope, sans-serif;
    }
    .admin-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 26px;
    }
    .admin-heading {
      display: flex;
      align-items: center;
      gap: 13px;
    }
    .admin-heading-icon {
      width: 48px;
      height: 48px;
      display: grid;
      place-items: center;
      border-radius: 14px;
      background: #282235;
      color: #c6b3ff;
      flex-shrink: 0;
    }
    .admin-studio h1 {
      font-size: 24px;
      font-weight: 850;
      letter-spacing: -1px;
      margin: 0;
    }
    .admin-subtitle {
      font-size: 11px;
      color: #96919f;
      margin-top: 5px;
    }
    .admin-role {
      color: #c9b8ff;
      background: #282235;
      border: 1px solid #403653;
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: .8px;
      white-space: nowrap;
    }
    .admin-stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-bottom: 22px;
    }
    .admin-stat {
      padding: 17px;
      border: 1px solid #302b3a;
      border-radius: 13px;
      background: linear-gradient(145deg,#17151e,#111115);
    }
    .admin-stat-label {
      font-size: 10px;
      color: #96919f;
    }
    .admin-stat-number {
      font-size: 25px;
      font-weight: 850;
      margin-top: 7px;
    }
    .admin-confirm-panel {
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 14px; margin-bottom: 18px; padding: 16px;
      border: 1px solid #593038; border-radius: 12px; background: #211519;
    }
    .admin-confirm-panel h2 { margin: 0 0 6px; font-size: 14px; color: #ffb2b2; }
    .admin-confirm-panel p { margin: 0; color: #c5b8bf; font-size: 11px; }
    .admin-section {
      border: 1px solid #302b3a;
      background: #141319;
      border-radius: 15px;
      padding: 20px;
      margin-bottom: 18px;
    }
    .admin-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 17px;
      flex-wrap: wrap;
    }
    .admin-section h2 {
      font-size: 15px;
      font-weight: 800;
      margin: 0;
    }
    .admin-section-description {
      color: #938e9c;
      font-size: 10px;
      margin-top: 5px;
    }
    .admin-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      border: 1px solid #40384d;
      border-radius: 9px;
      padding: 10px 13px;
      background: #282235;
      color: #eeeaf7;
      font-size: 10px;
      font-weight: 800;
      cursor: pointer;
    }
    .admin-button.primary {
      background: #a78bfa;
      border-color: #a78bfa;
      color: #171020;
    }
    .admin-button.danger {
      color: #ff9a9a;
      background: #2a171b;
      border-color: #593038;
    }
    .admin-button:disabled {
      opacity: .5;
      cursor: not-allowed;
    }
    .admin-toolbar {
      display: flex;
      gap: 9px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .admin-input, .admin-textarea {
      width: 100%;
      box-sizing: border-box;
      background: #0e0d12;
      border: 1px solid #383341;
      border-radius: 8px;
      color: #f2eff8;
      padding: 11px 12px;
      outline: none;
      font: inherit;
      font-size: 11px;
    }
    .admin-input:focus, .admin-textarea:focus {
      border-color: #a78bfa;
    }
    .admin-dropdown { position: relative; width: 100%; }
    .admin-dropdown-trigger {
      width: 100%; min-height: 39px; display: flex; align-items: center;
      justify-content: space-between; gap: 10px; padding: 10px 12px;
      border: 1px solid #383341; border-radius: 8px; background: #0e0d12;
      color: #f2eff8; font: inherit; font-size: 11px; text-align: left; cursor: pointer;
    }
    .admin-dropdown-trigger:focus-visible, .admin-dropdown-option:focus-visible {
      outline: 2px solid #a78bfa; outline-offset: 2px;
    }
    .admin-dropdown-menu {
      position: absolute; z-index: 30; top: calc(100% + 5px); left: 0; right: 0;
      max-height: 230px; overflow-y: auto; padding: 5px;
      border: 1px solid #494052; border-radius: 10px; background: #191620;
      box-shadow: 0 12px 30px #0009;
    }
    .admin-dropdown-option {
      width: 100%; display: flex; align-items: center; justify-content: space-between;
      gap: 8px; padding: 10px; border: 0; border-radius: 7px;
      background: transparent; color: #e9e4f1; font: inherit; font-size: 11px;
      text-align: left; cursor: pointer;
    }
    .admin-dropdown-option:hover, .admin-dropdown-option.selected {
      background: #30283e; color: #d4c2ff;
    }
    .admin-search {
      flex: 1;
      min-width: 150px;
      position: relative;
    }
    .admin-search input {
      padding-left: 34px;
    }
    .admin-search svg {
      position: absolute;
      left: 11px;
      top: 11px;
      color: #898392;
    }
    .admin-achievement-list {
      display: grid;
      gap: 9px;
    }
    .admin-achievement {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 13px;
      border: 1px solid #302b3a;
      border-radius: 11px;
      background: #111015;
      min-width: 0;
    }
    .admin-achievement-icon {
      width: 43px;
      height: 43px;
      border-radius: 11px;
      display: grid;
      place-items: center;
      background: #282235;
      flex-shrink: 0;
      overflow: hidden;
      font-size: 23px;
    }
    .admin-achievement-icon img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .admin-achievement-info {
      flex: 1;
      min-width: 0;
    }
    .admin-achievement-name {
      font-size: 12px;
      font-weight: 800;
      overflow-wrap: anywhere;
    }
    .admin-achievement-meta {
      color: #918b9a;
      font-size: 9px;
      margin-top: 5px;
      overflow-wrap: anywhere;
    }
    .admin-achievement-actions {
      display: flex;
      gap: 6px;
      flex-shrink: 0;
    }
    .admin-icon-button {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      border: 1px solid #393441;
      border-radius: 8px;
      background: #211e29;
      color: #d9d1e8;
      cursor: pointer;
    }
    .admin-icon-button.delete {
      color: #ff9999;
    }
    .admin-empty {
      padding: 28px 12px;
      text-align: center;
      color: #938e9c;
      font-size: 11px;
    }
    .admin-alert {
      padding: 12px 14px;
      border-radius: 9px;
      font-size: 11px;
      margin-bottom: 14px;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
    .admin-alert.error {
      background: #2b171b;
      border: 1px solid #60313a;
      color: #ffaaaa;
    }
    .admin-alert.success {
      background: #15251d;
      border: 1px solid #315b42;
      color: #a5e8bd;
    }
    .admin-form-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 13px;
    }
    .admin-field {
      display: flex;
      flex-direction: column;
      gap: 7px;
      min-width: 0;
    }
    .admin-field.full {
      grid-column: 1 / -1;
    }
    .admin-field label {
      font-size: 10px;
      color: #bdb7c8;
      font-weight: 700;
    }
    .admin-textarea {
      resize: vertical;
      min-height: 78px;
    }
    .admin-checks {
      display: flex;
      gap: 18px;
      flex-wrap: wrap;
      padding: 5px 0;
    }
    .admin-check {
      display: flex;
      gap: 8px;
      align-items: center;
      color: #c7c1d0;
      font-size: 10px;
    }
    .admin-preview {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      background: #0e0d12;
      border: 1px solid #383341;
      border-radius: 9px;
    }
    .admin-preview-icon {
      width: 48px;
      height: 48px;
      border-radius: 10px;
      background: #282235;
      display: grid;
      place-items: center;
      overflow: hidden;
      font-size: 25px;
      flex-shrink: 0;
    }
    .admin-preview-icon img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .admin-icon-library {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .admin-icon-choice {
      width: 43px;
      height: 43px;
      display: grid;
      place-items: center;
      border: 1px solid #393441;
      border-radius: 9px;
      background: #211e29;
      color: #f2eff8;
      font-size: 23px;
      cursor: pointer;
    }
    .admin-icon-choice.selected {
      border-color: #a78bfa;
      box-shadow: 0 0 0 2px #a78bfa33;
      background: #302743;
    }
    .admin-upload-label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      width: fit-content;
      cursor: pointer;
    }
    .admin-upload-label.disabled {
      opacity: .5;
      pointer-events: none;
    }
    .admin-file-input {
      display: none;
    }
    .admin-member-results {
      display: grid;
      gap: 7px;
      margin-top: 8px;
    }
    .admin-member {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      text-align: left;
      padding: 10px;
      background: #0e0d12;
      border: 1px solid #383341;
      border-radius: 9px;
      color: #eeeaf7;
      cursor: pointer;
    }
    .admin-member.selected {
      border-color: #a78bfa;
      background: #211b2d;
    }
    .admin-member img, .admin-member-avatar {
      width: 35px;
      height: 35px;
      border-radius: 50%;
      object-fit: cover;
      background: #30283d;
      display: grid;
      place-items: center;
      color: #c9b8ff;
      flex-shrink: 0;
    }
    .admin-member-name {
      font-size: 11px;
      font-weight: 800;
    }
    .admin-member-handle {
      color: #938e9c;
      font-size: 9px;
      margin-top: 3px;
    }
    .admin-gate {
      min-height: 65vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 0;
    }
    .admin-gate-card {
      width: 100%;
      max-width: 760px;
      border: 1px solid #292630;
      background: linear-gradient(145deg,#15131b,#101014);
      border-radius: 18px;
      padding: 30px;
      text-align: center;
      color: #f2eff8;
    }
    .admin-gate-icon {
      width: 54px;
      height: 54px;
      display: grid;
      place-items: center;
      margin: 0 auto 18px;
      border-radius: 16px;
      background: #282235;
      color: #c4b2ff;
    }
    .admin-gate h1 {
      font: 800 25px Manrope,sans-serif;
      margin: 0 0 9px;
    }
    .admin-gate p {
      color: #9995a2;
      font-size: 12px;
      line-height: 1.7;
    }
    .admin-video {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: contain;
      border: 1px solid #302b3a;
      border-radius: 12px;
      margin-top: 22px;
      background: #000;
    }
    .admin-studio-label {
      display: inline-block;
      color: #b9a6ed;
      background: #282235;
      border: 1px solid #393149;
      border-radius: 6px;
      padding: 6px 9px;
      font-size: 8px;
      letter-spacing: 1.2px;
      font-weight: 700;
      margin-bottom: 16px;
    }
    @media(max-width:620px) {
      .admin-studio { padding: 20px 12px 45px; }
      .admin-stats { gap: 7px; }
      .admin-stat { padding: 12px; }
      .admin-stat-number { font-size: 21px; }
      .admin-section { padding: 14px; }
      .admin-form-grid { grid-template-columns: 1fr; }
      .admin-field.full { grid-column: auto; }
      .admin-achievement { align-items: flex-start; }
      .admin-achievement-actions { flex-direction: column; }
      .admin-top { align-items: flex-start; }
      .admin-studio h1 { font-size: 20px; }
      .admin-role { font-size: 8px; }
    }
  `;

  if (access === "checking") {
    return (
      <div className="admin-gate">
        <style>{styles}</style>
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <LockKeyhole size={24} />
          </div>
          <h1>Checking access</h1>
          <p>Verifying your MIZAKI permissions...</p>
        </div>
      </div>
    );
  }

  if (access === "unauthorized") {
    return (
      <div className="admin-gate">
        <style>{styles}</style>
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <LockKeyhole size={24} />
          </div>
          <h1>Nothing to see here.</h1>
          <p>This area is reserved for MIZAKI administrators.</p>
          <video
            ref={videoRef}
            className="admin-video"
            src={RICKROLL_VIDEO}
            autoPlay
            loop
            playsInline
            preload="auto"
            controls={false}
            muted={false}
            onError={() => navigate("/", { replace: true })}
          />
        </div>
      </div>
    );
  }

  if (access === "error") {
    return (
      <div className="admin-gate">
        <style>{styles}</style>
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <LockKeyhole size={24} />
          </div>
          <h1>Couldn't verify access</h1>
          <p>{error}</p>
          <button
            className="admin-button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw size={14} /> Try again
          </button>
          <button
            className="admin-button"
            onClick={() => navigate("/")}
          >
            Back to Overview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-studio">
      <style>{styles}</style>

      <div className="admin-top">
        <div className="admin-heading">
          <div className="admin-heading-icon">
            <ShieldCheck size={25} />
          </div>
          <div>
            <h1>Achievement Studio</h1>
            <div className="admin-subtitle">
              Manage MIZAKI achievements and member rewards
            </div>
          </div>
        </div>

        <span className="admin-role">
          {role === "owner" ? "OWNER ACCESS" : "ADMIN ACCESS"}
        </span>
      </div>

      {pageError && (
        <div className="admin-alert error">{pageError}</div>
      )}
      {notice && (
        <div className="admin-alert success">{notice}</div>
      )}

      {pendingArchive && (
        <div className="admin-confirm-panel" role="alertdialog" aria-modal="true" aria-labelledby="archive-confirm-title">
          <div>
            <h2 id="archive-confirm-title">Archive achievement?</h2>
            <p>Archive "{pendingArchive.name}"? Existing earned achievements will be preserved.</p>
          </div>
          <div className="admin-toolbar">
            <button className="admin-button danger" type="button" onClick={confirmArchiveAchievement} disabled={archiving}>
              <Trash2 size={14} /> {archiving ? "Archiving..." : "Yes, archive"}
            </button>
            <button className="admin-button" type="button" onClick={() => setPendingArchive(null)} disabled={archiving}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="admin-stats">
        <div className="admin-stat">
          <div className="admin-stat-label">TOTAL ACHIEVEMENTS</div>
          <div className="admin-stat-number">{achievements.length}</div>
        </div>
        <div className="admin-stat">
          <div className="admin-stat-label">ACTIVE</div>
          <div className="admin-stat-number">{activeCount}</div>
        </div>
        <div className="admin-stat">
          <div className="admin-stat-label">ARCHIVED</div>
          <div className="admin-stat-number">{archivedCount}</div>
        </div>
      </div>

      <section className="admin-section">
        <div className="admin-section-head">
          <div>
            <h2><Award size={16} style={{ verticalAlign: "middle" }} /> Achievement definitions</h2>
            <div className="admin-section-description">
              Create, customize, edit, and archive achievements
            </div>
          </div>

          <button className="admin-button primary" onClick={openCreate}>
            <Plus size={14} /> Create achievement
          </button>
        </div>

        <div className="admin-toolbar">
          <div className="admin-search">
            <Search size={14} />
            <input
              className="admin-input"
              placeholder="Search achievements..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <button
            className="admin-button"
            onClick={() => setShowArchived((value) => !value)}
          >
            <ChevronDown size={14} />
            {showArchived ? "Show active" : "Show archived"}
          </button>

          <button
            className="admin-button"
            onClick={loadAchievements}
            disabled={loading}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="admin-empty">Loading achievements...</div>
        ) : visibleAchievements.length === 0 ? (
          <div className="admin-empty">
            {showArchived
              ? "No archived achievements found."
              : "No achievements found. Create your first one!"}
          </div>
        ) : (
          <div className="admin-achievement-list">
            {visibleAchievements.map((item) => (
              <div className="admin-achievement" key={item.id}>
                <div className="admin-achievement-icon">
                  {isImageUrl(item.icon) ? (
                    <img src={item.icon} alt="" />
                  ) : (
                    item.icon
                  )}
                </div>

                <div className="admin-achievement-info">
                  <div className="admin-achievement-name">
                    {item.name}
                    {item.is_secret ? " · Secret" : ""}
                  </div>
                  <div className="admin-achievement-meta">
                    {item.category} · {item.rarity} · {item.requirement_type}
                    {" · "}
                    {item.award_mode}
                  </div>
                </div>

                <div className="admin-achievement-actions">
                  <button
                    className="admin-icon-button"
                    title="Edit achievement"
                    onClick={() => openEdit(item)}
                  >
                    <Edit3 size={15} />
                  </button>
                  {!showArchived && (
                    <button
                      className="admin-icon-button delete"
                      title="Archive achievement"
                      onClick={() => archiveAchievement(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showEditor && (
        <section className="admin-section">
          <div className="admin-section-head">
            <div>
              <h2>{editing ? "Edit achievement" : "Create achievement"}</h2>
              <div className="admin-section-description">
                Configure the achievement's identity, appearance, and unlock rules
              </div>
            </div>
            <button
              className="admin-icon-button"
              onClick={() => setShowEditor(false)}
              title="Close editor"
            >
              <X size={17} />
            </button>
          </div>

          <form onSubmit={saveAchievement}>
            <div className="admin-form-grid">
              <div className="admin-field">
                <label>Achievement name *</label>
                <input
                  className="admin-input"
                  value={form.name}
                  onChange={(event) => {
                    const name = event.target.value;
                    setForm((current) => ({
                      ...current,
                      name,
                      slug: editing ? current.slug : makeSlug(name),
                    }));
                  }}
                  placeholder="First Steps"
                  required
                />
              </div>

              <div className="admin-field">
                <label>Slug *</label>
                <input
                  className="admin-input"
                  value={form.slug}
                  onChange={(event) =>
                    updateForm("slug", makeSlug(event.target.value))
                  }
                  placeholder="first-steps"
                  required
                />
              </div>

              <div className="admin-field full">
                <label>Description</label>
                <textarea
                  className="admin-textarea"
                  value={form.description}
                  onChange={(event) =>
                    updateForm("description", event.target.value)
                  }
                  placeholder="Describe how this achievement is earned..."
                />
              </div>

              <div className="admin-field">
                <label>Category</label>
                <input
                  className="admin-input"
                  value={form.category}
                  onChange={(event) =>
                    updateForm("category", event.target.value)
                  }
                  placeholder="Community"
                />
              </div>

              <div className="admin-field">
                <label>Rarity</label>
                <CustomDropdown
                  value={form.rarity}
                  onChange={(value) => updateForm("rarity", value)}
                  options={["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythical", "Secret"].map((value) => ({ value, label: value }))}
                />
              </div>

              <div className="admin-field full">
                <label>Built-in icons</label>
                <div className="admin-icon-library">
                  {BUILT_IN_ICONS.map((icon) => (
                    <button
                      key={icon}
                      type="button"
                      className={`admin-icon-choice ${form.icon === icon ? "selected" : ""}`}
                      onClick={() => updateForm("icon", icon)}
                      aria-label={`Choose ${icon} icon`}
                      aria-pressed={form.icon === icon}
                    >
                      {icon}
                    </button>
                  ))}
                </div>

                <label>Or upload from your device</label>
                <label className={`admin-button admin-upload-label ${uploadingIcon ? "disabled" : ""}`}>
                  <Image size={14} />
                  {uploadingIcon ? "Uploading icon..." : "Choose image"}
                  <input
                    className="admin-file-input"
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"
                    disabled={uploadingIcon}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadAchievementIcon(file);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>
                <div className="admin-achievement-meta">
                  PNG, JPG, JPEG, WebP, or GIF · Maximum 5 MB. Animated GIFs are supported.
                </div>

                <label>Or paste an image URL</label>
                <input
                  className="admin-input"
                  value={form.icon}
                  onChange={(event) => updateForm("icon", event.target.value)}
                  placeholder="https://example.com/icon.png"
                />

                <div className="admin-preview">
                  <div className="admin-preview-icon">
                    {isImageUrl(form.icon) ? (
                      <img src={form.icon} alt="Icon preview" />
                    ) : (
                      form.icon || "🏆"
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800 }}>
                      Icon preview
                    </div>
                    <div className="admin-achievement-meta">
                      Your selected icon appears here
                    </div>
                  </div>
                  <Image size={17} style={{ marginLeft: "auto", color: "#938e9c" }} />
                </div>
              </div>

              <div className="admin-field">
                <label>Requirement type</label>
                <CustomDropdown
                  value={form.requirement_type}
                  onChange={(value) => updateForm("requirement_type", value)}
                  options={[
                    { value: "manual", label: "Manual" },
                    { value: "account_created", label: "Account created" },
                    { value: "profile_complete", label: "Profile complete" },
                    { value: "roblox_linked", label: "Roblox linked" },
                    { value: "roblox_badge_count", label: "Roblox badge count" },
                  ]}
                />
              </div>

              <div className="admin-field">
                <label>Award mode</label>
                <CustomDropdown
                  value={form.award_mode}
                  onChange={(value) => updateForm("award_mode", value)}
                  options={[
                    { value: "automatic", label: "Automatic" },
                    { value: "manual", label: "Manual" },
                  ]}
                />
              </div>

              <div className="admin-field full">
                <label>Requirement value (JSON)</label>
                <textarea
                  className="admin-textarea"
                  style={{ minHeight: 100, fontFamily: "monospace" }}
                  value={form.requirement_value}
                  onChange={(event) =>
                    updateForm("requirement_value", event.target.value)
                  }
                  placeholder={'{"count": 10}'}
                />
                <div className="admin-achievement-meta">
                  Example for a Roblox badge-count milestone: {" "}
                  {"{\"count\": 100}"}
                </div>
              </div>

              <div className="admin-field">
                <label>Sort order</label>
                <input
                  className="admin-input"
                  type="number"
                  value={form.sort_order}
                  onChange={(event) =>
                    updateForm("sort_order", event.target.value)
                  }
                />
              </div>

              <div className="admin-field">
                <label>Visibility and status</label>
                <div className="admin-checks">
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={form.is_secret}
                      onChange={(event) =>
                        updateForm("is_secret", event.target.checked)
                      }
                    />
                    Hide until earned (Secret)
                  </label>
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={form.is_active}
                      onChange={(event) =>
                        updateForm("is_active", event.target.checked)
                      }
                    />
                    Active
                  </label>
                </div>
              </div>
            </div>

            <div className="admin-toolbar" style={{ marginTop: 18 }}>
              <button
                className="admin-button primary"
                type="submit"
                disabled={saving}
              >
                <Check size={14} />
                {saving
                  ? "Saving..."
                  : editing
                    ? "Save changes"
                    : "Create achievement"}
              </button>
              <button
                className="admin-button"
                type="button"
                onClick={() => setShowEditor(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="admin-section">
        <div className="admin-section-head">
          <div>
            <h2><Users size={16} style={{ verticalAlign: "middle" }} /> Member awards</h2>
            <div className="admin-section-description">
              Manually grant or revoke an achievement for a member
            </div>
          </div>
        </div>

        <form onSubmit={submitAward}>
          <div className="admin-form-grid">
            <div className="admin-field full">
              <label>Find member by username or display name</label>
              <input
                className="admin-input"
                value={memberQuery}
                onChange={(event) => {
                  setMemberQuery(event.target.value);
                  setSelectedMember(null);
                }}
                placeholder="Search for a MIZAKI member..."
              />

              {memberLoading && (
                <div className="admin-achievement-meta">Searching members...</div>
              )}

              {members.length > 0 && !selectedMember && (
                <div className="admin-member-results">
                  {members.map((member) => (
                    <button
                      type="button"
                      className="admin-member"
                      key={member.id}
                      onClick={() => {
                        setSelectedMember(member);
                        setMemberQuery(member.username);
                        setMembers([]);
                      }}
                    >
                      {member.avatar_url ? (
                        <img src={member.avatar_url} alt="" />
                      ) : (
                        <span className="admin-member-avatar">
                          {member.username.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span>
                        <div className="admin-member-name">
                          {member.display_name}
                        </div>
                        <div className="admin-member-handle">
                          @{member.username}
                        </div>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {selectedMember && (
                <div className="admin-member selected" style={{ cursor: "default" }}>
                  {selectedMember.avatar_url ? (
                    <img src={selectedMember.avatar_url} alt="" />
                  ) : (
                    <span className="admin-member-avatar">
                      {selectedMember.username.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span style={{ flex: 1 }}>
                    <div className="admin-member-name">
                      {selectedMember.display_name}
                    </div>
                    <div className="admin-member-handle">
                      @{selectedMember.username}
                    </div>
                  </span>
                  <button
                    type="button"
                    className="admin-icon-button"
                    onClick={() => {
                      setSelectedMember(null);
                      setMemberQuery("");
                    }}
                    title="Clear selected member"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>

            <div className="admin-field">
              <label>Achievement</label>
              <CustomDropdown
                value={selectedAchievement}
                onChange={setSelectedAchievement}
                placeholder="Choose an achievement..."
                options={[
                  { value: "", label: "Choose an achievement..." },
                  ...achievements
                    .filter((item) => item.is_active)
                    .map((item) => ({ value: item.id, label: item.name })),
                ]}
              />
            </div>

            <div className="admin-field">
              <label>Action</label>
              <CustomDropdown
                value={awardMode}
                onChange={(value) => setAwardMode(value as "award" | "revoke")}
                options={[
                  { value: "award", label: "Grant achievement" },
                  { value: "revoke", label: "Revoke achievement" },
                ]}
              />
            </div>
          </div>

          <div className="admin-toolbar" style={{ marginTop: 16 }}>
            <button
              className={`admin-button ${awardMode === "revoke" ? "danger" : "primary"}`}
              type="submit"
              disabled={
                awardLoading || !selectedMember || !selectedAchievement
              }
            >
              {awardMode === "award" ? (
                <UserPlus size={14} />
              ) : (
                <Trash2 size={14} />
              )}
              {awardLoading
                ? "Processing..."
                : awardMode === "award"
                  ? "Grant achievement"
                  : "Revoke achievement"}
            </button>
          </div>
        </form>
      </section>

      <button
        className="admin-button"
        onClick={() => navigate("/")}
      >
        <ArrowLeft size={14} /> Back to Overview
      </button>
    </div>
  );
}
