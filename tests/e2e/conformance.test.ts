import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SERVER_VERSION } from '../../dist/version.js';
import {
  CLIENT_INFO_KEY,
  MODERN,
  meta,
  SERVER_INFO_KEY,
  VERSION_KEY,
} from '../helpers/modern-fixture.ts';
import { distFile, REPO_ROOT } from '../helpers/paths.ts';
import { StdioMcpClient } from '../helpers/stdio-client.ts';

// Conformance against the built server over real stdio (MCP 2026-07-28 basic, versioning, stdio
// transport; 2024-11-05 lifecycle): one process serves a dual-era client's probe and modern
// requests, and a legacy client's handshake, interleaved. stdout must carry only JSON-RPC.
const LEGACY = '2024-11-05';
const META = meta({ [CLIENT_INFO_KEY]: { name: 'conformance', version: '1.0.0' } });

type Result = Record<string, unknown> & { _meta?: Record<string, { version?: string }> };

describe('e2e › conformance', () => {
  test('one stdio process serves both eras, interleaved, and writes only JSON-RPC', async () => {
    const client = new StdioMcpClient(distFile('index.js'), REPO_ROOT);

    // A dual-era client probes first (stdio backward compatibility): a DiscoverResult means modern.
    const probe = await client.request('server/discover', { _meta: META }, 'discover-1');
    assert.equal(probe.id, 'discover-1');
    const discovered = probe.result as Result;
    assert.equal(discovered.resultType, 'complete');
    assert.deepEqual(discovered.supportedVersions, [MODERN]);
    assert.equal(discovered._meta?.[SERVER_INFO_KEY]?.version, SERVER_VERSION);

    // A legacy client opens its handshake on the same process.
    const init = (await client.request('initialize', { protocolVersion: LEGACY, capabilities: {} }))
      .result as Result;
    assert.equal(init.protocolVersion, LEGACY);
    client.notify('notifications/initialized');

    const legacyList = (await client.request('tools/list')).result as Result;
    assert.deepEqual(Object.keys(legacyList), ['tools']);
    const modernList = (await client.request('tools/list', { _meta: META })).result as Result;
    assert.equal(modernList.resultType, 'complete');
    assert.equal(typeof modernList.ttlMs, 'number');

    // The legacy handshake did not turn modern requests legacy, nor the reverse.
    const call = (await client.request('tools/call', {
      name: 'get_version',
      arguments: {},
      _meta: META,
    })) as { result: Result };
    assert.equal((call.result.structuredContent as { version: string }).version, SERVER_VERSION);
    assert.deepEqual((await client.request('ping')).result, {});

    // A falsy id is still an id; a future version is told what to use.
    const zero = await client.request('server/discover', { _meta: META }, 0);
    assert.equal(zero.id, 0);
    const future = await client.request('tools/list', {
      _meta: { ...META, [VERSION_KEY]: '2099-01-01' },
    });
    assert.equal(future.error?.code, -32_022);
    assert.deepEqual(future.error?.data, { supported: [MODERN], requested: '2099-01-01' });

    // A broken line gets a parse error with a null id, and the process keeps serving.
    client.write('{"jsonrpc":"2.0","id":\n');
    const after = await client.request('server/discover', { _meta: META });
    assert.equal((after.result as Result).resultType, 'complete');

    assert.equal(await client.close(), 0);
    // stderr is for logs (stdio transport); a startup notice is fine, an error or warning is not
    assert.doesNotMatch(client.stderr, /error|fatal|warn/iu);
    const messages = client.lines.map(
      (line) => JSON.parse(line) as { id: unknown; error?: unknown },
    );
    // 9 answers + 1 parse error; the notification got none
    assert.equal(messages.length, 10);
    assert.equal(messages.filter((m) => m.id === null).length, 1);
    for (const message of messages) {
      assert.equal((message as { jsonrpc?: string }).jsonrpc, '2.0');
    }
  });
});
