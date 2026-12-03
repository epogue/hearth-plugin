# Hearth Plugin

A lightweight plugin bundling the **Hearth Meal Planning** Agent Skill and **Hearth MCP** server connection for **Claude Code** and **OpenAI Codex**.

Keeping the meal-planning workflow in an on-demand skill (rather than pushing always-on instructions from the MCP server) keeps your base context lean while still giving agents accurate recipe ingredient accounting, oldest-first fridge prioritization, bulk/perishable overlap pairing, and meal-kit scheduling whenever you plan meals.

## What's Included

- **Skill (`hearth-meal-planning`)** — teaches agents to:
  - Check **In the Fridge** first (prioritizing `CHECK FRESHNESS` and `EAT SOON` items, fridge sauces/components, and tracked pantry items)
  - Schedule unscheduled meal kits respecting delivery dates, cook times, and freshness
  - Account for **actual recipe ingredients** via `list_recipes` and `audit_meal_plan_ingredients`
  - Pair dinners and weekly preps to reuse larger-quantity / partial-use perishables (fresh herbs, bunched produce, dairy cartons, bakery packs, opened cans/cartons)
  - Draft without overwriting confirmed plans, plan multi-day leftovers, and support per-person tags (`forWhom`)
- **Hearth MCP Connection** — connects to your Hearth `/api/mcp` endpoint with bearer auth, without hardcoding any private URL or token in this public repository.

---

## Install in Claude Code

```bash
/plugin marketplace add epogue/hearth-plugin
/plugin install hearth@hearth-plugins
```

When prompted for plugin configuration (`userConfig`), enter:
- **Hearth MCP URL**: your Hearth MCP endpoint, e.g. `https://hearth.example.com/api/mcp`
- **Hearth MCP Bearer Token**: your `HEARTH_MCP_TOKEN` value (stored securely as a sensitive value)

---

## Install in OpenAI Codex

### Option A: Install via Marketplace Plugin

Set the two environment variables in your shell profile (`~/.zshrc` / `~/.bashrc`):

```bash
export HEARTH_MCP_URL="https://hearth.example.com/api/mcp"
export HEARTH_MCP_TOKEN="your-hearth-mcp-token"
```

Then add the marketplace and install the plugin:

```bash
codex plugin marketplace add epogue/hearth-plugin
codex plugin add hearth
```

The Codex plugin uses a zero-dependency Node.js bridge ([`plugins/hearth/bin/hearth-mcp.mjs`](plugins/hearth/bin/hearth-mcp.mjs)) so `HEARTH_MCP_URL` and `HEARTH_MCP_TOKEN` stay out of source control.

### Option B: Native HTTP MCP in `~/.codex/config.toml` + Skill Only

If you prefer Codex's native HTTP MCP transport directly in `~/.codex/config.toml`:

```toml
[mcp_servers.hearth]
url = "https://hearth.example.com/api/mcp"
bearer_token_env_var = "HEARTH_MCP_TOKEN"
```

And symlink or copy `plugins/hearth/skills/hearth-meal-planning` into `~/.codex/skills/hearth-meal-planning`.

---

## Install Skill Only (Antigravity, Cursor, or other Agent Skills clients)

Copy or symlink `plugins/hearth/skills/hearth-meal-planning` into your client's skills directory (for example `~/.claude/skills/`, `~/.codex/skills/`, or your project's skills folder).

---

## Development & Tests

```bash
node --test test/hearth-mcp.test.mjs
```
