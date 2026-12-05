import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText, withTempDir } from '../helpers/mcp-fixture.ts';
import { meta } from '../helpers/modern-fixture.ts';
import { FIXTURE_CATALOG, writeSkillSources } from '../helpers/skill-fixture.ts';

// Every "how to unlock a paid skill" message must be usable by every client: a modern
// (2026-07-28) client has no set_license_key (decision C3), so the license file comes first and
// set_license_key is named only as the way of clients that use the initialize handshake.
type Call = (
  server: FredoQaMcpServer,
  name: string,
  args: Record<string, unknown>,
) => Promise<string>;

const legacy: Call = callToolText;
const modern: Call = async (server, name, args) =>
  (
    (
      await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args, _meta: meta() },
      })
    ).result as { content: { text: string }[] }
  ).content[0].text;

/** Every message that tells a free-tier user how to unlock paid skills, through one era. */
async function unlockAdvice(call: Call, project: string): Promise<Record<string, string>> {
  const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, FIXTURE_CATALOG);
  const json = async (name: string, args: Record<string, unknown>) =>
    JSON.parse(await call(server, name, args)).message as string;
  return {
    verify_license: await json('verify_license', {}),
    get_skill_rules: await call(server, 'get_skill_rules', {
      skill_id: 'qa-security',
      project_path: project,
    }),
    'install_skill (pro)': await json('install_skill', {
      skill_id: 'qa-security',
      project_path: project,
    }),
    'install_skill (enterprise)': await json('install_skill', {
      skill_id: 'qa-devops',
      project_path: project,
    }),
    'sync (preview)': await call(server, 'sync_workspace_skills', {
      project_path: project,
      skills: ['qa-security'],
    }),
    'sync (confirmed)': await call(server, 'sync_workspace_skills', {
      project_path: project,
      skills: ['qa-security'],
      confirm: true,
    }),
  };
}

describe('license › license-advice', () => {
  for (const [era, call] of [
    ['legacy', legacy],
    ['modern', modern],
  ] as const) {
    test(`${era}: unlock advice names the license file, usable by every client`, async () => {
      await withTempDir('fqa-advice-', async (project) => {
        writeSkillSources(project, ['qa-security', 'qa-devops']);
        for (const [source, text] of Object.entries(await unlockAdvice(call, project))) {
          assert.match(text, /~\/\.config\/fredo-qa\/license\.json/u, source);
          assert.match(text, /\.qa-license\.json/u, source);
          if (text.includes('set_license_key')) {
            assert.match(
              text,
              /set_license_key[^\n]*initialize|initialize[^\n]*set_license_key/u,
              source,
            );
          }
          assert.doesNotMatch(text, /Use 'set_license_key'/u, source);
        }
      });
    });
  }
});
