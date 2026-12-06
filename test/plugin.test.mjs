import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8'));
}

function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((rel) => rel && fs.existsSync(path.join(REPO_ROOT, rel)));
}

const JSON_PATHS = [
  '.claude-plugin/marketplace.json',
  '.agents/plugins/marketplace.json',
  'plugins/hearth/.claude-plugin/plugin.json',
  'plugins/hearth/.codex-plugin/plugin.json',
];

describe('plugin manifests', () => {
  for (const relPath of JSON_PATHS) {
    it(`parses ${relPath} as valid JSON`, () => {
      const parsed = readJson(relPath);
      assert.ok(parsed && typeof parsed === 'object');
    });
  }

  it('connects Claude Code to the user-configured URL over HTTP with no static auth header', () => {
    const plugin = readJson('plugins/hearth/.claude-plugin/plugin.json');

    // Only the URL is configured; OAuth 2.1 sign-in replaces the old bearer token.
    assert.deepEqual(Object.keys(plugin.userConfig), ['hearth_mcp_url']);
    assert.equal(plugin.userConfig.hearth_mcp_url.sensitive, false);

    // Claude Code runs its native MCP OAuth flow only when no Authorization header is set.
    assert.deepEqual(plugin.mcpServers, {
      hearth: { type: 'http', url: '${user_config.hearth_mcp_url}' },
    });
  });

  it('ships the Codex plugin as skill-only, with no bundled MCP bridge', () => {
    const plugin = readJson('plugins/hearth/.codex-plugin/plugin.json');
    assert.equal(plugin.skills, './skills/');
    // Codex plugin MCP entries can't take a per-user URL, so users add the server
    // with `codex mcp add hearth --url ...`, which handles OAuth natively.
    assert.equal(plugin.mcpServers, undefined);
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'plugins/hearth/bin')), false);
    assert.equal(fs.existsSync(path.join(REPO_ROOT, 'plugins/hearth/.codex-plugin/mcp.json')), false);
  });

  it('keeps plugin names and versions aligned across manifests and marketplaces', () => {
    const claudePlugin = readJson('plugins/hearth/.claude-plugin/plugin.json');
    const codexPlugin = readJson('plugins/hearth/.codex-plugin/plugin.json');
    const claudeMarket = readJson('.claude-plugin/marketplace.json');
    const codexMarket = readJson('.agents/plugins/marketplace.json');

    assert.equal(claudePlugin.name, 'hearth');
    assert.equal(codexPlugin.name, 'hearth');

    const version = claudePlugin.version;
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(codexPlugin.version, version);
    assert.equal(claudeMarket.metadata.version, version);
    assert.equal(claudeMarket.plugins.find((p) => p.name === 'hearth').version, version);
    assert.equal(codexMarket.plugins.find((p) => p.name === 'hearth').version, version);
  });

  it('ships the meal-planning skill', () => {
    const skillText = fs.readFileSync(
      path.join(REPO_ROOT, 'plugins/hearth/skills/hearth-meal-planning/SKILL.md'),
      'utf8',
    );
    assert.match(skillText, /^---\nname: hearth-meal-planning\n/);
    assert.match(skillText, /get_household_state/);
    assert.match(skillText, /audit_meal_plan\b/);
    assert.match(skillText, /manage_meal_plan/);
  });
});

describe('public repository hygiene', () => {
  const files = trackedFiles().filter((rel) => !rel.startsWith('test/'));

  it('contains no pre-shared MCP token configuration', () => {
    for (const rel of files) {
      if (rel === 'README.md') continue; // README explains how to remove the old setup.
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      assert.doesNotMatch(text, /HEARTH_MCP_TOKEN|hearth_mcp_token/, rel);
    }
  });

  it('contains no hardcoded bearer tokens or Authorization headers', () => {
    for (const rel of files) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      assert.doesNotMatch(text, /"Authorization"\s*:/i, rel);
      assert.doesNotMatch(text, /Bearer\s+[A-Za-z0-9._~+/-]{16,}/, rel);
    }
  });

  it('uses only example hostnames for Hearth URLs', () => {
    for (const rel of files) {
      const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      for (const match of text.matchAll(/https?:\/\/([a-z0-9.-]*hearth[a-z0-9.-]*)/gi)) {
        assert.match(match[1], /(^|\.)example\.(com|org|net)$/, `${rel}: ${match[0]}`);
      }
    }
  });
});

describe('ChatGPT packaging', () => {
  it('generates the portable package from the shared skill with instance OAuth configuration', () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-plugin-'));
    try {
      const archive = path.join(temp, 'hearth.zip');
      execFileSync('python3', ['scripts/build-chatgpt-plugin.py', '--url',
        'https://hearth.example.com/api/mcp', '--output', archive], { cwd: REPO_ROOT });
      execFileSync('python3', ['-c', [
        'import json, pathlib, sys, zipfile',
        'with zipfile.ZipFile(sys.argv[1]) as z:',
        '    assert z.testzip() is None',
        '    assert set(z.namelist()) == {"plugin.json", "mcp.json", "skills/hearth-meal-planning/SKILL.md"}',
        '    assert z.read("skills/hearth-meal-planning/SKILL.md") == pathlib.Path("plugins/hearth/skills/hearth-meal-planning/SKILL.md").read_bytes()',
        '    plugin = json.loads(z.read("plugin.json"))',
        '    assert plugin["version"] == json.loads(pathlib.Path("plugins/hearth/.codex-plugin/plugin.json").read_text())["version"]',
        '    server = json.loads(z.read("mcp.json"))["mcpServers"]["hearth"]',
        '    assert server == {"type": "streamable-http", "url": "https://hearth.example.com/api/mcp", "extensions": {"com.openai": {"auth": {"type": "oauth", "client": {"mode": "dcr"}}}}}',
      ].join('\n'), archive], { cwd: REPO_ROOT });
      for (const url of ['http://hearth.example.com/api/mcp', 'https://user:pass@hearth.example.com/api/mcp', 'https://hearth.example.com/api/mcp?token=bad']) {
        assert.throws(() => execFileSync('python3', ['scripts/build-chatgpt-plugin.py', '--url', url, '--output', path.join(temp, 'invalid.zip')], { cwd: REPO_ROOT, stdio: 'pipe' }));
      }
      assert.equal(fs.existsSync(path.join(temp, 'invalid.zip')), false);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});
