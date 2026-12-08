import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText } from '../helpers/mcp-fixture.ts';
import { planCounts } from '../helpers/skill-fixture.ts';

const PLAN = planCounts();
const opened = (count: number, plan: string, listed = ''): RegExp =>
  new RegExp(`${count} accessible under ${plan} plan${listed}`, 'u');

describe('server › tool-list-skills', () => {
  test('MCP Server: list_skills under Free tier returns exactly the MIT skills', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS); // no key
    const text = await callToolText(server, 'list_skills');
    assert.match(text, opened(PLAN.free, 'FREE'));
    assert.match(text, /qa-core/u);
    assert.match(text, /dev-flow/u);
    assert.match(text, /qa-c-cpp/u);
    assert.match(text, /qa-rust/u);
    assert.match(text, /qa-go/u);
    assert.match(text, /qa-java/u);
    assert.ok(!text.includes('qa-security [PRO]'));
  });

  const listSkillsText = async (
    server: FredoQaMcpServer,
    args: Record<string, unknown> = {},
  ): Promise<string> => {
    const res = await server.handleRequest({
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: { name: 'list_skills', arguments: args },
    });
    return (res.result as { content: Array<{ text: string }> }).content[0].text;
  };

  test('MCP Server: list_skills renders every tier in a table with Tier and Access columns', async () => {
    const text = await listSkillsText(new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS));
    assert.match(text, /\| Skill \| Tier \| Access \| Category \| Description \|/u);
    assert.match(text, opened(PLAN.free, 'FREE', `, ${PLAN.enterprise} listed`));
    assert.match(text, /\| `qa-core` \| FREE \| Available \|/u);
    assert.match(text, /\| `qa-security` \| PRO \| Requires Pro license \|/u);
    assert.match(
      text,
      /\| `qa-ai-infrastructure-compliance` \| ENTERPRISE \| Requires Enterprise license \|/u,
    );
    assert.match(text, /\.qa-license\.json/u);
  });

  test('MCP Server: list_skills explains why a plain license key string does not unlock paid skills', async () => {
    const text = await listSkillsText(
      new FredoQaMcpServer('fqa_pro_0123abcd_deadbeef0000', TEST_LICENSE_OPTIONS),
    );
    assert.match(text, opened(PLAN.free, 'FREE'));
    assert.match(text, /could not be used/u);
    assert.match(text, /Requires Pro license/u);
  });

  test('MCP Server: list_skills under Pro tier unlocks Pro rows and keeps Enterprise rows locked', async () => {
    const text = await listSkillsText(
      new FredoQaMcpServer(
        signedLicense({ licensee: 'Example Licensee Ltd' }),
        TEST_LICENSE_OPTIONS,
      ),
    );
    assert.match(text, /\| `qa-security` \| PRO \| Available \|/u);
    assert.match(
      text,
      /\| `qa-ai-infrastructure-compliance` \| ENTERPRISE \| Requires Enterprise license \|/u,
    );
  });

  test('MCP Server: list_skills category filter and Enterprise tier show no lock advisory', async () => {
    const server = new FredoQaMcpServer(
      signedLicense({ tier: 'enterprise', licensee: 'Example Licensee Ltd' }),
      TEST_LICENSE_OPTIONS,
    );
    const text = await listSkillsText(server, { category: 'compliance' });
    assert.ok(!text.includes('| Requires '));
    assert.ok(!text.includes('[!NOTE]'));
    assert.ok(!text.includes('`qa-core`'));
  });

  test('MCP Server: list_skills under Pro tier returns the free and pro skills', async () => {
    const server = new FredoQaMcpServer(signedLicense({ licensee: 'team' }), TEST_LICENSE_OPTIONS);
    const text = await callToolText(server, 'list_skills');
    assert.match(text, opened(PLAN.pro, 'PRO'));
    assert.match(text, /qa-security/u);
    assert.match(text, /qa-accessibility/u);
    assert.match(text, /qa-c-cpp/u);
  });

  test('MCP Server: list_skills under Enterprise tier returns every skill', async () => {
    const server = new FredoQaMcpServer(
      signedLicense({ tier: 'enterprise', licensee: 'bigcorp' }),
      TEST_LICENSE_OPTIONS,
    );
    const text = await callToolText(server, 'list_skills');
    assert.match(text, opened(PLAN.enterprise, 'ENTERPRISE'));
    assert.match(text, /qa-gdpr-rgpd/u);
    assert.match(text, /qa-ai-infrastructure-compliance/u);
  });
});
