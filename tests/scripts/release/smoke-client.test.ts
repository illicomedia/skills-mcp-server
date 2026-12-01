import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test, { describe } from 'node:test';
import {
  expectServerRefusal,
  SMOKE_PROTOCOL_VERSION,
  smokeTestServer,
} from '../../../scripts/release/smoke-client.mjs';

describe('scripts › release › smoke-client', () => {
  const SMOKE_DIRS: string[] = [];

  test.after(() => {
    for (const dir of SMOKE_DIRS) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function fakeServer(body: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-smoke-'));
    SMOKE_DIRS.push(dir);
    const file = path.join(dir, 'server.mjs');
    fs.writeFileSync(file, `#!/usr/bin/env node\n${body}\n`, { mode: 0o755 });
    return file;
  }

  /** A scripted MCP server: answers by method, never answers notifications. */
  const RESPONDER = (answers: Record<string, string>) => `
import readline from 'node:readline';
const answers = { ${Object.entries(answers)
    .map(([method, result]) => `'${method}': ${result}`)
    .join(', ')} };
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method } = JSON.parse(line);
  if (id === undefined) return;
  console.log('not json');
  console.log(JSON.stringify({ jsonrpc: '2.0', id: 99, result: {} }));
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result: answers[method] }));
});`;

  const INIT = (version: string) =>
    `{ protocolVersion: '${SMOKE_PROTOCOL_VERSION}', serverInfo: { name: 'fake', version: '${version}' } }`;
  const TOOLS = '{ tools: [{ name: "get_version" }] }';
  const GET_VERSION = (version: string) =>
    `{ content: [{ type: 'text', text: JSON.stringify({ version: '${version}' }, null, 2) }] }`;
  const HEALTHY = {
    initialize: INIT('1.5.0'),
    'tools/list': TOOLS,
    'tools/call': GET_VERSION('1.5.0'),
  };

  test('smokeTestServer: accepts a server that completes a full MCP session', async () => {
    const bin = fakeServer(RESPONDER(HEALTHY));
    assert.deepStrictEqual(await smokeTestServer(bin, '1.5.0'), { tools: 1 });
    assert.deepStrictEqual(await smokeTestServer(process.execPath, '1.5.0', 10_000, [bin]), {
      tools: 1,
    });
  });

  test('smokeTestServer: rejects an initialize answer without a protocol version', async () => {
    const bin = fakeServer(RESPONDER({ ...HEALTHY, initialize: '{}' }));
    await assert.rejects(smokeTestServer(bin, '1.5.0'), /without a protocolVersion/u);
  });

  test('smokeTestServer: rejects a version mismatch', async () => {
    const bin = fakeServer(RESPONDER({ ...HEALTHY, initialize: INIT('1.4.1') }));
    await assert.rejects(
      smokeTestServer(bin, '1.5.0'),
      /reports version 1\.4\.1, expected 1\.5\.0/u,
    );
  });

  test('smokeTestServer: rejects a server without tools', async () => {
    const bin = fakeServer(RESPONDER({ ...HEALTHY, 'tools/list': '{}' }));
    await assert.rejects(smokeTestServer(bin, '1.5.0'), /exposes no tools/u);
  });

  test('smokeTestServer: rejects a failing or wrong get_version call', async () => {
    const failing = fakeServer(RESPONDER({ ...HEALTHY, 'tools/call': '{ isError: true }' }));
    await assert.rejects(smokeTestServer(failing, '1.5.0'), /get_version failed/u);
    const stale = fakeServer(RESPONDER({ ...HEALTHY, 'tools/call': GET_VERSION('1.4.1') }));
    await assert.rejects(smokeTestServer(stale, '1.5.0'), /get_version failed/u);
  });

  test('smokeTestServer: a build that claims MCP 2026-07-28 must serve it (server/discover)', async () => {
    const claims = (version: string) =>
      `{ content: [{ type: 'text', text: JSON.stringify({ version: '${version}', supportedProtocolVersions: ['2026-07-28', '2024-11-05'] }, null, 2) }] }`;
    const discover = (version: string, versions = "['2026-07-28']") =>
      `{ resultType: 'complete', supportedVersions: ${versions}, _meta: { 'io.modelcontextprotocol/serverInfo': { version: '${version}' } } }`;
    const modern = { ...HEALTHY, 'tools/call': claims('1.5.0') };
    const serves = fakeServer(RESPONDER({ ...modern, 'server/discover': discover('1.5.0') }));
    assert.deepStrictEqual(await smokeTestServer(serves, '1.5.0'), { tools: 1 });
    const refuses = fakeServer(RESPONDER({ ...modern, 'server/discover': 'undefined' }));
    await assert.rejects(smokeTestServer(refuses, '1.5.0'), /does not offer MCP 2026-07-28/u);
    const other = fakeServer(
      RESPONDER({ ...modern, 'server/discover': discover('1.5.0', "['2099-01-01']") }),
    );
    await assert.rejects(smokeTestServer(other, '1.5.0'), /does not offer MCP 2026-07-28/u);
    const stale = fakeServer(RESPONDER({ ...modern, 'server/discover': discover('1.4.1') }));
    await assert.rejects(
      smokeTestServer(stale, '1.5.0'),
      /server\/discover reports version 1\.4\.1, expected 1\.5\.0/u,
    );
  });

  test('smokeTestServer: a legacy-only build (3.x) is checked by its handshake alone', async () => {
    // HEALTHY answers no server/discover: a probe would hang until the timeout.
    const bin = fakeServer(RESPONDER(HEALTHY));
    assert.deepStrictEqual(await smokeTestServer(bin, '1.5.0', 2000), { tools: 1 });
  });

  test('smokeTestServer: rejects a server that crashes on start', async () => {
    const bin = fakeServer("throw new Error('missing dist file');");
    await assert.rejects(smokeTestServer(bin, '1.5.0'), /exited/u);
  });

  test('smokeTestServer: rejects a server that never answers', async () => {
    const bin = fakeServer('setInterval(() => {}, 1000);');
    await assert.rejects(smokeTestServer(bin, '1.5.0', 200), /no answer/u);
  });

  test('smokeTestServer: rejects a command that cannot start', async () => {
    await assert.rejects(smokeTestServer('/nonexistent/fqa-server', '1.5.0'), /ENOENT/u);
  });

  test('expectServerRefusal: accepts only a [FATAL] "not supported" exit with code 1', async () => {
    const refuses = fakeServer(
      "process.stderr.write('[FATAL] Node.js v20.20.2 is not supported: upgrade\\n'); process.exit(1);",
    );
    assert.match(
      await expectServerRefusal(refuses),
      /^\[FATAL\] Node\.js v20\.20\.2 is not supported/u,
    );
    assert.match(await expectServerRefusal(process.execPath, 10_000, [refuses]), /not supported/u);

    const starts = fakeServer(RESPONDER(HEALTHY));
    await assert.rejects(expectServerRefusal(starts), /Expected a refusal, got exit 0/u);
    const otherFatal = fakeServer(
      "process.stderr.write('[FATAL] License Pre-Flight Security Lock failed\\n'); process.exit(1);",
    );
    await assert.rejects(expectServerRefusal(otherFatal), /got exit 1: \[FATAL\] License/u);
    const talks = fakeServer(
      "console.log('{}'); process.stderr.write('[FATAL] x is not supported\\n'); process.exit(1);",
    );
    await assert.rejects(expectServerRefusal(talks), /Expected a refusal/u);
    const silent = fakeServer('process.exit(2);');
    await assert.rejects(expectServerRefusal(silent), /got exit 2/u);
    const hangs = fakeServer('setInterval(() => {}, 1000);');
    await assert.rejects(expectServerRefusal(hangs, 200), /did not exit within 200 ms/u);
    await assert.rejects(expectServerRefusal('/nonexistent/fqa-server'), /ENOENT/u);
  });

  test('smoke test: ignores log lines, refuses a missing tool list, reports a binary that cannot start', async () => {
    const noise = fakeServer(`
import readline from 'node:readline';
console.log('starting up');
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const { id } = JSON.parse(line);
  console.log(JSON.stringify({ id, result: id === 1 ? { protocolVersion: '2024-11-05', serverInfo: { version: '9.9.9' } } : {} }));
});`);
    await assert.rejects(smokeTestServer(noise, '9.9.9'), /no tools/u);
    await assert.rejects(
      smokeTestServer(path.join(path.dirname(noise), 'absent-binary'), '9.9.9'),
      /ENOENT/u,
    );

    const hangsUp = fakeServer(`
import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).once('line', () => {
  console.log(JSON.stringify({ id: 1, result: { protocolVersion: '2024-11-05', serverInfo: { version: '9.9.9' } } }));
  process.stdin.destroy();
  setTimeout(() => process.exit(0), 600);
});`);
    await assert.rejects(smokeTestServer(hangsUp, '9.9.9', 2000), /EPIPE|exited early|no answer/u);

    const closed = path.join(path.dirname(noise), 'server.sh');
    fs.writeFileSync(closed, '#!/bin/sh\nexec 0<&-\nsleep 0.3\n', { mode: 0o755 });
    await assert.rejects(smokeTestServer(closed, '9.9.9', 2000), /EPIPE|exited early|no answer/u);
  });
});
