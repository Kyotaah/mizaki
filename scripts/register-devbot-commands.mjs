#!/usr/bin/env node

const token = process.env.DISCORD_BOT_TOKEN;
const applicationId = process.env.DISCORD_APPLICATION_ID;
const guildId = process.env.DISCORD_GUILD_ID;
if (!token || !applicationId) {
  console.error("Set DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID before registering slash commands.");
  process.exit(1);
}

const sub = (name, description, options = []) => ({ type: 1, name, description, options });
const stringOption = (name, description, required = false, choices) => ({
  type: 3, name, description, required, ...(choices ? { choices } : {}),
});
const kindChoices = ["patch", "minor", "major", "custom"].map((value) => ({ name: value, value }));
const commands = [
  { name: "help", description: "Show MIZAKI DevBot commands." },
  { name: "dashboard", description: "Show MIZAKI project overview." },
  { name: "status", description: "Check main branch and latest workflow." },
  { name: "version", description: "Show the latest Android release version." },
  {
    name: "release",
    description: "Preview, create and inspect Android releases.",
    options: [
      sub("preview", "Preview the next release version.", [stringOption("kind", "Version increment type.", true, kindChoices), stringOption("version", "Required only when kind is custom.")]),
      sub("create", "Prepare a release and ask for confirmation.", [stringOption("kind", "Version increment type.", true, kindChoices), stringOption("version", "Required only when kind is custom.")]),
      sub("status", "Show recent signed Android release builds."),
      sub("latest", "Show the latest published Android release."),
      sub("history", "Show recent Android releases."),
    ],
  },
  {
    name: "repo",
    description: "Inspect repository activity.",
    options: [sub("branches", "List repository branches."), sub("commits", "Show recent commits on the default branch.")],
  },
  {
    name: "pr",
    description: "Inspect pull requests and checks.",
    options: [
      sub("list", "List open pull requests."),
      sub("view", "Show pull request details.", [{ type: 4, name: "number", description: "Pull request number.", required: true }]),
      sub("checks", "Show pull request status checks.", [{ type: 4, name: "number", description: "Pull request number.", required: true }]),
    ],
  },
  {
    name: "android",
    description: "Build and inspect Android APK workflows.",
    options: [sub("build-debug", "Start a separate debug APK build on main."), sub("status", "Show recent Android build runs.")],
  },
  {
    name: "dev",
    description: "Create development tracking items.",
    options: [sub("issue", "Create a GitHub issue.", [stringOption("title", "Issue title.", true), stringOption("body", "Issue details.")])],
  },
  {
    name: "workflow",
    description: "Inspect GitHub Actions.",
    options: [sub("recent", "Show recent Actions runs.")],
  },
  { name: "config", description: "Check which DevBot integrations are configured." },
];

const endpoint = guildId
  ? `https://discord.com/api/v10/applications/${applicationId}/guilds/${guildId}/commands`
  : `https://discord.com/api/v10/applications/${applicationId}/commands`;
const response = await fetch(endpoint, {
  method: "PUT",
  headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(commands),
});
const body = await response.text();
if (!response.ok) {
  console.error(`Discord command registration failed (${response.status}): ${body}`);
  process.exit(1);
}
const registered = JSON.parse(body);
console.log(`Registered ${registered.length} MIZAKI DevBot commands ${guildId ? "for test guild " + guildId : "globally"}.`);
console.log(registered.map((command) => "/" + command.name).join("\n"));
