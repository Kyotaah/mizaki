export type PresenceActivityInput = {
  activityKey: string;
  activityType: "game" | "app" | "music" | "custom";
  appId?: string;
  appName: string;
  details?: string;
  state?: string;
  startedAt?: string;
};

export type PresenceSdkOptions = {
  baseUrl: string;
  accessToken: string;
  fetcher?: typeof fetch;
};

export type PresencePairingOptions = {
  baseUrl: string;
  code: string;
  deviceName: string;
  fetcher?: typeof fetch;
};

type ApiError = { error?: string };
type ExchangeResponse = { success?: boolean; accessToken?: string; sourceKey?: string };

function apiBase(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("MIZAKI Rich Presence requires HTTPS.");
  }
  return url.origin;
}

/**
 * Client for a paired MIZAKI game/app integration.
 *
 * The access token is scoped to the paired member's game-sdk source. Store it
 * in a private per-user credential store and never include it in a public build.
 */
export class MizakiPresenceClient {
  private readonly baseUrl: string;
  private readonly accessToken: string;
  private readonly fetcher: typeof fetch;

  constructor(options: PresenceSdkOptions) {
    this.baseUrl = apiBase(options.baseUrl);
    if (!options.accessToken || options.accessToken.length < 40) {
      throw new Error("A valid MIZAKI game integration token is required.");
    }
    this.accessToken = options.accessToken;
    this.fetcher = options.fetcher ?? fetch;
  }

  /** Exchange a one-time code created in MIZAKI Settings for a scoped token. */
  static async pair(options: PresencePairingOptions): Promise<MizakiPresenceClient> {
    const baseUrl = apiBase(options.baseUrl);
    const fetcher = options.fetcher ?? fetch;
    const response = await fetcher(new URL("/api/presence/exchange", baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        code: options.code.trim().toUpperCase(),
        deviceName: options.deviceName.trim().slice(0, 64),
      }),
    });
    const result = await response.json().catch(() => ({})) as ExchangeResponse & ApiError;
    if (!response.ok || result.success !== true || !result.accessToken || result.sourceKey !== "game-sdk") {
      throw new Error(result.error || "MIZAKI game integration pairing failed.");
    }
    return new MizakiPresenceClient({ baseUrl, accessToken: result.accessToken, fetcher });
  }

  /**
   * Return the scoped credential so the host integration can persist it in its
   * own secure per-user store. Never log or embed this value in a shared build.
   */
  exportCredentialForSecureStorage(): string {
    return this.accessToken;
  }

  /** Publish the connector's current activity. Refresh it every 25–30 seconds while active. */
  async publish(activity: PresenceActivityInput): Promise<void> {
    if (!/^[A-Za-z0-9._:-]{1,64}$/.test(activity.activityKey)) {
      throw new Error("Invalid activity key.");
    }
    if (!activity.appName.trim()) throw new Error("Activity name is required.");

    await this.request("/api/presence/activity", "PUT", {
      sourceKey: "game-sdk",
      activityKey: activity.activityKey,
      activityType: activity.activityType,
      appId: activity.appId ?? "",
      appName: activity.appName,
      details: activity.details ?? "",
      state: activity.state ?? "",
      startedAt: activity.startedAt ?? new Date().toISOString(),
    });
  }

  /** Clear an activity when its game/app session ends. */
  async clear(activityKey: string): Promise<void> {
    if (!/^[A-Za-z0-9._:-]{1,64}$/.test(activityKey)) {
      throw new Error("Invalid activity key.");
    }
    const url = new URL("/api/presence/activity", this.baseUrl);
    url.searchParams.set("sourceKey", "game-sdk");
    url.searchParams.set("activityKey", activityKey);
    await this.request(url.pathname + url.search, "DELETE");
  }

  private async request(path: string, method: "PUT" | "DELETE", body?: unknown): Promise<void> {
    const response = await this.fetcher(new URL(path, this.baseUrl), {
      method,
      headers: {
        "Authorization": "Bearer " + this.accessToken,
        "Accept": "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({})) as ApiError & { accepted?: boolean; reason?: string };
    if (!response.ok) throw new Error(result.error || "MIZAKI Rich Presence request failed.");
    if (result.accepted === false) {
      throw new Error(result.reason === "sharing_disabled"
        ? "The member has turned off MIZAKI activity sharing."
        : "MIZAKI did not accept the activity update.");
    }
  }
}
