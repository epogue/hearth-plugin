import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { forwardJsonRpcMessage } from '../plugins/hearth/bin/hearth-mcp.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('hearth-mcp stdio-to-HTTP bridge', () => {
  it('forwards JSON-RPC requests with bearer auth and returns response JSON', async () => {
    let seenUrl = '';
    let seenHeaders = {};
    let seenBody = '';

    const fakeFetch = async (url, init) => {
      seenUrl = url;
      seenHeaders = init.headers;
      seenBody = init.body;
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [] } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const req = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const out = await forwardJsonRpcMessage(req, {
      url: 'https://hearth.example.com/api/mcp',
      token: 'secret-token',
      fetchImpl: fakeFetch,
    });

    assert.equal(seenUrl, 'https://hearth.example.com/api/mcp');
    assert.equal(seenHeaders.Authorization, 'Bearer secret-token');
    assert.equal(seenBody, req);
    assert.equal(out.length, 1);
    assert.deepEqual(JSON.parse(out[0]), { jsonrpc: '2.0', id: 1, result: { tools: [] } });
  });

  it('silently drops empty 202 notification responses', async () => {
    const fakeFetch = async () => new Response('', { status: 202 });
    const notif = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const out = await forwardJsonRpcMessage(notif, {
      url: 'https://hearth.example.com/api/mcp',
      fetchImpl: fakeFetch,
    });
    assert.deepEqual(out, []);
  });

  it('returns a clear JSON-RPC error when HEARTH_MCP_URL is missing', async () => {
    const req = JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'initialize' });
    const out = await forwardJsonRpcMessage(req, { url: '' });
    assert.equal(out.length, 1);
    const parsed = JSON.parse(out[0]);
    assert.equal(parsed.id, 7);
    assert.equal(parsed.error.code, -32000);
    assert.match(parsed.error.message, /HEARTH_MCP_URL/);
  });

  it('returns a JSON-RPC error when the remote server responds with HTTP 401', async () => {
    const fakeFetch = async () =>
      new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    const req = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const out = await forwardJsonRpcMessage(req, {
      url: 'https://hearth.example.com/api/mcp',
      fetchImpl: fakeFetch,
    });
    const parsed = JSON.parse(out[0]);
    assert.equal(parsed.id, 2);
    assert.match(parsed.error.message, /401/);
  });

  it('parses text/event-stream responses cleanly', async () => {
    const sse = 'event: message\ndata: {"jsonrpc":"2.0","id":3,"result":{"ok":true}}\n\n';
    const fakeFetch = async () =>
      new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    const req = JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' });
    const out = await forwardJsonRpcMessage(req, {
      url: 'https://hearth.example.com/api/mcp',
      fetchImpl: fakeFetch,
    });
    assert.equal(out.length, 1);
    assert.deepEqual(JSON.parse(out[0]), { jsonrpc: '2.0', id: 3, result: { ok: true } });
  });
});

describe('plugin manifests and skill structure', () => {
  const jsonPaths = [
    '.claude-plugin/marketplace.json',
    '.agents/plugins/marketplace.json',
    'plugins/hearth/.claude-plugin/plugin.json',
    'plugins/hearth/.codex-plugin/plugin.json',
    'plugins/hearth/.codex-plugin/mcp.json',
  ];

  for (const relPath of jsonPaths) {
    it(`parses ${relPath} as valid JSON`, () => {
      const abs = path.join(REPO_ROOT, relPath);
      const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
      assert.ok(parsed && typeof parsed === 'object');
    });
  }

  it('keeps Claude Code and Codex plugin manifests aligned on plugin name and skill path', () => {
    const claudePlugin = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'plugins/hearth/.claude-plugin/plugin.json'), 'utf8'),
    );
    const codexPlugin = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'plugins/hearth/.codex-plugin/plugin.json'), 'utf8'),
    );
    assert.equal(claudePlugin.name, 'hearth');
    assert.equal(codexPlugin.name, 'hearth');
    assert.equal(codexPlugin.skills, './skills/');
    assert.equal(codexPlugin.mcpServers, './.codex-plugin/mcp.json');

    const skillPath = path.join(REPO_ROOT, 'plugins/hearth/skills/hearth-meal-planning/SKILL.md');
    const skillText = fs.readFileSync(skillPath, 'utf8');
    assert.match(skillText, /^---\nname: hearth-meal-planning\n/);
    assert.match(skillText, /audit_meal_plan_ingredients/);
  });
});
