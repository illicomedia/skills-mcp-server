import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test, { describe } from 'node:test';
import type { JsonRpcRequest } from '../../dist/server/protocol.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from '../helpers/skill-fixture.ts';

describe('server › tool-get-skill-rules', () => {
  test('MCP Server: get_skill_rules returns watermark and content', async () => {
    const server = new FredoQaMcpServer(
      signedLicense({ licensee: 'team' }),
      TEST_LICENSE_OPTIONS,
      FIXTURE_CATALOG,
    );
    const req: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'get_skill_rules',
        arguments: { skill_id: 'qa-security' },
      },
    };
    // get_skill_rules reads SKILL.md relative to the working directory
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-rules-'));
    writeSkillSources(tmpDir, ['qa-security']);
    const previousCwd = process.cwd();
    try {
      process.chdir(tmpDir);
      const res = await server.handleRequest(req);
      const [{ text }] = (res.result as { content: Array<{ text: string }> }).content;
      assert.match(text, /Fredo QA Skills Provenance/u);
      assert.match(text, /qa-security/u);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('MCP Server: get_skill_rules fails explicitly when the skill is not installed', async () => {
    const server = new FredoQaMcpServer(
      signedLicense({ licensee: 'team' }),
      TEST_LICENSE_OPTIONS,
      FIXTURE_CATALOG,
    );
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-test-rules-missing-'));
    const previousCwd = process.cwd();
    try {
      process.chdir(tmpDir);
      const res = await server.handleRequest({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'get_skill_rules', arguments: { skill_id: 'qa-security' } },
      });
      const result = res.result as { content: Array<{ text: string }>; isError?: boolean };
      assert.strictEqual(result.isError, true);
      assert.match(result.content[0].text, /not installed/u);
      assert.doesNotMatch(result.content[0].text, /qa:starter|qa:standard/u);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
