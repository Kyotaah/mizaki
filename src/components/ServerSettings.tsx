import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, ChevronRight, ClipboardList, Copy, Hash, Link2, Lock, LogOut, Pencil, Plus, RefreshCw, Settings2, Shield, ShieldCheck, Trash2, Users } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import {
  createChannel,
  createRole,
  deleteChannel,
  deleteRole,
  deleteServer,
  friendlyError,
  leaveServer,
  normalizeChannelName,
  rotateInvite,
  updateRole,
  updateServer,
  type ChannelRow,
  type RoleInput,
  type RolePermission,
  type RoleRow,
  type ServerRow,
} from "../lib/chat";

type PendingConfirmation = {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "danger" | "accent";
  requiredText?: string;
  action: () => Promise<void>;
};

const ROLE_PERMISSION_OPTIONS: { key: RolePermission; label: string; detail: string }[] = [
  { key: "can_manage_channels", label: "Manage channels", detail: "Create and remove channels." },
  { key: "can_manage_members", label: "Manage members", detail: "Remove members from this server." },
  { key: "can_manage_roles", label: "Manage roles", detail: "Create roles and assign lower roles." },
  { key: "can_delete_messages", label: "Delete messages", detail: "Remove other members' messages." },
  { key: "can_manage_server", label: "Manage server", detail: "Edit server details and invite settings." },
];

const ROLE_COLORS = ["#8b7cff", "#5a9cff", "#38bdf8", "#39c58a", "#e6ad45", "#ec78a4", "#ed765f", "#a1a1aa"];

type RoleDraft = RoleInput & { id: string | null };

function draftFromRole(role: RoleRow): RoleDraft {
  return {
    id: role.id,
    name: role.name,
    color: role.color,
    position: role.position,
    can_manage_channels: role.can_manage_channels,
    can_manage_members: role.can_manage_members,
    can_manage_roles: role.can_manage_roles,
    can_delete_messages: role.can_delete_messages,
    can_manage_server: role.can_manage_server,
  };
}

type Props = {
  server: ServerRow;
  channels: ChannelRow[];
  roles: RoleRow[];
  meId: string;
  isOwner: boolean;
  myRolePosition: number;
  canManageServer: boolean;
  canManageChannels: boolean;
  canManageRoles: boolean;
  grantablePermissions: Record<RolePermission, boolean>;
  onClose: () => void;
  onServerUpdated: (server: ServerRow) => void;
  onChannelsChanged: () => void;
  onRolesChanged: () => void;
  onLeft: () => void;
};

export function ServerSettings({
  server,
  channels,
  roles,
  meId,
  isOwner,
  myRolePosition,
  canManageServer,
  canManageChannels,
  canManageRoles,
  grantablePermissions,
  onClose,
  onServerUpdated,
  onChannelsChanged,
  onRolesChanged,
  onLeft,
}: Props) {
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description);
  const [isPublic, setIsPublic] = useState(server.is_public);
  const [channelName, setChannelName] = useState("");
  const [channelTopic, setChannelTopic] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [roleDraft, setRoleDraft] = useState<RoleDraft | null>(null);

  const inviteLink = `${window.location.origin}/join/${server.invite_code}`;

  async function run(task: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNote("");

    try {
      await task();
      if (success) setNote(success);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(`${label} copied.`);
      setError("");
    } catch {
      setError("Copy is blocked here. Select the text and copy it by hand.");
    }
  }

  function saveGeneral(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const updated = await updateServer(server.id, {
        name: name.trim(),
        description: description.trim(),
        is_public: isPublic,
      });
      onServerUpdated(updated);
    }, "Server updated.");
  }

  function addChannel(event: FormEvent) {
    event.preventDefault();
    const cleaned = normalizeChannelName(channelName);

    if (!cleaned) {
      setError("Use letters, numbers and dashes for the channel name.");
      return;
    }

    void run(async () => {
      const nextPosition = channels.reduce((highest, channel) => Math.max(highest, channel.position), -1) + 1;
      await createChannel(server.id, cleaned, channelTopic.trim(), nextPosition);
      setChannelName("");
      setChannelTopic("");
      onChannelsChanged();
    }, `Channel #${cleaned} created.`);
  }

  function removeChannel(channel: ChannelRow) {
    setConfirmation({
      title: `Delete #${channel.name}?`,
      description: "This also permanently deletes every message in this channel. This can't be undone.",
      confirmLabel: "Delete channel",
      tone: "danger",
      action: async () => {
        await deleteChannel(channel.id);
        onChannelsChanged();
        setNote(`#${channel.name} deleted.`);
      },
    });
  }

  function openNewRole() {
    const highest = roles.reduce((value, role) => Math.max(value, role.position), 0);
    const position = Math.min(highest + 1, isOwner ? 1000 : myRolePosition - 1);
    if (position <= highest || position > 1000) {
      setError("There is no available role rank below your highest role.");
      return;
    }
    setError("");
    setRoleDraft({
      id: null,
      name: "",
      color: ROLE_COLORS[0],
      position,
      can_manage_channels: false,
      can_manage_members: false,
      can_manage_roles: false,
      can_delete_messages: false,
      can_manage_server: false,
    });
  }

  function saveRole(event: FormEvent) {
    event.preventDefault();
    if (!roleDraft || busy) return;
    const name = roleDraft.name.trim();
    if (name.length < 1 || name.length > 24) {
      setError("Role names must be between 1 and 24 characters.");
      return;
    }
    void run(async () => {
      const { id, ...draft } = roleDraft;
      const values: RoleInput = { ...draft, name };
      if (id) await updateRole(id, values);
      else await createRole(server.id, values);
      setRoleDraft(null);
      onRolesChanged();
    }, roleDraft.id ? "Role updated." : "Role created.");
  }

  function removeRole(role: RoleRow) {
    setConfirmation({
      title: `Delete the ${role.name} role?`,
      description: "Members with this role will return to the default Member role. This cannot be undone.",
      confirmLabel: "Delete role",
      tone: "danger",
      action: async () => {
        await deleteRole(role.id);
        setRoleDraft((current) => current?.id === role.id ? null : current);
        onRolesChanged();
        setNote(`${role.name} role deleted.`);
      },
    });
  }

  function rotate() {
    setConfirmation({
      title: "Create a new invite code?",
      description: "The current invite link and code will stop working as soon as the new one is created.",
      confirmLabel: "Replace invite",
      tone: "accent",
      action: async () => {
        const code = await rotateInvite(server.id);
        onServerUpdated({ ...server, invite_code: code });
        setNote("New invite code created.");
      },
    });
  }

  function leave() {
    setConfirmation({
      title: `Leave ${server.name}?`,
      description: "You'll lose access to this server until you join again with an invite.",
      confirmLabel: "Leave server",
      tone: "danger",
      action: async () => {
        await leaveServer(server.id, meId);
        onLeft();
      },
    });
  }

  function removeServer() {
    setConfirmation({
      title: "Delete this server forever?",
      description: `This permanently deletes ${server.name}, its channels, messages, members and roles. This action cannot be undone.`,
      confirmLabel: "Delete server",
      tone: "danger",
      requiredText: server.name,
      action: async () => {
        await deleteServer(server.id);
        onLeft();
      },
    });
  }

  async function performConfirmation() {
    if (!confirmation || busy) return;
    setBusy(true);
    setError("");
    setNote("");

    try {
      await confirmation.action();
      setConfirmation(null);
    } catch (failure) {
      setConfirmation(null);
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileNavOpen, setMobileNavOpen] = useState(() => !searchParams.has("section"));
  const sectionOptions = [
    { id: "overview", label: "Overview", description: "Server identity and general settings", icon: <Settings2 size={17} /> },
    { id: "channels", label: "Channels", description: "Organize text channels", icon: <Hash size={17} />, disabled: !canManageChannels },
    { id: "roles", label: "Roles & Permissions", description: "Manage member roles and access", icon: <Shield size={17} />, disabled: !canManageRoles },
    { id: "invites", label: "Invites", description: "Invite links and access", icon: <Link2 size={17} /> },
    { id: "members", label: "Members", description: "Member management tools", icon: <Users size={17} />, upcoming: true },
    { id: "safety", label: "Safety & Moderation", description: "Auto moderation and safety controls", icon: <ShieldCheck size={17} />, upcoming: true },
    { id: "audit", label: "Audit Log", description: "Review server activity", icon: <ClipboardList size={17} />, upcoming: true },
  ];
  const requestedSection = searchParams.get("section") || "overview";
  const activeSection = sectionOptions.some((item) => item.id === requestedSection && !item.disabled && !item.upcoming)
    ? requestedSection
    : "overview";
  const activeOption = sectionOptions.find((item) => item.id === activeSection)!;

  function chooseSection(id: string) {
    setSearchParams({ section: id });
    setMobileNavOpen(false);
    setError("");
  }

  return (
    <>
      <div className="server-settings-page">
        <header className="server-settings-topbar">
          <button type="button" className="server-settings-back" onClick={onClose}>
            <ArrowLeft size={18} />
            <span>Back to server</span>
          </button>
          <div className="server-settings-brand">
            <span>SERVER SETTINGS</span>
            <h1>{server.name}</h1>
          </div>
        </header>

        <div className="server-settings-workspace">
          <aside className={`server-settings-sidebar ${mobileNavOpen ? "mobile-visible" : "mobile-hidden"}`}>
            <div className="server-settings-sidebar-heading">
              <span>SETTINGS</span>
              <b>{server.name}</b>
            </div>
            <nav aria-label="Server settings categories">
              {sectionOptions.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`server-settings-category ${activeSection === item.id ? "active" : ""} ${item.disabled || item.upcoming ? "disabled" : ""}`}
                  disabled={item.disabled || item.upcoming}
                  onClick={() => chooseSection(item.id)}
                  aria-current={activeSection === item.id ? "page" : undefined}
                  title={item.disabled ? "You need the matching server permission to open this section." : item.upcoming ? "Coming soon" : undefined}
                >
                  <span className="server-settings-category-icon">{item.icon}</span>
                  <span className="server-settings-category-copy">
                    <b>{item.label}</b>
                    {item.upcoming && <small>Coming soon</small>}
                    {item.disabled && <small>Permission required</small>}
                  </span>
                  {activeSection === item.id ? <span className="server-settings-active-mark" /> : <ChevronRight size={15} />}
                </button>
              ))}
            </nav>
            <div className="server-settings-sidebar-footer">
              <span className="server-settings-footer-mark">M</span>
              <span><b>MIZAKI</b><small>Server workspace</small></span>
            </div>
          </aside>

          <main className={`server-settings-main ${mobileNavOpen ? "mobile-hidden" : "mobile-visible"}`}>
            <header className="server-settings-section-header">
              <button type="button" className="server-settings-mobile-back" onClick={() => setMobileNavOpen(true)}>
                <ArrowLeft size={16} /> All settings
              </button>
              <div className="server-settings-section-icon">{activeOption.icon}</div>
              <div>
                <span>SERVER SETTINGS</span>
                <h2>{activeOption.label}</h2>
                <p>{activeOption.description}</p>
              </div>
            </header>

            {error && <div className="banner banner-error" role="alert"><div>{error}</div></div>}
            {note && <div className="banner banner-success" role="status"><div>{note}</div></div>}

            <div className="server-settings-content">
              {activeSection === "overview" && (
                <div className="stack">
                  {general}
                  {danger}
                </div>
              )}

              {activeSection === "channels" && (
                <div className="stack">
                  {channels}
                </div>
              )}

              {activeSection === "roles" && (
                <div className="stack">
                  {roles}
                </div>
              )}

              {activeSection === "invites" && (
                <div className="stack">
                  {invite}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          tone={confirmation.tone}
          requiredText={confirmation.requiredText}
          busy={busy}
          onCancel={() => { if (!busy) setConfirmation(null); }}
          onConfirm={() => void performConfirmation()}
        />
      )}
    </>
  );
}
