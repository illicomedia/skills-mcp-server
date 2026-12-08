import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { RELEASE_DATE } from '../../dist/license/trust.js';
import type { JsonRpcRequest } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { SERVER_VERSION } from '../../dist/version.js';
import { signedSeat, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText } from '../helpers/mcp-fixture.ts';
import { planCounts } from '../helpers/skill-fixture.ts';

/** Seat dates come from the real clock here: the server reads it. */
const MONTH = 30 * 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString();

describe('server › tool-get-version', () => {
  const info = async (): Promise<Record<string, unknown>> =>
    JSON.parse(
      await callToolText(new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS), 'get_version'),
    );

  test('get_version: gives the absolute URL of the website to go to in case of a problem', async () => {
    const { helpUrl } = await info();
    assert.equal(helpUrl, 'https://www.illicomedia.com/qa-skills/');
    const url = new URL(String(helpUrl));
    assert.equal(url.protocol, 'https:');
    assert.equal(url.host, 'www.illicomedia.com');
    assert.equal(url.search, '');
    assert.equal(url.hash, '');
  });

  test('get_version: the help URL carries nothing about the user, the license or the version', async () => {
    const helpUrl = String((await info()).helpUrl);
    for (const leak of ['?', '#', 'mcp_v', 'license', 'LIC-', '@']) {
      assert.equal(helpUrl.includes(leak), false, leak);
    }
  });

  test('get_version: every key of earlier versions is still there with its type (additive only)', async () => {
    const data = await info();
    for (const [key, type] of [
      ['version', 'string'],
      ['package', 'string'],
      ['protocolVersion', 'string'],
      ['supportedProtocolVersions', 'object'],
      ['nodeVersion', 'string'],
      ['skillsCount', 'number'],
      ['licenseTier', 'string'],
    ] as const) {
      assert.equal(typeof data[key], type, key);
    }
  });

  test('MCP Server: get_version returns package version and protocol metadata', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 100,
      method: 'tools/call',
      params: {
        name: 'get_version',
        arguments: {},
      },
    };
    const res = await server.handleRequest(req);
    assert.strictEqual(res.error, undefined);
    const [{ text }] = (res.result as { content: Array<{ text: string }> }).content;
    const parsed = JSON.parse(text);
    assert.strictEqual(parsed.version, SERVER_VERSION);
    assert.strictEqual(parsed.package, '@illicomedia/skills-mcp-server');
    assert.strictEqual(parsed.protocolVersion, '2026-07-28');
    assert.deepEqual(parsed.supportedProtocolVersions, ['2026-07-28', '2024-11-05']);
    assert.strictEqual(parsed.skillsCount, planCounts().enterprise);
    assert.strictEqual(parsed.licenseTier, 'FREE');
  });

  test('get_version: the release day of this build, and advice from a signed seat hint', async () => {
    assert.equal((await info()).releasedOn, RELEASE_DATE.slice(0, 10));
    const hinted = new FredoQaMcpServer(
      signedSeat({
        issued_at: iso(Date.now()),
        valid_until: iso(Date.now() + MONTH),
        server_latest: '99.0.0',
      }),
      TEST_LICENSE_OPTIONS,
    );
    const answer = JSON.parse(await callToolText(hinted, 'get_version'));
    assert.equal(answer.licenseTier, 'PRO');
    assert.match(answer.updateAdvice, /^Update available: 99\.0\.0/u);
  });
});
