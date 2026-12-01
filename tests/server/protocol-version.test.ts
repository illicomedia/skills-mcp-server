import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ToolExecutor } from '../../dist/server/executor.js';
import {
  LATEST_LEGACY_PROTOCOL_VERSION,
  LATEST_PROTOCOL_VERSION,
  MODERN_PROTOCOL_VERSIONS,
  negotiateProtocolVersion,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '../../dist/server/protocol.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { testSession } from '../helpers/mcp-fixture.ts';
import { FIXTURE_CATALOG } from '../helpers/skill-fixture.ts';
import { sortedText } from '../helpers/sort.ts';

describe('server › protocol-version', () => {
  const server = () => new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);

  function initialize(params?: Record<string, unknown>) {
    return server().handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params })
      .result as {
      protocolVersion: string;
      capabilities: unknown;
      serverInfo: { name: string; version: string };
    };
  }

  test('protocol: the latest supported version is one of the supported versions, newest first', () => {
    assert.ok(SUPPORTED_PROTOCOL_VERSIONS.length > 0);
    assert.equal(LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS[0]);
    assert.deepEqual(sortedText(SUPPORTED_PROTOCOL_VERSIONS).reverse(), [
      ...SUPPORTED_PROTOCOL_VERSIONS,
    ]);
    for (const version of SUPPORTED_PROTOCOL_VERSIONS) {
      assert.match(version, /^\d{4}-\d{2}-\d{2}$/u);
    }
  });

  test('protocol: initialize echoes every legacy version the client asks for', () => {
    const legacy = SUPPORTED_PROTOCOL_VERSIONS.filter((v) => !MODERN_PROTOCOL_VERSIONS.includes(v));
    assert.deepEqual(legacy, ['2024-11-05']);
    for (const version of legacy) {
      assert.equal(negotiateProtocolVersion(version), version);
      assert.equal(initialize({ protocolVersion: version }).protocolVersion, version);
    }
  });

  test('protocol: initialize answers the latest legacy version to anything else, a modern one included', () => {
    const requests: unknown[] = [
      ...MODERN_PROTOCOL_VERSIONS, // a modern revision has no handshake
      '1999-01-01',
      '2099-12-31',
      '2026-07-28 ',
      ' 2024-11-05',
      '2024-11-05\n',
      '2024-11-05\u0000',
      '2024-1-5',
      'latest',
      '',
      '__proto__',
      'constructor',
      'toString',
      'x'.repeat(100_000),
      undefined,
      null,
      0,
      20_241_105,
      true,
      false,
      [],
      ['2024-11-05'],
      {},
      { toString: () => '2024-11-05' },
    ];
    for (const requested of requests) {
      assert.equal(
        negotiateProtocolVersion(requested),
        LATEST_LEGACY_PROTOCOL_VERSION,
        `${typeof requested}: ${String(JSON.stringify(requested)).slice(0, 40)}`,
      );
    }
  });

  test('protocol: initialize survives missing, empty and odd params', () => {
    for (const params of [undefined, {}, { protocolVersion: 5 }, { protocolVersion: null }]) {
      const result = initialize(params as Record<string, unknown> | undefined);
      assert.equal(result.protocolVersion, LATEST_LEGACY_PROTOCOL_VERSION);
      assert.deepEqual(result.capabilities, { tools: {} });
      assert.equal(result.serverInfo.name, '@illicomedia/skills-mcp-server');
    }
  });

  test('protocol: initialize ignores unrelated client fields and never echoes them', () => {
    const result = initialize({
      protocolVersion: LATEST_LEGACY_PROTOCOL_VERSION,
      capabilities: { roots: {} },
      clientInfo: { name: 'evil', version: '9' },
    });
    assert.equal(JSON.stringify(result).includes('evil'), false);
  });

  test('protocol: get_version reports the newest version and both eras, newest first', () => {
    assert.deepEqual([...SUPPORTED_PROTOCOL_VERSIONS], ['2026-07-28', '2024-11-05']);
    const text = ToolExecutor.execute('get_version', {}, testSession());
    const info = JSON.parse(text);
    assert.equal(info.protocolVersion, LATEST_PROTOCOL_VERSION);
    assert.deepEqual(info.supportedProtocolVersions, [...SUPPORTED_PROTOCOL_VERSIONS]);
  });

  test('protocol: the supported list cannot be changed from outside', () => {
    assert.throws(() => (SUPPORTED_PROTOCOL_VERSIONS as unknown as string[]).push('2099-01-01'));
    assert.equal(Object.isFrozen(SUPPORTED_PROTOCOL_VERSIONS), true);
  });
});
