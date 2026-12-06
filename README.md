# Hearth Plugin

A lightweight plugin that bundles the **Hearth Meal Planning** Agent Skill and a connection to your **Hearth MCP** server, for **Claude Code** and **OpenAI Codex**.

Keeping the meal-planning workflow in an on-demand skill (rather than pushing always-on instructions from the MCP server) keeps your base context lean while still giving agents accurate recipe ingredient accounting, oldest-first fridge prioritization, bulk/perishable overlap pairing, and meal-kit scheduling whenever you plan meals.

## What's Included

- **Skill (`hearth-meal-planning`)** — teaches agents to:
  - Check **In the Fridge** first (prioritizing `CHECK FRESHNESS` and `EAT SOON` items, fridge sauces/components, and tracked pantry items)
  - Schedule unscheduled meal kits respecting delivery dates, cook times, and freshness
  - Account for **actual recipe ingredients** via `list_recipes` and `audit_meal_plan_ingredients`
  - Pair dinners and weekly preps to reuse larger-quantity / partial-use perishables (fresh herbs, bunched produce, dairy cartons, bakery packs, opened cans/cartons)
  - Draft without overwriting confirmed plans, plan multi-day leftovers, and support per-person tags (`forWhom`)
- **Hearth MCP connection** — points your agent at your own Hearth `/api/mcp` endpoint. You sign in through your browser; no URL, token, or secret is stored in this repository.

## How Authentication Works

Hearth's `/api/mcp` endpoint uses **OAuth 2.1**. There is no shared token to copy or paste.

1. The agent calls `/api/mcp` and gets `401` with a `WWW-Authenticate` header that points to Hearth's OAuth metadata.
2. The agent registers itself with Hearth automatically (Dynamic Client Registration) and opens your browser.
3. You sign in to Hearth (if you aren't already) and click **Allow** on the consent page.
4. The agent receives an access token scoped to your Hearth MCP endpoint and refreshes it automatically. Each agent stores its own tokens in its own credential store.

Requirements:

- A Hearth deployment that has OAuth 2.1 MCP authentication enabled. Instances that still use a pre-shared `HEARTH_MCP_TOKEN` won't work with this plugin version.
- A browser on the machine running the agent, or a way to open the sign-in URL the agent prints.

To revoke access, sign out in the agent (`/mcp` in Claude Code, `codex mcp logout hearth` in Codex).

---

## Install in Claude Code

```bash
/plugin marketplace add epogue/hearth-plugin
/plugin install hearth@hearth-plugins
```

When prompted for plugin configuration, enter your **Hearth MCP URL**, for example `https://hearth.example.com/api/mcp`.

Then run `/mcp`, select **hearth**, and choose **Authenticate**. Claude Code opens your browser to sign in and approve access.

### Upgrading from 0.1.x

Version 0.1.x asked for a bearer token. Version 0.2.0 no longer uses it and sends no `Authorization` header from plugin settings. After updating, run `/mcp` and authenticate as above.

---

## Install in OpenAI Codex

Codex plugins can't read a per-user URL into a remote MCP server entry, so the Codex plugin ships the **skill only**. You connect the Hearth MCP server once with Codex's built-in HTTP + OAuth support.

1. Add the marketplace and install the plugin (skill):

   ```bash
   codex plugin marketplace add epogue/hearth-plugin
   codex plugin add hearth@hearth-plugins
   ```

2. Add your Hearth MCP server. Codex detects that the server needs OAuth and opens your browser to sign in:

   ```bash
   codex mcp add hearth --url https://hearth.example.com/api/mcp
   ```

   If the browser doesn't open, or you closed it, run `codex mcp login hearth`. On a machine without a browser, run `codex mcp login hearth --no-browser`, open the printed URL elsewhere, and paste the final callback URL back into the prompt.

3. Check the connection. `codex mcp list` should show `hearth` with **Auth** set to `OAuth`.

The equivalent `~/.codex/config.toml` entry is:

```toml
[mcp_servers.hearth]
url = "https://hearth.example.com/api/mcp"
```

### Upgrading from 0.1.x

Version 0.1.x ran a local Node.js bridge and read `HEARTH_MCP_URL` and `HEARTH_MCP_TOKEN` from your shell. After updating:

1. Remove `HEARTH_MCP_TOKEN` (and `HEARTH_MCP_URL`, unless something else uses it) from your shell profile.
2. If you added `bearer_token_env_var = "HEARTH_MCP_TOKEN"` to `~/.codex/config.toml`, delete that line.
3. Follow steps 2–3 above.

---

## Install in ChatGPT

For ChatGPT (including personal assistants that support installed plugins), build an
instance-specific portable plugin package. This keeps your instance address out of
the public repository and reuses the same meal-planning skill.

1. Clone this repository and run (requires Python 3):

   ```bash
   python3 scripts/build-chatgpt-plugin.py --url https://hearth.example.com/api/mcp
   ```

2. Upload `dist/hearth-chatgpt.zip` using ChatGPT's Plugin Creator (or the
   supported private plugin upload flow for your account).
3. Install the resulting plugin, connect Hearth, sign in and approve the OAuth
   consent if prompted. Test with a read-only meal plan lookup before making
   changes.

The archive includes the portable Agent Plugins manifest, the shared skill, and
a streamable HTTP MCP configuration using OAuth dynamic client registration.
It contains no authentication secrets. Keep the generated archive private if
your instance address is private. Availability of custom connections and tools
depends on your ChatGPT plan and workspace.

---

## Install Skill Only (Antigravity, Cursor, or other Agent Skills clients)

Copy or symlink `plugins/hearth/skills/hearth-meal-planning` into your client's skills directory (for example `~/.claude/skills/`, `~/.codex/skills/`, or your project's skills folder). Connect the client to your Hearth `/api/mcp` URL with its own remote MCP settings; any client that supports MCP OAuth 2.1 with Dynamic Client Registration can sign in.

---

## Development & Tests

Requires Node.js 20 or newer and Python 3 for the ChatGPT packaging tests. The tests check that the manifests are valid and aligned, and that the repository contains no hardcoded tokens or bearer headers.

```bash
node --test
```
