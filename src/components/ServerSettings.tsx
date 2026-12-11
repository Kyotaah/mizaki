import { useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, ChevronRight, ClipboardList, Copy, Hash, Link2, Lock, LogOut, Pencil, Plus, RefreshCw, Settings2, Shield, ShieldCheck, Trash2, Users } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import { AuditLog } from "./AuditLog";
import { MenuSelect } from "./MenuSelect";
import { SLOWMODE_CHOICES, formatSeconds } from "../lib/discord";
import { saveSlowmode } from "../lib/social";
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

type SettingSection = {
  id: string;
  label: string;
  description: string;
  icon: ReactNode;
  disabled?: boolean;
  upcoming?: boolean;
};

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
  const sectionOptions: SettingSection[] = [
    { id: "overview", label: "Overview", description: "Server identity and general settings", icon: <Settings2 size={17} /> },
    { id: "channels", label: "Channels", description: "Organize text channels", icon: <Hash size={17} />, disabled: !canManageChannels },
    { id: "roles", label: "Roles & Permissions", description: "Manage member roles and access", icon: <Shield size={17} />, disabled: !canManageRoles },
    { id: "invites", label: "Invites", description: "Invite links and access", icon: <Link2 size={17} /> },
    { id: "members", label: "Members", description: "Member management tools", icon: <Users size={17} />, upcoming: true },
    { id: "safety", label: "Safety & Moderation", description: "Auto moderation and safety controls", icon: <ShieldCheck size={17} />, upcoming: true },
    { id: "audit", label: "Audit Log", description: "Review moderation activity from the last 90 days", icon: <ClipboardList size={17} />, disabled: !canManageServer },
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
          <aside className={"server-settings-sidebar " + (mobileNavOpen ? "mobile-visible" : "mobile-hidden")}>
            <div className="server-settings-sidebar-heading">
              <span>SETTINGS</span>
              <b>{server.name}</b>
            </div>
            <nav aria-label="Server settings categories">
              {sectionOptions.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={"server-settings-category " + (activeSection === item.id ? "active " : "") + (item.disabled || item.upcoming ? "disabled" : "")}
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
                  {activeSection === item.id ? <span className="server-settings-active-mark" /> : item.disabled || item.upcoming ? <Lock size={14} /> : <ChevronRight size={15} /> }
                </button>
              ))}
            </nav>
            <div className="server-settings-sidebar-footer">
              <span className="server-settings-footer-mark">M</span>
              <span><b>MIZAKI</b><small>Server workspace</small></span>
            </div>
          </aside>

          <main className={"server-settings-main " + (mobileNavOpen ? "mobile-hidden" : "mobile-visible")}>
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
                          {canManageServer && (
          <form onSubmit={saveGeneral}>
            <h3 className="group-title">General</h3>
            <div className="group form-group">
              <label className="form-row" htmlFor="set-name">
                <span>Name</span>
                <input id="set-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={40} required />
              </label>
              <label className="form-row" htmlFor="set-desc">
                <span>About</span>
                <input id="set-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="Optional" />
              </label>
              <div className="row">
                <span className="row-body">
                  <span className="row-title" id="listed-label">Listed in Discover</span>
                  <span className="row-sub">Anyone signed in can find and join.</span>
                </span>
                <button type="button" role="switch" aria-checked={isPublic} aria-labelledby="listed-label" className={`switch ${isPublic ? "on" : ""}`} onClick={() => setIsPublic(!isPublic)}>
                  <i />
                </button>
              </div>
            </div>
            <button className="btn btn-primary btn-block settings-save" type="submit" disabled={busy || name.trim().length < 2}>
              Save changes
            </button>
          </form>
        )}
                          <section aria-label={isOwner ? "Danger zone" : "Leave server"}>
          <div className="group">
            {isOwner ? (
              <button type="button" className="row row-danger has-tile" onClick={removeServer} disabled={busy}>
                <span className="tile tile-red"><Trash2 size={17} /></span>
                <span className="row-body"><span className="row-title">Delete server forever</span></span>
              </button>
            ) : (
              <button type="button" className="row row-danger has-tile" onClick={leave} disabled={busy}>
                <span className="tile tile-red"><LogOut size={17} /></span>
                <span className="row-body"><span className="row-title">Leave server</span></span>
              </button>
            )}
          </div>
        </section>
                </div>
              )}

              {activeSection === "channels" && <div className="stack">        {canManageChannels && (
          <section aria-labelledby="channels-title">
            <h3 className="group-title" id="channels-title">Channels</h3>
            <div className="group">
              {channels.map((channel) => (
                <div key={channel.id} className="row">
                  <Hash size={17} aria-hidden="true" className="row-lead" />
                  <span className="row-body"><span className="row-title">{channel.name}</span></span>
                  <span className="slowmode-row" title="Slowmode: how long each member waits between messages">
                    <MenuSelect
                      label={`Slowmode for ${channel.name}`}
                      variant="pill"
                      value={String(channel.slowmode_seconds ?? 0)}
                      options={SLOWMODE_CHOICES.map((seconds) => ({
                        value: String(seconds),
                        label: seconds === 0 ? "No slowmode" : `Slowmode ${formatSeconds(seconds)}`,
                        description: seconds === 0 ? "Members can send freely" : `One message every ${formatSeconds(seconds)} per member`,
                      }))}
                      onChange={(value) => void run(async () => {
                        await saveSlowmode(channel.id, Number(value));
                        onChannelsChanged();
                      }, "Slowmode updated.")}
                    />
                  </span>
                  <button
                    type="button"
                    className="icon-button flat"
                    onClick={() => removeChannel(channel)}
                    disabled={busy || channels.length <= 1}
                    aria-label={`Delete channel ${channel.name}`}
                    title={channels.length <= 1 ? "A server needs at least one channel" : "Delete channel"}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={addChannel} className="settings-new-channel">
              <div className="group form-group">
                <label className="form-row" htmlFor="new-channel">
                  <span>New</span>
                  <input
                    id="new-channel"
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="script-help"
                    maxLength={30}
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </label>
                <label className="form-row" htmlFor="new-channel-topic">
                  <span>Topic</span>
                  <input
                    id="new-channel-topic"
                    value={channelTopic}
                    onChange={(e) => setChannelTopic(e.target.value)}
                    placeholder="Optional"
                    maxLength={120}
                  />
                </label>
              </div>
              <button className="btn btn-primary btn-block settings-save" type="submit" disabled={busy || !channelName.trim()}>
                Create channel
              </button>
            </form>
          </section>
        )}</div>}
              {activeSection === "roles" && <div className="stack">        {canManageRoles && (
          <section aria-labelledby="server-roles-title" className="server-role-settings">
            <h3 className="group-title" id="server-roles-title">Roles & permissions</h3>
            <p className="group-footer">Higher roles outrank lower roles. You can only edit roles below your own rank.</p>
            <div className="group server-role-list">
              {roles.map((role) => {
                const canEdit = !role.is_default && (isOwner || role.position < myRolePosition);
                return (
                  <div className="server-role-row" key={role.id}>
                    <span className="server-role-swatch" style={{ backgroundColor: role.color }} />
                    <span className="server-role-copy">
                      <b>{role.name}</b>
                      <small>{role.is_default ? "Default member role" : `Rank ${role.position}`}</small>
                    </span>
                    {role.is_default && <span className="chip">Default</span>}
                    {canEdit && (
                      <button type="button" className="icon-button flat" aria-label={`Edit ${role.name} role`}
                        onClick={() => { setError(""); setRoleDraft(draftFromRole(role)); }}>
                        <Pencil size={16} />
                      </button>
                    )}
                    {canEdit && (
                      <button type="button" className="icon-button flat danger" aria-label={`Delete ${role.name} role`}
                        onClick={() => removeRole(role)} disabled={busy}>
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {roleDraft && (
              <form className="server-role-editor" onSubmit={saveRole}>
                <div className="server-role-editor-heading">
                  <b>{roleDraft.id ? "Edit role" : "Create role"}</b>
                  <span className="chip">Rank {roleDraft.position}</span>
                </div>
                <label className="server-role-name">
                  <span>Role name</span>
                  <input value={roleDraft.name} onChange={(event) => setRoleDraft({ ...roleDraft, name: event.target.value })}
                    maxLength={24} minLength={1} placeholder="e.g. Moderator" required />
                </label>

                <div className="server-role-color-field">
                  <span>Role color</span>
                  <div className="server-role-colors" role="group" aria-label="Role color">
                    {ROLE_COLORS.map((color) => (
                      <button key={color} type="button" aria-label={color} aria-pressed={roleDraft.color === color}
                        className={roleDraft.color === color ? "server-role-color selected" : "server-role-color"}
                        style={{ backgroundColor: color }}
                        onClick={() => setRoleDraft({ ...roleDraft, color })} />
                    ))}
                  </div>
                </div>

                <div className="server-role-permission-list">
                  <span className="server-role-permission-heading"><Shield size={15} /> Permissions</span>
                  {ROLE_PERMISSION_OPTIONS.map((permission) => {
                    const checked = roleDraft[permission.key];
                    const canGrant = isOwner || grantablePermissions[permission.key];
                    return (
                      <div className="server-role-permission" key={permission.key}>
                        <span><b>{permission.label}</b><small>{permission.detail}</small></span>
                        <button type="button" role="switch" aria-label={permission.label} aria-checked={checked}
                          className={`server-role-permission-switch ${checked ? "on" : ""}`}
                          disabled={!canGrant && !checked}
                          onClick={() => setRoleDraft({ ...roleDraft, [permission.key]: !checked })}>
                          <i />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="server-role-editor-actions">
                  <button className="btn btn-primary" type="submit" disabled={busy || !roleDraft.name.trim()}>
                    <Check size={15} /> {busy ? "Saving…" : roleDraft.id ? "Save role" : "Create role"}
                  </button>
                  <button className="btn btn-plain" type="button" disabled={busy} onClick={() => setRoleDraft(null)}>Cancel</button>
                </div>
                {!isOwner && <p className="group-footer">Permissions you do not hold are locked. MIZAKI's server rules also enforce role hierarchy and permission limits.</p>}
              </form>
            )}

            {!roleDraft && (
              <button type="button" className="btn btn-tinted btn-block" onClick={openNewRole} disabled={busy}>
                <Plus size={16} /> Create a role
              </button>
            )}
          </section>
        )}</div>}
              {activeSection === "audit" && <AuditLog serverId={server.id} />}
              {activeSection === "invites" && <div className="stack">        <section aria-labelledby="invite-title">
          <h3 className="group-title" id="invite-title">Invite people</h3>
          <div className="group form-group">
            <label className="form-row" htmlFor="invite-link">
              <span>Link</span>
              <input id="invite-link" readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-tinted btn-sm" onClick={() => void copy(inviteLink, "Invite link")}>
                <Copy size={14} /> Copy
              </button>
            </label>
            <label className="form-row" htmlFor="invite-code-field">
              <span>Code</span>
              <input id="invite-code-field" readOnly value={server.invite_code} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-tinted btn-sm" onClick={() => void copy(server.invite_code, "Invite code")}>
                <Copy size={14} /> Copy
              </button>
            </label>
            {canManageServer && (
              <button type="button" className="row" onClick={rotate} disabled={busy}>
                <span className="row-body"><span className="row-title">Make a new invite code</span><span className="row-sub">The old link stops working.</span></span>
                <RefreshCw size={16} className="row-chevron" />
              </button>
            )}
          </div>
        </section></div>}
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
