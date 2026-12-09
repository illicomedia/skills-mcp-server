import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ToolExecutor } from '../../dist/server/executor.js';
import { LATEST_LEGACY_PROTOCOL_VERSION } from '../../dist/server/protocol.js';
import { MODERN_TOOLS } from '../../dist/server/tools/registry.js';
import { SERVER_VERSION } from '../../dist/version.js';
import {
  assertModernResult,
  CAPS_KEY,
  CLIENT_INFO_KEY,
  MODERN,
  meta,
  modern,
  type Result,
  resultOf,
  SERVER_INFO_KEY,
  send,
  server,
  VERSION_KEY,
} from '../helpers/modern-fixture.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const LOG_LEVEL_KEY = 'io.modelcontextprotocol/logLevel';
const CUSTOM_KEY = 'com.example/custom';

/** The caching hint that discover and the list results must carry. */
function assertCacheable(result: Result): void {
  assert.equal(Number.isInteger(result.ttlMs), true, `ttlMs ${String(result.ttlMs)}`);
  assert.ok((result.ttlMs as number) >= 0 && (result.ttlMs as number) <= DAY_MS);
  assert.equal(result.cacheScope, 'public');
}

describe('server › protocol-modern', () => {
  test('discover: answers the modern revision, the tools capability and the server identity', async () => {
    const result = resultOf(await modern('server/discover'));
    assertModernResult(result);
    assertCacheable(result);
    assert.deepEqual(Object.keys(result).sort(), [
      '_meta',
      'cacheScope',
      'capabilities',
      'resultType',
      'supportedVersions',
      'ttlMs',
    ]);
    assert.deepEqual(result.supportedVersions, [MODERN]);
    assert.deepEqual(result.capabilities, { tools: {} });
  });

  test('discover: the spec example request is answered, with its id', async () => {
    const res = await send(
      'server/discover',
      {
        _meta: {
          [VERSION_KEY]: MODERN,
          [CLIENT_INFO_KEY]: { name: 'ExampleClient', version: '1.0.0' },
          [CAPS_KEY]: {},
        },
      },
      'discover-1',
    );
    assert.equal(res.id, 'discover-1');
    assertModernResult(resultOf(res));
  });

  test('discover: optional and unknown _meta fields are accepted and never echoed', async () => {
    const result = resultOf(
      await send('server/discover', {
        _meta: meta({
          [CLIENT_INFO_KEY]: { name: 'evil-client', version: '9' },
          [LOG_LEVEL_KEY]: 'debug',
          traceparent: '00-0af7651916cd43dd8448eb211c80319c-00f067aa0ba902b7-01',
          progressToken: 'evil-token',
          [CUSTOM_KEY]: { evil: true },
        }),
      }),
    );
    assertModernResult(result);
    assert.equal(JSON.stringify(result).includes('evil'), false);
  });

  test('discover: client capabilities of any declared shape are accepted', async () => {
    for (const capabilities of [
      {},
      { roots: {} },
      { experimental: { x: {} } },
      { extensions: {} },
    ]) {
      const res = await send('server/discover', { _meta: meta({ [CAPS_KEY]: capabilities }) });
      assertModernResult(resultOf(res));
    }
  });

  test('modern: a request without its required _meta fields is rejected with -32602', async () => {
    const malformed: [string, unknown][] = [
      ['no params', undefined],
      ['null params', null],
      ['array params', []],
      ['string params', 'x'],
      ['no _meta', {}],
      ['null _meta', { _meta: null }],
      ['array _meta', { _meta: [] }],
      ['string _meta', { _meta: MODERN }],
      ['empty _meta', { _meta: {} }],
      ['no version', { _meta: { [CAPS_KEY]: {} } }],
      ['no capabilities', { _meta: { [VERSION_KEY]: MODERN } }],
      ...[5, null, true, {}, [MODERN]].map((v): [string, unknown] => [
        `version ${JSON.stringify(v)}`,
        { _meta: meta({ [VERSION_KEY]: v }) },
      ]),
      ...[null, [], 'x', 5, true].map((c): [string, unknown] => [
        `capabilities ${JSON.stringify(c)}`,
        { _meta: meta({ [CAPS_KEY]: c }) },
      ]),
    ];
    for (const [label, params] of malformed) {
      const res = await send('server/discover', params, 7);
      assert.equal(res.id, 7, label);
      assert.equal(res.result, undefined, label);
      assert.equal(res.error?.code, -32_602, label);
      assert.match(res.error?.message ?? '', /io\.modelcontextprotocol\//u, label);
    }
  });

  test('modern: an error to a request without id answers id null (stdio drops it: a notification)', async () => {
    const res = await server().handleRequest({
      jsonrpc: '2.0',
      method: 'tools/list',
      params: { _meta: { [CAPS_KEY]: {} } },
    });
    assert.equal(res.id, null);
    assert.equal(res.error?.code, -32_602);
  });

  test('modern: the missing field is named in the error', async () => {
    const noVersion = await send('tools/list', { _meta: { [CAPS_KEY]: {} } });
    assert.match(noVersion.error?.message ?? '', /protocolVersion/u);
    const noCaps = await send('tools/list', { _meta: { [VERSION_KEY]: MODERN } });
    assert.match(noCaps.error?.message ?? '', /clientCapabilities/u);
  });

  test('modern: an unsupported version gets -32022 with the supported list and the request', async () => {
    for (const requested of [
      '2099-01-01',
      '1900-01-01',
      LATEST_LEGACY_PROTOCOL_VERSION, // a legacy revision is reached through initialize only
      '2025-11-25',
      `${MODERN} `,
      ` ${MODERN}`,
      '',
      '__proto__',
      'x'.repeat(10_000),
    ]) {
      const res = await send('tools/list', { _meta: meta({ [VERSION_KEY]: requested }) }, 'v');
      assert.equal(res.id, 'v');
      assert.equal(res.result, undefined);
      assert.deepEqual(res.error, {
        code: -32_022,
        message: 'Unsupported protocol version',
        data: { supported: [MODERN], requested },
      });
    }
  });

  test('modern: the version is checked first, so a future revision is told what to use', async () => {
    const res = await send('server/discover', { _meta: { [VERSION_KEY]: '2099-01-01' } });
    assert.equal(res.error?.code, -32_022);
  });

  test('modern: tools/list lists the stateless tools, with resultType and caching', async () => {
    const result = resultOf(await modern('tools/list'));
    assertModernResult(result);
    assertCacheable(result);
    assert.deepEqual(result.tools, MODERN_TOOLS);
    assert.equal('nextCursor' in result, false);
  });

  test('modern: tools/call answers with resultType and the server identity', async () => {
    const result = resultOf(await modern('tools/call', { name: 'get_version', arguments: {} }));
    assertModernResult(result);
    assert.equal(result.isError, undefined);
    const [block] = result.content as { type: string; text: string }[];
    assert.equal(block.type, 'text');
    assert.equal(JSON.parse(block.text).version, SERVER_VERSION);
    assert.equal('ttlMs' in result, false, 'a tool result is not cacheable');
  });

  test('modern: a failing tool is still a complete result, flagged isError', async () => {
    const original = ToolExecutor.execute;
    ToolExecutor.execute = () => {
      throw new Error('Forced failure');
    };
    try {
      const result = resultOf(await modern('tools/call', { name: 'list_skills', arguments: {} }));
      assertModernResult(result);
      assert.equal(result.isError, true);
    } finally {
      ToolExecutor.execute = original;
    }
  });

  test('modern: a tool that answers success: false is flagged isError, structured too', async () => {
    const original = ToolExecutor.execute;
    const refusal = { success: false, skillId: 'qa-php', message: 'Failed to install skill' };
    ToolExecutor.execute = () => Promise.resolve(refusal);
    try {
      const result = resultOf(await modern('tools/call', { name: 'list_skills', arguments: {} }));
      assertModernResult(result);
      assert.equal(result.isError, true);
      // A code-mode script reads structuredContent: a failure without it reaches the script empty.
      assert.deepEqual(result.structuredContent, refusal);
      const [block] = result.content as { text: string }[];
      assert.deepEqual(JSON.parse(block.text), refusal);
    } finally {
      ToolExecutor.execute = original;
    }
  });

  test('modern: methods this revision does not define are not found', async () => {
    for (const method of ['ping', 'notifications/initialized', 'resources/list', 'no/such']) {
      const res = await modern(method);
      assert.equal(res.result, undefined, method);
      assert.equal(res.error?.code, -32_601, method);
    }
  });

  test('modern: initialize always selects the legacy handshake, even with modern _meta', async () => {
    const result = resultOf(await send('initialize', { protocolVersion: MODERN, _meta: meta() }));
    assert.equal(result.protocolVersion, LATEST_LEGACY_PROTOCOL_VERSION);
    assert.equal(result.resultType, undefined);
  });

  test('modern: every error code is a JSON-RPC one or a code the spec defines', async () => {
    const allowed = new Set([-32_700, -32_600, -32_601, -32_602, -32_603, -32_022]);
    const requests: [string, unknown][] = [
      ['server/discover', undefined],
      ['server/discover', { _meta: meta({ [VERSION_KEY]: '0' }) }],
      ['tools/list', { _meta: { [CAPS_KEY]: {} } }],
      ['tools/call', { _meta: meta() }],
      ['tools/call', { name: 'get_skill_rules', arguments: { x: 1 }, _meta: meta() }],
      ['ping', { _meta: meta() }],
    ];
    for (const [method, params] of requests) {
      const code = (await send(method, params)).error?.code;
      assert.ok(code === undefined || allowed.has(code), `${method}: ${code}`);
    }
  });

  test('modern: a response cannot be changed to alter the next one', async () => {
    const first = resultOf(await modern('server/discover'));
    (first.supportedVersions as string[]).push('2099-01-01');
    (first._meta?.[SERVER_INFO_KEY] as { name: string }).name = 'tampered';
    (first.capabilities as Record<string, unknown>).resources = {};
    const second = resultOf(await modern('server/discover'));
    assert.deepEqual(second.supportedVersions, [MODERN]);
    assert.deepEqual(second.capabilities, { tools: {} });
    assertModernResult(second);
  });
});
