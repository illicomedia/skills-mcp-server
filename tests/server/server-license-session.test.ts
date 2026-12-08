import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import type { JsonRpcRequest } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText } from '../helpers/mcp-fixture.ts';
import { planCounts, writeSkillSources } from '../helpers/skill-fixture.ts';

describe('server › server-license-session', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-session-'));
  after(() => fs.rmSync(root, { recursive: true, force: true }));

  const VALID = signedLicense();
  const ENTERPRISE = signedLicense({ tier: 'enterprise', license_id: 'LIC-ENT-1' });
  const EXPIRED = signedLicense({ updates_until: '2026-01-01T00:00:00Z' });
  const INVALID = [
    'garbage',
    '{}',
    '{"schema_version":1}',
    '/nonexistent/license.json',
    VALID.replace('pro', 'enterprise'),
  ];

  async function sessionWith(key?: string): Promise<FredoQaMcpServer> {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    if (key) {
      await callToolText(server, 'set_license_key', { license_key: key });
    }
    return server;
  }

  async function sessionStatus(server: FredoQaMcpServer): Promise<{
    status: string;
    tier: string;
    licenseId: string | null;
  }> {
    return JSON.parse(await callToolText(server, 'verify_license'));
  }

  function project(): string {
    const dir = fs.mkdtempSync(path.join(root, 'p-'));
    writeSkillSources(dir, ['qa-core', 'qa-security', 'qa-devops']);
    return dir;
  }

  test('session: an invalid license_key on a tool call never replaces a valid session license', async () => {
    for (const bad of INVALID) {
      for (const [tool, args] of [
        ['install_skill', { skill_id: 'qa-core', project_path: project() }],
        ['sync_workspace_skills', { project_path: project(), skills: ['qa-core'] }],
      ] as const) {
        const server = await sessionWith(VALID);
        await callToolText(server, tool, { ...args, license_key: bad });
        assert.equal(
          (await sessionStatus(server)).status,
          'ACTIVE',
          `${tool} with ${bad.slice(0, 30)}`,
        );
      }
    }
  });

  test('session: the call that carries an invalid license_key runs with that key, not the session one', async () => {
    const server = await sessionWith(VALID);
    const result = JSON.parse(
      await callToolText(server, 'install_skill', {
        skill_id: 'qa-security',
        project_path: project(),
        license_key: 'garbage',
      }),
    );
    assert.equal(result.success, false);
    assert.equal(result.requiresAuth, true);
  });

  test('session: a valid license_key on a tool call becomes the session license', async () => {
    const server = await sessionWith();
    await callToolText(server, 'install_skill', {
      skill_id: 'qa-core',
      project_path: project(),
      license_key: VALID,
    });
    assert.equal((await sessionStatus(server)).status, 'ACTIVE');
  });

  test('session: verify_license with a license_key inspects it without touching the session', async () => {
    const free = await sessionWith();
    const inspected = JSON.parse(
      await callToolText(free, 'verify_license', { license_key: VALID }),
    );
    assert.equal(inspected.status, 'ACTIVE');
    assert.equal((await sessionStatus(free)).status, 'FREE_TIER');

    const pro = await sessionWith(VALID);
    await callToolText(pro, 'verify_license', { license_key: ENTERPRISE });
    assert.equal((await sessionStatus(pro)).tier, 'PRO');
    await callToolText(pro, 'verify_license', { license_key: 'garbage' });
    assert.equal((await sessionStatus(pro)).status, 'ACTIVE');
  });

  test('session: set_license_key with an invalid license keeps the previous one and says so', async () => {
    for (const bad of [...INVALID, EXPIRED]) {
      const server = await sessionWith(VALID);
      const answer = JSON.parse(
        await callToolText(server, 'set_license_key', { license_key: bad }),
      );
      assert.equal(answer.valid, false, bad.slice(0, 30));
      assert.equal(answer.sessionUpdated, false);
      assert.match(answer.message, /session license is unchanged/iu);
      assert.equal((await sessionStatus(server)).status, 'ACTIVE');
    }
  });

  test('session: set_license_key with a valid license replaces the session license and says so', async () => {
    const server = await sessionWith(VALID);
    const answer = JSON.parse(
      await callToolText(server, 'set_license_key', { license_key: ENTERPRISE }),
    );
    assert.equal(answer.valid, true);
    assert.equal(answer.sessionUpdated, true);
    assert.equal((await sessionStatus(server)).tier, 'ENTERPRISE');
    assert.equal((await sessionStatus(server)).licenseId, 'LIC-ENT-1');
  });

  test('session: an expired license is not stored, even on an empty session', async () => {
    const server = await sessionWith();
    const answer = JSON.parse(
      await callToolText(server, 'set_license_key', { license_key: EXPIRED }),
    );
    assert.equal(answer.sessionUpdated, false);
    assert.equal((await sessionStatus(server)).status, 'FREE_TIER');
  });

  test('session: blank or whitespace license_key arguments are ignored', async () => {
    const server = await sessionWith(VALID);
    for (const blank of ['', '   ', '\n\t']) {
      await callToolText(server, 'install_skill', {
        skill_id: 'qa-core',
        project_path: project(),
        license_key: blank,
      });
    }
    assert.equal((await sessionStatus(server)).status, 'ACTIVE');
  });

  test('session: a license path is stored as given and re-read on each call', async () => {
    const file = path.join(root, 'license.json');
    fs.writeFileSync(file, VALID);
    const server = await sessionWith(file);
    assert.equal((await sessionStatus(server)).status, 'ACTIVE');
    fs.writeFileSync(file, 'tampered');
    assert.equal((await sessionStatus(server)).status, 'FREE_TIER');
  });

  test('session: set_license_key with a whitespace-only key is refused, the session is kept', async () => {
    const server = await sessionWith(VALID);
    const res = await server.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'set_license_key', arguments: { license_key: '  \n ' } },
    });
    const result = res.result as { isError?: boolean; content: { text: string }[] };
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /license_key is empty/u);
    assert.equal((await sessionStatus(server)).status, 'ACTIVE');
  });

  test('MCP Server: set_license_key dynamically unlocks session', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // start free
    const req1: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: {
        name: 'set_license_key',
        arguments: {
          license_key: signedLicense({ tier: 'enterprise', licensee: 'megaenterprise' }),
        },
      },
    };
    const res1 = await server.handleRequest(req1);
    const text1 = (res1.result as { content: Array<{ text: string }> }).content[0].text;
    const result1 = JSON.parse(text1);
    assert.strictEqual(result1.status, 'AUTHENTICATED');
    assert.strictEqual(result1.tier, 'ENTERPRISE');
    assert.strictEqual(result1.customer, 'megaenterprise');

    // Verify list_skills now returns enterprise tier
    const req2: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'list_skills', arguments: {} },
    };
    const res2 = await server.handleRequest(req2);
    const text2 = (res2.result as { content: Array<{ text: string }> }).content[0].text;
    assert.match(
      text2,
      new RegExp(`${planCounts().enterprise} accessible under ENTERPRISE plan`, 'u'),
    );
  });
});
