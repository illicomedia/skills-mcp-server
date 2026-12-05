import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ToolExecutor } from '../../dist/server/executor.js';
import { LATEST_LEGACY_PROTOCOL_VERSION } from '../../dist/server/protocol.js';
import { MCP_TOOLS } from '../../dist/server/tools/registry.js';
import {
  meta,
  resultOf,
  SERVER_INFO,
  send,
  server,
  VERSION_KEY,
} from '../helpers/modern-fixture.ts';

describe('server › protocol-legacy', () => {
  test('legacy: initialize answers exactly as before', async () => {
    const res = await send('initialize', { protocolVersion: LATEST_LEGACY_PROTOCOL_VERSION });
    assert.deepEqual(res.result, {
      protocolVersion: LATEST_LEGACY_PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
  });

  test('legacy: ping, initialized, tools/list and tools/call carry no modern field', async () => {
    assert.deepEqual((await send('ping')).result, {});
    assert.deepEqual(await send('notifications/initialized'), { jsonrpc: '2.0', id: 1 });
    assert.deepEqual((await send('tools/list')).result, { tools: MCP_TOOLS });
    const call = resultOf(await send('tools/call', { name: 'get_version', arguments: {} }));
    assert.deepEqual(Object.keys(call), ['content']);
  });

  test('legacy: a _meta without the modern fields keeps the legacy path', async () => {
    for (const Meta of [{ progressToken: 1 }, { traceparent: 'x' }, {}, null, []]) {
      assert.deepEqual((await send('tools/list', { _meta: Meta })).result, { tools: MCP_TOOLS });
    }
  });

  test('legacy: modern fields inherited or hidden under __proto__ never count as sent', async () => {
    const inherited = [
      { _meta: Object.create(meta()) },
      Object.create({ _meta: meta() }),
      JSON.parse(`{"_meta":{"__proto__":${JSON.stringify(meta())}}}`),
      JSON.parse(`{"__proto__":{"_meta":${JSON.stringify(meta())}}}`),
    ];
    for (const params of inherited) {
      assert.deepEqual((await send('tools/list', params)).result, { tools: MCP_TOOLS });
      assert.equal((await send('server/discover', params)).error?.code, -32_602);
    }
    assert.equal(({} as Record<string, unknown>)[VERSION_KEY], undefined, 'no pollution');
  });

  test('both eras are served in one process, in any order, without state', async () => {
    const one = server();
    const line = async (method: string, params?: unknown) =>
      JSON.parse(
        (await one.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }))) ?? '',
      );
    const withMeta = { _meta: meta() };
    assert.equal((await line('server/discover', withMeta)).result.resultType, 'complete');
    assert.equal(
      (await line('initialize', {})).result.protocolVersion,
      LATEST_LEGACY_PROTOCOL_VERSION,
    );
    assert.deepEqual((await line('tools/list')).result, { tools: MCP_TOOLS });
    assert.equal((await line('tools/list', withMeta)).result.resultType, 'complete');
    assert.equal((await line('ping')).result.resultType, undefined);
    assert.equal((await line('ping', withMeta)).error.code, -32_601);
  });

  test('stdio: a modern notification gets no answer, a modern answer is one line', async () => {
    const one = server();
    const note = { jsonrpc: '2.0', method: 'notifications/cancelled', params: { _meta: meta() } };
    assert.equal(await one.handleLine(JSON.stringify(note)), null);
    const probe = { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: meta() } };
    const answer = (await one.handleLine(JSON.stringify(probe))) ?? '';
    assert.equal(answer.includes('\n'), false);
    assert.equal(JSON.parse(answer).result.resultType, 'complete');
  });

  test('a modern call never reads nor keeps a session license; a legacy call does both (C3)', async () => {
    const one = server();
    const seen: (string | undefined)[] = [];
    const original = ToolExecutor.execute;
    ToolExecutor.execute = (_name, _args, session) => {
      seen.push(session.licenseKey);
      session.keepLicense?.('kept');
      return Promise.resolve('{}');
    };
    try {
      const call = (params: Record<string, unknown>) =>
        one.handleRequest({ jsonrpc: '2.0', id: 1, method: 'tools/call', params });
      const getVersion = { name: 'get_version', arguments: {} };
      await call({ ...getVersion, _meta: meta() });
      await call({ ...getVersion, _meta: meta() });
      await call(getVersion);
      await call(getVersion);
      await call({ ...getVersion, _meta: meta() });
      assert.deepEqual(seen, [undefined, undefined, undefined, 'kept', undefined]);
    } finally {
      ToolExecutor.execute = original;
    }
  });
});
