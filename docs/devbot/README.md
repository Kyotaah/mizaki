# MIZAKI DevBot

Discord slash-command automation for the existing MIZAKI repository. The interaction endpoint runs inside the current Cloudflare Worker, so no always-on server or separate repository is required.

## Commands implemented in this first slice

| Command | Access | Behavior |
| --- | --- | --- |
| `/help` | Everyone | Lists commands. |
| `/dashboard` | Everyone | Shows latest Android tag, open PR count, and latest workflow. |
| `/status` | Everyone | Shows main commit and latest workflow. |
| `/version` | Everyone | Shows the latest Android tag. |
| `/release preview` | Owner | Previews patch/minor/major/custom version without changing GitHub. |
| `/release create` | Owner | Prepares a release and displays Confirm/Cancel buttons. |
| `/release status` | Owner | Shows recent signed Android release runs. |
| `/release latest` | Owner | Shows the latest published Android release. |
| `/release history` | Owner | Shows recent Android releases. |
| `/repo branches`, `/repo commits` | Owner | Reads repository branches and recent commits. |
| `/pr list`, `/pr view`, `/pr checks` | Owner | Reads open PRs, details, and check runs. |
| `/android build-debug` | Owner | Dispatches the existing debug APK workflow. |
| `/android status` | Owner | Shows recent Android workflow runs. |
| `/dev issue` | Owner | Creates a GitHub issue. |
| `/workflow recent` | Owner | Lists recent GitHub Actions runs. |
| `/config` | Owner | Shows whether required integrations are configured, never secret values. |

The wider command catalog (automated code fixes, merging PRs, deployment control, Supabase administration, permission editing, rollback) is not enabled in this initial slice. It should be added only with separate least-privilege permissions and explicit confirmation flows.

## Release behavior

1. Run `/release preview kind:patch` to inspect the proposed version.
2. Run `/release create kind:patch`.
3. Press **Confirm release** in the ephemeral response. The signed confirmation expires after ten minutes.
4. The Worker creates an `android-vX.Y.Z` tag pointing at the current `main` commit.
5. The Worker explicitly dispatches `.github/workflows/mizaki-native-release.yml` with that tag as its ref. The workflow keeps its normal tag-push trigger for manual use.
6. The workflow builds and signs the APK, verifies its signing certificate, produces `mizaki-update.json`, and publishes both assets.
7. Use `/release status` or `/android status` to inspect the actual GitHub Actions result.

The bot does not claim that an APK is published merely because a tag was created. It reports that the workflow was triggered; the signed APK is available only after the workflow succeeds. Versions must be greater than the highest existing three-part Android version.

## 1. Create the Discord application

1. Open the [Discord Developer Portal](https://discord.com/developers/applications).
2. Create an application named **MIZAKI DevBot**.
3. On **General Information**, copy the **Application ID** and **Public Key**.
4. Open **Bot** and create/reset its bot token. Keep the token private.
5. Under **OAuth2 → URL Generator**, select `bot` and `applications.commands`. Grant no server permissions; commands reply through Discord interactions and do not need message-reading permissions.
6. Open the generated invite URL and add it to your development server.

## 2. Create the GitHub token

Create a fine-grained personal access token limited to `Kyotaah/mizaki`. Grant only:

- **Contents: Read and write** — create the release tag.
- **Actions: Read and write** — inspect runs and dispatch the debug build.
- **Pull requests: Read-only** — inspect PRs.
- **Checks: Read-only** — inspect PR status checks.
- **Issues: Read and write** — create development issues.
- **Metadata: Read-only** — required by GitHub.

Do not grant administration, secrets, workflow-file write, or organization permissions. Choose an expiration and rotate the token when it expires.

## 3. Configure Worker secrets

After this pull request is merged and Cloudflare has deployed `main`, configure these secrets on the production `mizaki` Worker. Do not place production secrets in preview environments. From the repository directory in Termux:

```sh
npx wrangler secret put DISCORD_APP_PUBLIC_KEY
npx wrangler secret put DEV_BOT_GITHUB_TOKEN
npx wrangler secret put DEV_BOT_OWNER_IDS
openssl rand -hex 32 | npx wrangler secret put DEV_BOT_ACTION_SECRET
```

When prompted:

- `DISCORD_APP_PUBLIC_KEY`: the Public Key from Discord → General Information.
- `DEV_BOT_GITHUB_TOKEN`: the fine-grained token created above.
- `DEV_BOT_OWNER_IDS`: your numeric Discord user ID. To find it, enable Developer Mode in Discord, open your profile context menu and choose **Copy User ID**. Add more owner IDs as comma-separated numbers only when needed.
- `DEV_BOT_ACTION_SECRET`: the final command generates a random HMAC secret. Save it securely; never paste it into chat or commit it.

These secrets are separate from MIZAKI's Supabase and Android signing secrets. The Worker does not need the Discord bot token.

## 4. Register slash commands

Use a private Termux shell. Set the bot token and application ID as local environment variables without putting them in a committed file:

```sh
read -r -s -p "Discord bot token: " DISCORD_BOT_TOKEN
echo
export DISCORD_BOT_TOKEN
read -r -p "Discord application ID: " DISCORD_APPLICATION_ID
export DISCORD_APPLICATION_ID
# Optional: register immediately in one test server rather than globally.
export DISCORD_GUILD_ID='your-test-server-id'
node scripts/register-devbot-commands.mjs
unset DISCORD_BOT_TOKEN DISCORD_APPLICATION_ID DISCORD_GUILD_ID
```

The script replaces the application's registered command set with the commands in the script. A guild registration appears quickly in that server. For global registration, leave `DISCORD_GUILD_ID` unset; Discord may take time to propagate global commands.

## 5. Set the Discord interaction endpoint

After the Worker branch is deployed, enter this URL in Discord Developer Portal → General Information → **Interactions Endpoint URL**:

```
https://mizaki.mizaki.workers.dev/api/devbot/interactions
```

Discord validates the endpoint with a signed PING. The Worker uses the application's Ed25519 public key to authenticate every interaction and rejects old timestamps, malformed signatures, and oversized payloads.

## 6. Verify

- Use `/help` and `/config`.
- Confirm a non-owner cannot run `/release create`.
- Run `/release preview kind:patch`.
- Run `/release create kind:patch`, then Cancel. Verify no tag was created.
- Run it again and Confirm only when ready to start the production APK workflow.
- Verify the tag and workflow in [GitHub Actions](https://github.com/Kyotaah/mizaki/actions) and [Releases](https://github.com/Kyotaah/mizaki/releases).

## Security and operational notes

- The interaction route authenticates Discord's Ed25519 signature before reading commands.
- Repository-changing commands are restricted by numeric Discord user ID, not display name or role name.
- Release buttons use an HMAC signature and a ten-minute expiry; a button cannot change its target version.
- Release versions are checked against existing Android tags before a new tag is created.
- Public status commands expose only public repository information.
- No Discord token, GitHub token, Worker secret, Supabase key, or signing credential is returned by a command.
- The bot does not read messages, inspect server chat, or monitor member activity.
- The Worker uses GitHub's REST API directly; it does not depend on an unbounded Discord Gateway connection.
