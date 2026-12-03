#!/usr/bin/env node
/**
 * Zero-dependency stdio-to-Streamable-HTTP bridge for the Hearth MCP endpoint.
 *
 * Reads newline-delimited JSON-RPC 2.0 messages from stdin, POSTs them to
 * HEARTH_MCP_URL (or --url <url>) with optional HEARTH_MCP_TOKEN bearer auth,
 * and writes JSON-RPC responses to stdout.
 */

import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

function extractSseDataLines(body) {
  const messages = [];
  let dataLines = [];
  for (const rawLine of body.split(/\r?\n/)) {
    if (rawLine === '') {
      if (dataLines.length > 0) {
        messages.push(dataLines.join('\n'));
        dataLines = [];
      }
      continue;
    }
    if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice(5).trimStart());
    }
  }
  if (dataLines.length > 0) {
    messages.push(dataLines.join('\n'));
  }
  return messages;
}

function makeJsonRpcError(id, code, message, data) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

/**
 * Forwards a single JSON-RPC message (object or array) to the remote Hearth MCP
 * Streamable HTTP endpoint. Returns an array of JSON-RPC response strings to
 * emit on stdout (empty for notifications / 202 Accepted).
 */
export async function forwardJsonRpcMessage(rawLine, options = {}) {
  const trimmed = rawLine.trim();
  if (!trimmed) return [];

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return [
      JSON.stringify(
        makeJsonRpcError(
          null,
          -32700,
          `Parse error: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ),
    ];
  }

  const hasId =
    parsed !== null &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    Object.prototype.hasOwnProperty.call(parsed, 'id') &&
    parsed.id !== undefined;
  const reqId = hasId ? parsed.id : undefined;

  const url = (options.url ?? process.env.HEARTH_MCP_URL ?? '').trim();
  const token = (options.token ?? process.env.HEARTH_MCP_TOKEN ?? '').trim();
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  if (!url) {
    if (!hasId) return [];
    return [
      JSON.stringify(
        makeJsonRpcError(
          reqId,
          -32000,
          'HEARTH_MCP_URL environment variable is not set. Set HEARTH_MCP_URL to your Hearth /api/mcp URL (e.g. https://hearth.example.com/api/mcp).',
        ),
      ),
    ];
  }

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: trimmed,
    });
  } catch (err) {
    if (!hasId) return [];
    return [
      JSON.stringify(
        makeJsonRpcError(
          reqId,
          -32000,
          `Failed to reach Hearth MCP at ${url}: ${err instanceof Error ? err.message : String(err)}`,
        ),
      ),
    ];
  }

  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text();

  if (response.status === 202 || response.status === 204 || !text.trim()) {
    return [];
  }

  if (!response.ok) {
    if (!hasId) return [];
    return [
      JSON.stringify(
        makeJsonRpcError(
          reqId,
          -32000,
          `Hearth MCP returned HTTP ${response.status}`,
          text.slice(0, 500),
        ),
      ),
    ];
  }

  if (contentType.includes('text/event-stream')) {
    return extractSseDataLines(text)
      .map((chunk) => chunk.trim())
      .filter(Boolean);
  }

  return [text.trim()];
}

function parseCliUrl(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--url' && argv[i + 1]) {
      return argv[i + 1];
    }
    if (argv[i].startsWith('--url=')) {
      return argv[i].slice('--url='.length);
    }
  }
  return undefined;
}

async function runCli() {
  const cliUrl = parseCliUrl(process.argv.slice(2));
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  // Preserve response ordering sequentially per incoming line.
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    queue = queue
      .then(async () => {
        const responses = await forwardJsonRpcMessage(line, { url: cliUrl });
        for (const payload of responses) {
          process.stdout.write(`${payload}\n`);
        }
      })
      .catch((err) => {
        process.stderr.write(
          `[hearth-mcp] unexpected error: ${err instanceof Error ? err.message : String(err)}\n`,
        );
      });
  });

  rl.on('close', () => {
    void queue.finally(() => process.exit(0));
  });
}

const isDirectEntry =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectEntry) {
  void runCli();
}
