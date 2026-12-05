// TEMPORARY: backward compatibility with MCP 3.2.1 (tests/e2e/features/12-website-bc-3.2.1.feature).
// When 3.2.1 is deprecated, delete this file, that feature and its README row.
//
// Runs against the local website (tests/helpers/website.ts) or FQA_BC_321_SITE=<origin>; when it does
// not answer, the suite is skipped with a console warning. [FQA_BC_321_LICENSE=<license.json>]
//   pnpm exec node --test tests/e2e/website-bc-3.2.1.test.ts
// The local website (self-signed certificate) needs NODE_TLS_REJECT_UNAUTHORIZED=0 as well.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, describe, test } from 'node:test';
import { type JsonRpcMessage, StdioMcpClient } from '../helpers/stdio-client.ts';
import { websiteUnderTest } from '../helpers/website.ts';

const { origin: SITE, skip: SITE_SKIP } = await websiteUnderTest(
  'FQA_BC_321_SITE',
  'e2e website-bc-3.2.1',
);
const LICENSE = process.env.FQA_BC_321_LICENSE;
const PRODUCTION = 'https://www.illicomedia.com';
const PACKAGE = '@illicomedia/skills-mcp-server';
const TOOLS = [
  'get_skill_rules',
  'get_version',
  'install_skill',
  'list_skills',
  'prune_skills',
  'quick_check',
  'set_license_key',
  'sync_workspace_skills',
  'verify_license',
];

interface CatalogSkill {
  id: string;
  tier: string;
}

/** A production URL 3.2.1 gives out, on the website under test. */
const onSite = (url: string): string => `${SITE}${url.slice(PRODUCTION.length)}`;

async function get(url: string): Promise<{ status: number; type: string; body: Buffer }> {
  const response = await fetch(url, { redirect: 'follow' });
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    body: Buffer.from(await response.arrayBuffer()),
  };
}

/** The text of a tool's answer; fails the test on a protocol error. */
function textOf(answer: JsonRpcMessage): { text: string; isError: boolean } {
  assert.equal(answer.error, undefined, JSON.stringify(answer.error));
  const result = answer.result as { content: Array<{ text: string }>; isError?: boolean };
  return { text: result.content[0]?.text ?? '', isError: result.isError === true };
}

describe('e2e › website-bc-3.2.1', {
  skip: SITE_SKIP,
}, () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-bc-321-'));
  const project = path.join(work, 'project');
  const installed = path.join(work, 'install', 'node_modules', ...PACKAGE.split('/'));
  let client: StdioMcpClient;
  let catalog: CatalogSkill[] = [];
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    textOf(await client.request('tools/call', { name, arguments: args }));

  before(async () => {
    fs.mkdirSync(path.join(work, 'install'));
    fs.mkdirSync(project);
    fs.writeFileSync(
      path.join(project, 'package.json'),
      '{"name":"bc","scripts":{"test":"node --test"}}',
    );
    execFileSync('npm', ['install', '--silent', '--no-audit', '--no-fund', `${PACKAGE}@3.2.1`], {
      cwd: path.join(work, 'install'),
      stdio: 'ignore',
    });
    const module = (await import(path.join(installed, 'dist/skills/catalog-data.js'))) as {
      SKILLS_CATALOG: CatalogSkill[];
    };
    catalog = module.SKILLS_CATALOG.map(({ id, tier }) => ({ id, tier }));
    client = new StdioMcpClient(path.join(installed, 'dist/index.js'), project, {
      HOME: fs.mkdtempSync(path.join(work, 'home-')),
    });
  });

  after(async () => {
    await client?.close();
    fs.rmSync(work, { recursive: true, force: true });
  });

  test('BC3-01 The published 3.2.1 starts and offers its nine tools', async () => {
    const init = await client.request('initialize', {
      protocolVersion: '2024-11-05',
      clientInfo: { name: 'bc-3.2.1', version: '1.0.0' },
      capabilities: {},
    });
    assert.equal((init.result as { serverInfo: { version: string } }).serverInfo.version, '3.2.1');
    client.notify('notifications/initialized', {});
    const listed = await client.request('tools/list', {});
    const names = (listed.result as { tools: Array<{ name: string }> }).tools.map(
      (tool) => tool.name,
    );
    assert.deepEqual([...names].sort(), TOOLS);
  });

  test('BC3-02 Every link 3.2.1 gives out answers with a page', async () => {
    const links = [
      `${PRODUCTION}/qa-skills/`,
      `${PRODUCTION}/qa-skills/pricing`,
      ...catalog.map((skill) => `${PRODUCTION}/qa-skills/skills/${skill.id}`),
    ];
    const pages = await Promise.all(
      links.map(async (link) => ({ link, page: await get(onSite(link)) })),
    );
    for (const { link, page } of pages) {
      assert.equal(page.status, 200, link);
      assert.match(page.type, /^text\/html/u, link);
    }
  });

  test('BC3-03 The license schema 3.2.1 names is the one it ships', async () => {
    const served = await get(onSite(`${PRODUCTION}/schemas/qa-license-v1.schema.json`));
    assert.equal(served.status, 200);
    // The package ships no schema file, only its URL: the schema of record is the release tag's.
    const shipped = execFileSync('git', ['show', 'v3.2.1:schemas/qa-license-v1.schema.json'], {
      encoding: 'utf8',
    });
    assert.deepEqual(JSON.parse(served.body.toString()), JSON.parse(shipped));
  });

  test('BC3-04 The website lists every skill 3.2.1 knows, with the tier 3.2.1 gives it', async () => {
    const listed = await get(`${SITE}/api/v1/skills?locale=en`);
    const website = new Map(
      (JSON.parse(listed.body.toString()) as { skills: CatalogSkill[] }).skills.map((skill) => [
        skill.id,
        skill.tier,
      ]),
    );
    for (const skill of catalog) {
      assert.equal(website.get(skill.id), skill.tier, `${skill.id} on the website`);
    }
    const { text } = await call('list_skills');
    for (const skill of catalog) {
      assert.ok(text.includes(skill.id), `list_skills names ${skill.id}`);
    }
  });

  test('BC3-05 Every free skill downloaded from the website serves its rules in 3.2.1', async () => {
    const skillsDir = path.join(project, '.agents', 'skills');
    fs.mkdirSync(skillsDir, { recursive: true });
    for (const { id } of catalog.filter((skill) => skill.tier === 'free')) {
      // biome-ignore lint/performance/noAwaitInLoops: one 3.2.1 server and one project: each skill in turn.
      const archive = await get(`${SITE}/api/v1/skills/${id}/download`);
      assert.equal(archive.status, 200, id);
      assert.match(archive.type, /zip/u, id);
      const zip = path.join(work, `${id}.zip`);
      fs.writeFileSync(zip, archive.body);
      execFileSync('unzip', ['-q', '-o', zip, '-d', skillsDir]);
      const skillMd = fs.readFileSync(path.join(skillsDir, id, 'SKILL.md'), 'utf8');
      const rules = await call('get_skill_rules', { skill_id: id, project_path: project });
      assert.ok(
        !rules.isError && rules.text.includes(skillMd.trim().slice(0, 200)),
        `${id}: ${rules.text.slice(0, 160)}`,
      );
      const install = await call('install_skill', {
        skill_id: id,
        project_path: project,
        confirm: true,
      });
      assert.ok(!install.isError, `${id}: ${install.text.slice(0, 160)}`);
    }
  });

  test('BC3-06 The free bundle downloads without an account', async () => {
    const bundle = await get(`${SITE}/api/v1/downloads/skills/free-foundation-skills.zip`);
    assert.equal(bundle.status, 200);
    assert.match(bundle.type, /zip/u);
  });

  test('BC3-07 A paid skill does not download without an account', async () => {
    const refused = await get(`${SITE}/api/v1/skills/qa-security/download`);
    assert.ok(refused.status >= 400, `status ${refused.status}`);
    assert.doesNotMatch(refused.type, /zip/u);
  });

  test('BC3-08 The other tools answer on that project', async () => {
    const calls: [string, Record<string, unknown>][] = [
      ['get_version', {}],
      ['verify_license', {}],
      ['sync_workspace_skills', { project_path: project, confirm: true }],
      ['prune_skills', { project_path: project, confirm: false }],
      ['quick_check', { project_path: project, confirm: true }],
    ];
    for (const [name, args] of calls) {
      // biome-ignore lint/performance/noAwaitInLoops: one 3.2.1 server and one project: each tool in turn.
      const answer = await call(name, args);
      assert.ok(!answer.isError, `${name}: ${answer.text.slice(0, 160)}`);
    }
  });

  test('BC3-09 A license the website issued verifies in 3.2.1, and a tampered copy does not', {
    skip: LICENSE ? false : 'set FQA_BC_321_LICENSE to a license file the website issued',
  }, async () => {
    const original = JSON.parse(fs.readFileSync(String(LICENSE), 'utf8')) as Record<
      string,
      unknown
    >;
    const verified = JSON.parse(
      (await call('verify_license', { license_key: String(LICENSE) })).text,
    ) as {
      status: string;
      tier: string;
    };
    assert.equal(verified.status, 'ACTIVE');
    assert.equal(verified.tier, String(original.tier).toUpperCase());
    const tampered = path.join(work, 'tampered.json');
    fs.writeFileSync(tampered, JSON.stringify({ ...original, seats: Number(original.seats) + 1 }));
    const refused = JSON.parse((await call('verify_license', { license_key: tampered })).text) as {
      tier: string;
    };
    assert.equal(refused.tier, 'FREE');
  });
});
