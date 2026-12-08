import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import type { AppSession } from "../lib/auth";
import { hasSupabaseConfig } from "../lib/supabase";
import {
  friendlyError,
  listChannels,
  listMembers,
  listMyServers,
  listRoles,
  type ChannelRow,
  type MemberRow,
  type RolePermission,
  type RoleRow,
  type ServerRow,
} from "../lib/chat";
import { ServerSettings } from "../components/ServerSettings";

type RouteState = { returnTo?: string };

export function ServerSettingsPage({ session }: { session: AppSession }) {
  const { serverId = "" } = useParams<{ serverId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [server, setServer] = useState<ServerRow | null>(null);
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadServerData = useCallback(async () => {
    if (!hasSupabaseConfig || session.demo) {
      setError("Server settings require a connected MIZAKI account.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const myServers = await listMyServers(session.user.id);
      const currentServer = myServers.find((item) => item.id === serverId);
      if (!currentServer) throw new Error("You don't have access to this server.");

      const [channelRows, roleRows, memberRows] = await Promise.all([
        listChannels(serverId),
        listRoles(serverId),
        listMembers(serverId),
      ]);
      setServer(currentServer);
      setChannels(channelRows);
      setRoles(roleRows);
      setMembers(memberRows);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setLoading(false);
    }
  }, [serverId, session.demo, session.user.id]);

  useEffect(() => {
    void loadServerData();
  }, [loadServerData]);

  const isOwner = server?.owner_id === session.user.id;
  const myMember = members.find((member) => member.user_id === session.user.id);
  const roleById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const myRole = myMember?.role_id ? roleById.get(myMember.role_id) : undefined;
  const myRolePosition = isOwner ? Number.POSITIVE_INFINITY : (myRole?.position ?? -1);

  const canManageServer = Boolean(isOwner || myRole?.can_manage_server);
  const canManageChannels = Boolean(isOwner || myRole?.can_manage_channels);
  const canManageRoles = Boolean(isOwner || myRole?.can_manage_roles);
  const grantablePermissions: Record<RolePermission, boolean> = {
    can_manage_channels: Boolean(isOwner || myRole?.can_manage_channels),
    can_manage_members: Boolean(isOwner || myRole?.can_manage_members),
    can_manage_roles: Boolean(isOwner || myRole?.can_manage_roles),
    can_delete_messages: Boolean(isOwner || myRole?.can_delete_messages),
    can_manage_server: Boolean(isOwner || myRole?.can_manage_server),
  };

  const routeState = (location.state ?? null) as RouteState | null;
  const fallbackReturn = `/servers/${serverId}`;
  const returnTo = routeState?.returnTo?.startsWith(fallbackReturn)
    ? routeState.returnTo
    : fallbackReturn;

  const refreshChannels = async () => {
    setChannels(await listChannels(serverId));
  };
  const refreshRoles = async () => {
    setRoles(await listRoles(serverId));
  };

  if (loading) {
    return (
      <div className="server-settings-loading" role="status" aria-live="polite">
        <span className="skeleton skeleton-line" />
        <span className="skeleton skeleton-line short" />
        <span className="skeleton skeleton-card" />
      </div>
    );
  }

  if (error || !server) {
    return (
      <div className="server-settings-error-page">
        <button type="button" className="btn btn-plain" onClick={() => navigate("/servers")}>Back to servers</button>
        <div className="empty">
          <b>Server settings unavailable</b>
          <span>{error || "This server could not be found."}</span>
        </div>
      </div>
    );
  }

  return (
    <ServerSettings
      server={server}
      channels={channels}
      roles={roles}
      meId={session.user.id}
      isOwner={Boolean(isOwner)}
      myRolePosition={myRolePosition}
      canManageServer={canManageServer}
      canManageChannels={canManageChannels}
      canManageRoles={canManageRoles}
      grantablePermissions={grantablePermissions}
      onClose={() => navigate(returnTo)}
      onServerUpdated={setServer}
      onChannelsChanged={() => void refreshChannels().catch((failure) => setError(friendlyError(failure)))}
      onRolesChanged={() => void refreshRoles().catch((failure) => setError(friendlyError(failure)))}
      onLeft={() => navigate("/servers", { replace: true })}
    />
  );
}
