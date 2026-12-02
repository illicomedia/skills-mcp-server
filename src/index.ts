#!/usr/bin/env node

/**
 * Fredo QA Skills — Model Context Protocol (MCP) Server CLI
 *
 * Runs an MCP server on stdio for Cursor, Claude Desktop, Antigravity, and Copilot.
 * Paid tiers need a signed license file, discovered from
 * ~/.config/fredo-qa/license.json, or .qa-license.json in the working directory.
 */

import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { licenseLockProblem } from './license/lock.js';
import { RELEASE_DATE } from './license/trust.js';
import { unsupportedRuntimeReason } from './security/runtime-guard.js';
import { startupLines } from './server/freshness.js';
import { FredoQaMcpServer } from './server/server.js';
import { SERVER_VERSION } from './version.js';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Refuse to start, before reading any codebase, on a Node.js line without security fixes
// or without the MIT LICENSE next to the server.
const startupProblem =
  unsupportedRuntimeReason(process.version) ?? licenseLockProblem(process.cwd(), packageDir);
if (startupProblem) {
  process.stderr.write(`[FATAL] ${startupProblem}\n`);
  process.exit(1);
}

const server = new FredoQaMcpServer();

// Diagnostics go to stderr, so stdout stays clean JSON-RPC: who starts, and the update advice of
// an old build (roadmap R3).
for (const line of startupLines(process.pid, SERVER_VERSION, RELEASE_DATE, Date.now())) {
  process.stderr.write(`${line}\n`);
}

server.startStdio();
