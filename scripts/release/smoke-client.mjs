// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** A minimal MCP client: the smoke test of a built server, and the refusal check. */

import { spawn } from 'node:child_process';
import readline from 'node:readline';

/** What the server prints when it refuses an unsupported Node.js. */
const UNSUPPORTED_RUNTIME = /\[FATAL\].*not supported/u;

const DEFAULT_SMOKE_TIMEOUT_MS = 10_000;

/** The ids of the session's requests, in the order they are sent. */
const INITIALIZE_ID = 1;

const TOOLS_LIST_ID = 2;

const GET_VERSION_ID = 3;

const DISCOVER_ID = 4;

/** The modern revision probed with server/discover, as a dual-era client does. */
const SMOKE_MODERN_PROTOCOL_VERSION = '2026-07-28';

/** The probe of a dual-era client: a modern request, with the two required `_meta` fields. */
const DISCOVER_REQUEST = Object.freeze({
  id: DISCOVER_ID,
  method: 'server/discover',
  params: {
    _meta: {
      'io.modelcontextprotocol/protocolVersion': SMOKE_MODERN_PROTOCOL_VERSION,
      'io.modelcontextprotocol/clientCapabilities': {},
    },
  },
});

/** The MCP revisions a get_version answer claims (`supportedProtocolVersions`), else none. */
function claimedRevisions(text) {
  const claimed = parseMessage(text)?.supportedProtocolVersions;
  return Array.isArray(claimed) ? claimed : [];
}

/** Why a server/discover answer does not serve the modern revision of `expectedVersion`, or null. */
function discoverProblem(result, expectedVersion) {
  const modern =
    result?.resultType === 'complete' &&
    Array.isArray(result.supportedVersions) &&
    result.supportedVersions.includes(SMOKE_MODERN_PROTOCOL_VERSION);
  if (!modern) {
    return `server/discover does not offer MCP ${SMOKE_MODERN_PROTOCOL_VERSION}`;
  }
  const version = result._meta?.['io.modelcontextprotocol/serverInfo']?.version;
  return version === expectedVersion
    ? null
    : `server/discover reports version ${version}, expected ${expectedVersion}`;
}

/**
 * The answers of a smoke session, by request id: each checks its answer, then sends the next
 * request or finishes. A Map, so an id the server sends back never reaches an inherited key.
 */
function smokeSteps(expectedVersion, send, finish) {
  let tools = 0;
  return new Map([
    [
      INITIALIZE_ID,
      (result) => {
        if (typeof result?.protocolVersion !== 'string') {
          return finish(new Error('Server answered initialize without a protocolVersion'));
        }
        const version = result.serverInfo?.version;
        if (version !== expectedVersion) {
          return finish(
            new Error(`Server reports version ${version}, expected ${expectedVersion}`),
          );
        }
        send({ method: 'notifications/initialized' });
        send({ id: TOOLS_LIST_ID, method: 'tools/list', params: {} });
      },
    ],
    [
      TOOLS_LIST_ID,
      (result) => {
        tools = (result?.tools ?? []).length;
        if (tools === 0) {
          return finish(new Error('Server exposes no tools'));
        }
        send({
          id: GET_VERSION_ID,
          method: 'tools/call',
          params: { name: 'get_version', arguments: {} },
        });
      },
    ],
    [
      GET_VERSION_ID,
      (result) => {
        const text = result?.content?.[0]?.text ?? '';
        if (result?.isError || !text.includes(`"version": "${expectedVersion}"`)) {
          return finish(new Error(`tools/call get_version failed: ${text}`));
        }
        // The build's own claim decides: a legacy-only build (3.x) is verified by its handshake
        // alone; a build that claims the modern revision must serve it, on the same process.
        if (!claimedRevisions(text).includes(SMOKE_MODERN_PROTOCOL_VERSION)) {
          return finish(null, { tools });
        }
        send(DISCOVER_REQUEST);
      },
    ],
    [
      DISCOVER_ID,
      (result) => {
        const problem = discoverProblem(result, expectedVersion);
        finish(problem === null ? null : new Error(problem), { tools });
      },
    ],
  ]);
}

/** A JSON-RPC message from a line of the server's stdout, or null for anything else. */
function parseMessage(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/** MCP protocol revision the smoke test announces as a client. */
export const SMOKE_PROTOCOL_VERSION = '2024-11-05';

/**
 * Starts a built server and runs a real MCP stdio session: initialize, the initialized
 * notification, tools/list, tools/call get_version and, when get_version claims the modern
 * revision, a modern server/discover on the same process (both eras). Resolves with the number of
 * tools; rejects when the server crashes, stays silent, speaks no protocol version, reports
 * another version, exposes no tools, or claims the modern revision without serving it.
 */
export function smokeTestServer(
  command,
  expectedVersion,
  timeoutMs = DEFAULT_SMOKE_TIMEOUT_MS,
  args = [],
) {
  return new Promise((resolve, reject) => {
    const server = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const stderr = [];
    let settled = false;
    const finish = (error, value) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      server.kill();
      if (error) {
        reject(error);
      } else {
        resolve(value);
      }
    };
    const send = (message) => {
      server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    };
    const timer = setTimeout(
      () => finish(new Error(`Server gave no answer within ${timeoutMs} ms`)),
      timeoutMs,
    );
    const steps = smokeSteps(expectedVersion, send, finish);
    server.stderr.on('data', (chunk) => stderr.push(String(chunk)));
    server.stdin.on('error', finish);
    server.on('error', (error) => finish(error));
    server.on('exit', (code) =>
      finish(new Error(`Server exited early with code ${code}: ${stderr.join('').trim()}`)),
    );
    readline.createInterface({ input: server.stdout }).on('line', (line) => {
      const message = parseMessage(line);
      steps.get(message?.id)?.(message.result);
    });
    send({
      id: INITIALIZE_ID,
      method: 'initialize',
      params: {
        protocolVersion: SMOKE_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'release-smoke-test', version: expectedVersion },
      },
    });
  });
}

/**
 * Starts a built server that must refuse to run (an unsupported Node.js): resolves when it exits
 * with code 1 and a [FATAL] "not supported" message, printing nothing on stdout; rejects when it
 * exits otherwise or stays alive. Its stdin is empty: a server that wrongly starts sees the end of
 * its input and exits with code 0, which is rejected.
 */
export function expectServerRefusal(command, timeoutMs = DEFAULT_SMOKE_TIMEOUT_MS, args = []) {
  return new Promise((resolve, reject) => {
    const server = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const output = { stdout: '', stderr: '' };
    const timer = setTimeout(() => {
      server.kill();
      reject(new Error(`Server did not exit within ${timeoutMs} ms`));
    }, timeoutMs);
    server.stdout.on('data', (chunk) => {
      output.stdout += String(chunk);
    });
    server.stderr.on('data', (chunk) => {
      output.stderr += String(chunk);
    });
    server.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    server.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 1 && !output.stdout && UNSUPPORTED_RUNTIME.test(output.stderr)) {
        resolve(output.stderr.trim());
      } else {
        const printed = `${output.stderr}${output.stdout}`.trim();
        reject(new Error(`Expected a refusal, got exit ${code}: ${printed}`.trim()));
      }
    });
  });
}
