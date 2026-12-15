import type { Env } from "../types.ts";
import { json } from "../lib/http.ts";

const REPO = "Kyotaah/mizaki";
const API = "https://api.github.com";
type Opt = { name?: string; value?: unknown; type?: number; options?: Opt[] };
type Interaction = { type?: number; user?: { id?: string }; member?: { user?: { id?: string } }; data?: { name?: string; custom_id?: string; options?: Opt[] } };

function reply(data: Record<string, unknown>, type = 4): Response { return json({ type, data }); }
function clean(v: unknown, max = 160): string {
  return typeof v === "string" ? v.replace(/@everyone/g, "@​everyone").replace(/@here/g, "@​here").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "";
}
function parsedVersion(v: string): number[] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? m.slice(1).map(Number) : null;
}
function cmp(a: string, b: string): number {
  const x = parsedVersion(a), y = parsedVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
function bump(v: string, kind: string): string {
  const [a, b, c] = parsedVersion(v) ?? [1, 0, 0];
  return kind === "major" ? (a + 1) + ".0.0" : kind === "minor" ? a + "." + (b + 1) + ".0" : a + "." + b + "." + (c + 1);
}
function uid(i: Interaction): string { return i.member?.user?.id ?? i.user?.id ?? ""; }
function owner(env: Env, id: string): boolean { return (env.DEV_BOT_OWNER_IDS ?? "").split(",").map((v) => v.trim()).includes(id); }
function parseOptions(i: Interaction): { sub: string; options: Opt[] } {
  const all = i.data?.options ?? [];
  const sub = all.find((v) => v.type === 1);
  return { sub: sub?.name ?? "", options: sub?.options ?? all };
}
function val(options: Opt[], name: string): unknown { return options.find((v) => v.name === name)?.value; }
function fromHex(v: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(v) || v.length % 2) return null;
  return Uint8Array.from({ length: v.length / 2 }, (_, i) => parseInt(v.slice(i * 2, i * 2 + 2), 16));
}
export async function verifyDiscordRequest(body: string, sigHex: string | null, timestamp: string | null, publicKeyHex: string | undefined): Promise<boolean> {
  if (!sigHex || !timestamp || !publicKeyHex || !/^\d{10,}$/.test(timestamp)) return false;
  const sig = fromHex(sigHex), rawKey = fromHex(publicKeyHex), time = Number(timestamp);
  if (!sig || sig.length !== 64 || !rawKey || rawKey.length !== 32 || !Number.isSafeInteger(time) || Math.abs(Date.now() / 1000 - time) > 300) return false;
  try {
    const key = await crypto.subtle.importKey("raw", rawKey, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", key, sig, new TextEncoder().encode(timestamp + body));
  } catch { return false; }
}
async function gh<T>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  if (!env.DEV_BOT_GITHUB_TOKEN) throw new Error("GitHub integration is not configured.");
  const res = await fetch(API + "/repos/" + REPO + path, {
    ...init, headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + env.DEV_BOT_GITHUB_TOKEN, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const raw = await res.text();
  let data: unknown = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { /* empty response */ }
  if (!res.ok) {
    const message = typeof data === "object" && data !== null && "message" in data ? clean((data as { message?: unknown }).message) : "GitHub request failed.";
    throw new Error("GitHub " + res.status + ": " + message);
  }
  return data as T;
}
async function versions(env: Env): Promise<string[]> {
  const refs = await gh<Array<{ ref: string }>>(env, "/git/matching-refs/tags/android-v");
  return refs.map((r) => r.ref.slice("refs/tags/android-v".length)).filter((v) => parsedVersion(v)).sort(cmp);
}
async function latest(env: Env): Promise<string> { return (await versions(env)).at(-1) ?? "1.0.0"; }
async function runs(env: Env): Promise<Array<{ name?: string; status?: string; conclusion?: string | null; html_url?: string }>> {
  const data = await gh<{ workflow_runs?: Array<{ name?: string; status?: string; conclusion?: string | null; html_url?: string }> }>(env, "/actions/runs?per_page=15");
  return data.workflow_runs ?? [];
}
function runRow(r: { name?: string; status?: string; conclusion?: string | null; html_url?: string }): string {
  return "• **" + clean(r.name, 90) + "** — " + (r.status === "completed" ? r.conclusion ?? "completed" : r.status ?? "unknown") + " ([run](" + (r.html_url ?? "https://github.com/" + REPO + "/actions") + "))";
}
async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(bytes.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function confirmId(env: Env, version: string): Promise<string> {
  if (!env.DEV_BOT_ACTION_SECRET) throw new Error("Release confirmation secret is missing.");
  const expires = Math.floor(Date.now() / 1000) + 600;
  const signature = await hmac(env.DEV_BOT_ACTION_SECRET, "release|" + version + "|" + expires);
  return "mizaki-confirm:" + version + ":" + expires + ":" + signature;
}
async function createTag(env: Env, version: string): Promise<string> {
  const list = await versions(env);
  const current = list.at(-1) ?? "1.0.0";
  if (list.includes(version)) throw new Error("That release tag already exists.");
  if (cmp(version, current) <= 0) throw new Error("Version must be higher than v" + current + ".");
  const main = await gh<{ object: { sha: string } }>(env, "/git/ref/heads/main");
  await gh(env, "/git/refs", { method: "POST", body: JSON.stringify({ ref: "refs/tags/android-v" + version, sha: main.object.sha }) });
  try {
    // GitHub's ref-creation API is not a push event. Explicitly dispatch the release
    // workflow with the newly-created tag as its ref.
    await gh(env, "/actions/workflows/mizaki-native-release.yml/dispatches", {
      method: "POST",
      body: JSON.stringify({ ref: "android-v" + version }),
    });
  } catch (error) {
    // Do not leave a dead release tag if GitHub Actions could not be dispatched.
    try {
      await gh(env, "/git/refs/tags/android-v" + version, { method: "DELETE" });
    } catch (cleanupError) {
      console.error("[devbot] dispatch failed and tag cleanup failed:", cleanupError instanceof Error ? cleanupError.message : "unknown error");
      throw new Error("The tag exists, but GitHub Actions could not start and the tag could not be removed. Check GitHub Actions.");
    }
    throw new Error("GitHub Actions could not start; the temporary tag was removed. Check the GitHub token's Actions: write permission.");
  }
  return main.object.sha;
}
async function release(env: Env, sub: string, opts: Opt[]): Promise<Record<string, unknown>> {
  if (sub === "preview" || sub === "create") {
    const current = await latest(env);
    const kind = clean(val(opts, "kind"), 16) || "patch";
    const requested = clean(val(opts, "version"), 24);
    const version = kind === "custom" ? requested : bump(current, kind);
    if (!parsedVersion(version) || cmp(version, current) <= 0) throw new Error("Choose a valid version higher than v" + current + ".");
    const content = "**MIZAKI Android release**\nCurrent: v" + current + "\nNext: v" + version + "\n\nConfirming creates android-v" + version + " from main and starts the existing signed APK workflow. APK publication waits for all checks.";
    if (sub === "preview") return { content, flags: 64 };
    const id = await confirmId(env, version);
    return { content: content + "\n\nConfirmation expires in 10 minutes.", flags: 64, components: [{ type: 1, components: [{ type: 2, style: 3, label: "Confirm release", custom_id: id }, { type: 2, style: 2, label: "Cancel", custom_id: "mizaki-cancel" }] }] };
  }
  if (sub === "latest" || sub === "history") {
    const list = await gh<Array<{ tag_name: string; name?: string; html_url: string; draft?: boolean; prerelease?: boolean }>>(env, "/releases?per_page=20");
    const items = list.filter((r) => r.tag_name.startsWith("android-v") && !r.draft && !r.prerelease);
    if (sub === "latest") return { content: items[0] ? "**" + clean(items[0].name ?? items[0].tag_name) + "**\n[" + items[0].tag_name + "](" + items[0].html_url + ")" : "No Android release found.", flags: 64 };
    return { content: items.length ? items.slice(0, 8).map((r) => "• [" + r.tag_name + "](" + r.html_url + ")").join("\n") : "No releases found.", flags: 64 };
  }
  if (sub === "status") {
    const [tags, all] = await Promise.all([versions(env), runs(env)]);
    const recent = all.filter((r) => r.name?.includes("Native Android Release")).slice(0, 5);
    return { content: "Latest tag: v" + (tags.at(-1) ?? "none") + "\n" + (recent.length ? recent.map(runRow).join("\n") : "No recent release runs."), flags: 64 };
  }
  throw new Error("Unknown release subcommand.");
}
async function repo(env: Env, sub: string): Promise<Record<string, unknown>> {
  if (sub === "branches") {
    const data = await gh<Array<{ name: string; commit: { sha: string } }>>(env, "/branches?per_page=20");
    return { content: data.slice(0, 15).map((b) => "• " + b.name + " — " + b.commit.sha.slice(0, 8)).join("\n") || "No branches.", flags: 64 };
  }
  const data = await gh<Array<{ sha: string; html_url: string; commit: { message: string } }>>(env, "/commits?per_page=8");
  return { content: data.map((c) => "• [" + clean(c.commit.message.split("\n")[0], 80) + "](" + c.html_url + ") — " + c.sha.slice(0, 7)).join("\n"), flags: 64 };
}
async function prs(env: Env, sub: string, opts: Opt[]): Promise<Record<string, unknown>> {
  if (sub === "list") {
    const data = await gh<Array<{ number: number; title: string; html_url: string; draft: boolean; head: { ref: string }; base: { ref: string } }>>(env, "/pulls?state=open&per_page=15");
    return { content: data.length ? data.map((p) => "• **#" + p.number + "** [" + clean(p.title, 100) + "](" + p.html_url + ") (" + p.head.ref + " → " + p.base.ref + ")").join("\n") : "No open PRs.", flags: 64 };
  }
  const number = Number(val(opts, "number"));
  if (!Number.isInteger(number) || number < 1) throw new Error("Enter a valid PR number.");
  const p = await gh<{ title: string; html_url: string; state: string; merged: boolean; additions: number; deletions: number; changed_files: number; head: { sha: string; ref: string }; base: { ref: string } }>(env, "/pulls/" + number);
  if (sub === "view") return { content: "**[#" + number + " " + clean(p.title, 120) + "](" + p.html_url + ")**\nState: " + (p.merged ? "merged" : p.state) + "\n" + p.head.ref + " → " + p.base.ref + "\n+" + p.additions + " / -" + p.deletions + " · " + p.changed_files + " files", flags: 64 };
  const checks = await gh<{ check_runs?: Array<{ name: string; status: string; conclusion?: string | null; html_url: string }> }>(env, "/commits/" + p.head.sha + "/check-runs?per_page=30");
  return { content: "**PR #" + number + " checks**\n" + (checks.check_runs?.map((c) => "• " + clean(c.name, 80) + " — " + (c.status === "completed" ? c.conclusion : c.status) + " ([details](" + c.html_url + "))").join("\n") || "No checks reported."), flags: 64 };
}
async function android(env: Env, sub: string): Promise<Record<string, unknown>> {
  if (sub === "build-debug") {
    await gh(env, "/actions/workflows/mizaki-native-android.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: "main" }) });
    return { content: "Debug APK workflow dispatched for main. Use /android status to check it. This debug APK installs separately and cannot update the release-signed app.", flags: 64 };
  }
  const all = await runs(env);
  const recent = all.filter((r) => r.name?.includes("Native Android")).slice(0, 8);
  return { content: recent.length ? recent.map(runRow).join("\n") : "No Android workflow runs found.", flags: 64 };
}
async function devIssue(env: Env, opts: Opt[]): Promise<Record<string, unknown>> {
  const title = clean(val(opts, "title"), 120), body = clean(val(opts, "body"), 1600);
  if (title.length < 4) throw new Error("Issue title must contain at least 4 characters.");
  const item = await gh<{ number: number; title: string; html_url: string }>(env, "/issues", { method: "POST", body: JSON.stringify({ title, body: body || "Created by MIZAKI DevBot." }) });
  return { content: "Created issue #" + item.number + ": [" + clean(item.title, 100) + "](" + item.html_url + ")", flags: 64 };
}
async function button(env: Env, event: Interaction, id: string): Promise<Response> {
  const custom = event.data?.custom_id ?? "";
  if (custom === "mizaki-cancel") return reply({ content: "Cancelled.", flags: 64, components: [] }, 7);
  if (!owner(env, id)) return reply({ content: "Only the configured owner can confirm releases.", flags: 64, components: [] }, 7);
  if (!env.DEV_BOT_ACTION_SECRET) return reply({ content: "Release confirmation is not configured.", flags: 64, components: [] }, 7);
  const parts = custom.split(":");
  const version = parts[1], expires = Number(parts[2]);
  if (parts.length !== 4 || parts[0] !== "mizaki-confirm" || !parsedVersion(version) || !Number.isSafeInteger(expires) || expires < Date.now() / 1000) return reply({ content: "Confirmation expired. Run /release create again.", flags: 64, components: [] }, 7);
  const sig = await hmac(env.DEV_BOT_ACTION_SECRET, "release|" + version + "|" + expires);
  if (sig !== parts[3]) return reply({ content: "Invalid confirmation.", flags: 64, components: [] }, 7);
  try {
    const sha = await createTag(env, version);
    return reply({ content: "Created android-v" + version + " at " + sha.slice(0, 8) + ". The signed release workflow has started; the APK is not available until it succeeds. [View Actions](https://github.com/" + REPO + "/actions).", flags: 64, components: [] }, 7);
  } catch (error) {
    return reply({ content: "Release not created: " + (error instanceof Error ? clean(error.message, 180) : "unknown error"), flags: 64, components: [] }, 7);
  }
}
export async function handleDevBot(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!env.DISCORD_APP_PUBLIC_KEY) return json({ error: "Discord DevBot is not configured." }, 503);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 65536) return json({ error: "Payload too large." }, 413);
  const body = await request.text();
  if (body.length > 65536) return json({ error: "Payload too large." }, 413);
  if (!await verifyDiscordRequest(body, request.headers.get("x-signature-ed25519"), request.headers.get("x-signature-timestamp"), env.DISCORD_APP_PUBLIC_KEY)) return json({ error: "Invalid Discord signature." }, 401);
  let event: Interaction;
  try { event = JSON.parse(body) as Interaction; } catch { return json({ error: "Invalid JSON." }, 400); }
  if (event.type === 1) return json({ type: 1 });
  if (event.type !== 2 && event.type !== 3) return json({ error: "Unsupported interaction." }, 400);
  const id = uid(event);
  if (!id) return reply({ content: "Unable to identify Discord user.", flags: 64 });
  if (event.type === 3) return button(env, event, id);
  const command = event.data?.name ?? "", parsed = parseOptions(event);
  const publicCommands = ["help", "status", "version", "dashboard"];
  if (!publicCommands.includes(command) && !owner(env, id)) return reply({ content: "This command is restricted to the configured owner.", flags: 64 });
  try {
    let result: Record<string, unknown>;
    switch (command) {
      case "help":
        result = { content: "**MIZAKI DevBot**\n/dashboard overview\n/status project status\n/version latest Android version\n/release preview|create|status|latest|history\n/repo branches|commits\n/pr list|view|checks\n/android build-debug|status\n/dev issue\n/workflow recent\n/config integration readiness", flags: 64 };
        break;
      case "dashboard": {
        const [v, p, all] = await Promise.all([latest(env), gh<unknown[]>(env, "/pulls?state=open&per_page=15"), runs(env)]);
        result = { content: "**MIZAKI dashboard**\nAndroid v" + v + "\nOpen PRs: " + p.length + "\nLatest workflow: " + (all[0] ? clean(all[0].name, 80) + " — " + all[0].status : "none") + "\n[Repo](https://github.com/" + REPO + ") · [Actions](https://github.com/" + REPO + "/actions)", flags: 64 };
        break;
      }
      case "status": {
        const [main, all] = await Promise.all([gh<{ object: { sha: string } }>(env, "/git/ref/heads/main"), runs(env)]);
        result = { content: "Main: " + main.object.sha.slice(0, 12) + "\nLatest workflow: " + (all[0] ? clean(all[0].name, 90) + " — " + all[0].status : "none") + "\n[Actions](https://github.com/" + REPO + "/actions)", flags: 64 };
        break;
      }
      case "version": result = { content: "Latest Android version: v" + await latest(env) + "\n[Releases](https://github.com/" + REPO + "/releases)", flags: 64 }; break;
      case "release": result = await release(env, parsed.sub, parsed.options); break;
      case "repo": result = await repo(env, parsed.sub); break;
      case "pr": result = await prs(env, parsed.sub, parsed.options); break;
      case "android": result = await android(env, parsed.sub); break;
      case "dev":
        if (parsed.sub !== "issue") throw new Error("Unknown dev subcommand.");
        result = await devIssue(env, parsed.options);
        break;
      case "workflow": {
        if (parsed.sub !== "recent") throw new Error("Unknown workflow subcommand.");
        const all = await runs(env);
        result = { content: all.slice(0, 10).map(runRow).join("\n") || "No workflow runs.", flags: 64 };
        break;
      }
      case "config":
        result = { content: "Discord key: " + (env.DISCORD_APP_PUBLIC_KEY ? "set" : "missing") + "\nGitHub token: " + (env.DEV_BOT_GITHUB_TOKEN ? "set" : "missing") + "\nOwner allowlist: " + (env.DEV_BOT_OWNER_IDS ? "set" : "missing") + "\nConfirmation secret: " + (env.DEV_BOT_ACTION_SECRET ? "set" : "missing") + "\nSecret values are never shown.", flags: 64 };
        break;
      default: result = { content: "Unknown command. Use /help.", flags: 64 };
    }
    return reply(result);
  } catch (error) {
    console.error("[devbot] command failed:", error instanceof Error ? error.message : "unknown error");
    return reply({ content: "Command failed: " + (error instanceof Error ? clean(error.message, 180) : "unknown error"), flags: 64 });
  }
}
