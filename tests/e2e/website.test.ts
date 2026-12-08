// The website the server sends people to (tests/e2e/features/11-website.feature, WEB-*).
//
// Runs against the local website (tests/helpers/website.ts) or FQA_E2E_SITE=<origin>; when it does not
// answer, the suite is skipped with a console warning. The built server (dist/) is the one under test.
//   pnpm run build && NODE_USE_SYSTEM_CA=1 node --test tests/e2e/website.test.ts
// (the local website's certificate comes from the mkcert CA the system trusts)
// Optional, for the license scenarios:
//   FQA_E2E_LICENSE=<license.json the website issued>
//   FQA_E2E_LICENSE_KEY=<PEM>   the public key that signed it, when it is not a shipped key (dev website)
//   FQA_E2E_STATUS_KEY=<PEM>    the website's status public key, when it is not a shipped key (dev website)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, describe, test } from 'node:test';
import { TrustAnchors, trustedKeys } from '../../dist/license/keys.js';
import { validateLicense } from '../../dist/license/license.js';
import { confirmLicense, STATUS_URL } from '../../dist/license/status.js';
import { RELEASE_DATE } from '../../dist/license/trust.js';
import { HELP_URL, PRICING_URL, SKILL_PAGE_BASE_URL } from '../../dist/links.js';
import { type JsonRpcMessage, StdioMcpClient } from '../helpers/stdio-client.ts';
import {
  assertPagesAnswer,
  get,
  onSite,
  PRODUCTION,
  websiteUnderTest,
} from '../helpers/website.ts';

const { origin: SITE, skip: SITE_SKIP } = await websiteUnderTest('FQA_E2E_SITE', 'e2e website');
const ROOT = path.resolve(import.meta.dirname, '../..');
const LICENSE = process.env.FQA_E2E_LICENSE;
const LICENSE_KEY = process.env.FQA_E2E_LICENSE_KEY;
const STATUS_KEY = process.env.FQA_E2E_STATUS_KEY;
const STATUS_KEY_ID = 'fredo-qa-status-dev';

interface CatalogSkill {
  id: string;
  tier: string;
}

const CATALOG = (
  JSON.parse(fs.readFileSync(path.join(ROOT, 'src/skills/skills-catalog.json'), 'utf8')) as {
    skills: CatalogSkill[];
  }
).skills.map(({ id, tier }) => ({ id, tier }));
const FREE = CATALOG.filter((skill) => skill.tier === 'free');

/** The same fetch, sent to the website under test instead of production. */
const siteFetch: typeof fetch = (input, init) => fetch(onSite(SITE, String(input)), init);

/** The text of a tool's answer; fails the test on a protocol error. */
function textOf(answer: JsonRpcMessage): { text: string; isError: boolean; data: unknown } {
  assert.equal(answer.error, undefined, JSON.stringify(answer.error));
  const result = answer.result as {
    content: Array<{ text: string }>;
    isError?: boolean;
    structuredContent?: unknown;
  };
  return {
    text: result.content[0]?.text ?? '',
    isError: result.isError === true,
    data: result.structuredContent,
  };
}

/** The entries of a zip archive (unzip -Z1). */
function entriesOf(zip: string): string[] {
  return execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** The license the website issued, checked with the shipped keys or the given dev key. */
function issuedLicense() {
  const source = fs.readFileSync(String(LICENSE), 'utf8');
  if (!LICENSE_KEY) {
    return validateLicense(source);
  }
  const { key_id: keyId } = JSON.parse(source) as { key_id: string };
  return validateLicense(source, {
    trust: TrustAnchors.of(RELEASE_DATE, { [keyId]: LICENSE_KEY }),
  });
}

describe('e2e › website', { skip: SITE_SKIP }, () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-web-'));
  let client: StdioMcpClient;
  let project = '';
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    textOf(await client.request('tools/call', { name, arguments: args }));

  before(async () => {
    project = fs.mkdtempSync(path.join(work, 'project-'));
    client = new StdioMcpClient(path.join(ROOT, 'dist/index.js'), project, {
      HOME: fs.mkdtempSync(path.join(work, 'home-')),
    });
    await client.request('initialize', { protocolVersion: '2024-11-05', capabilities: {} });
    client.notify('notifications/initialized', {});
  });

  after(async () => {
    await client?.close();
    fs.rmSync(work, { recursive: true, force: true });
  });

  test('WEB-01 Every link the server gives out answers with a page', async () => {
    const links = [
      HELP_URL,
      PRICING_URL,
      SKILL_PAGE_BASE_URL,
      ...CATALOG.map((skill) => `${SKILL_PAGE_BASE_URL}/${skill.id}`),
    ];
    await assertPagesAnswer(SITE, links);
  });

  test("WEB-02 The website's catalog lists the catalog the package ships", async () => {
    const listed = await get(`${SITE}/api/v1/skills?locale=en`);
    assert.equal(listed.status, 200);
    const website = (JSON.parse(listed.body.toString()) as { skills: CatalogSkill[] }).skills
      .map(({ id, tier }) => ({ id, tier }))
      .sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(
      website,
      [...CATALOG].sort((a, b) => a.id.localeCompare(b.id)),
    );
    const pages = await Promise.all(
      CATALOG.map(async ({ id }) => ({
        id,
        page: await get(`${SITE}/api/v1/skills/${id}?locale=en`),
      })),
    );
    for (const { id, page } of pages) {
      assert.equal(page.status, 200, id);
    }
    // The catalog the website exports from its manifests is the one this package pins.
    const exported = await get(`${SITE}/mcp/skills-catalog.json`);
    assert.equal(exported.status, 200);
    assert.equal(
      exported.body.toString(),
      fs.readFileSync(path.join(ROOT, 'src/skills/skills-catalog.json'), 'utf8'),
      'the website exports another catalog: import it (docs/operations/skills-catalog.md)',
    );
  });

  test('WEB-03 Searching the website finds the skills by name', async () => {
    const found = await get(`${SITE}/api/v1/skills?locale=en&search=security`);
    const ids = (JSON.parse(found.body.toString()) as { skills: CatalogSkill[] }).skills.map(
      (skill) => skill.id,
    );
    assert.ok(ids.includes('qa-security'), ids.join(', '));
  });

  test('WEB-04 A free skill downloaded from the website installs and serves its rules', async () => {
    const archive = await get(`${SITE}/api/v1/skills/qa-core/download`);
    assert.equal(archive.status, 200);
    const zip = path.join(work, 'qa-core.zip');
    fs.writeFileSync(zip, archive.body);
    const entries = entriesOf(zip);
    for (const file of ['qa-core/SKILL.md', 'qa-core/LICENSE']) {
      assert.ok(entries.includes(file), `${file} in ${entries.join(', ')}`);
    }
    execFileSync('unzip', ['-q', '-o', zip, '-d', path.join(project, 'skills')]);
    const skillMd = fs.readFileSync(path.join(project, 'skills/qa-core/SKILL.md'), 'utf8');
    const install = await call('install_skill', {
      skill_id: 'qa-core',
      project_path: project,
      confirm: true,
    });
    assert.ok(!install.isError, install.text.slice(0, 200));
    for (const file of ['SKILL.md', 'LICENSE']) {
      assert.ok(fs.existsSync(path.join(project, '.agents/skills/qa-core', file)), file);
    }
    const rules = await call('get_skill_rules', { skill_id: 'qa-core', project_path: project });
    assert.ok(
      !rules.isError && rules.text.includes(skillMd.trim().slice(0, 200)),
      rules.text.slice(0, 200),
    );
  });

  test('WEB-05 Every free skill and the free bundle download without an account', async () => {
    for (const { id } of FREE) {
      const archive = await get(`${SITE}/api/v1/skills/${id}/download`);
      assert.equal(archive.status, 200, id);
      const zip = path.join(work, `${id}.zip`);
      fs.writeFileSync(zip, archive.body);
      const entries = entriesOf(zip);
      assert.ok(entries.includes(`${id}/SKILL.md`) && entries.includes(`${id}/LICENSE`), id);
    }
    const bundle = await get(`${SITE}/api/v1/downloads/skills/free-foundation-skills.zip`);
    assert.equal(bundle.status, 200);
    const zip = path.join(work, 'bundle.zip');
    fs.writeFileSync(zip, bundle.body);
    const entries = entriesOf(zip);
    for (const { id } of FREE) {
      assert.ok(
        entries.some((entry) => entry.endsWith(`${id}/SKILL.md`)) &&
          entries.some((entry) => entry.endsWith(`${id}/LICENSE`)),
        `bundle: ${id}`,
      );
    }
  });

  test('WEB-06 A paid skill does not download without an account', async () => {
    const refused = await get(`${SITE}/api/v1/skills/qa-security/download`);
    assert.ok(refused.status >= 400, `status ${refused.status}`);
    assert.doesNotMatch(refused.type, /zip/u);
    assert.match(refused.body.toString(), /auth_required/u);
  });

  test('WEB-07 The schemas the server names are the ones it ships', async () => {
    for (const name of ['qa-license-v1', 'qa-license-v2', 'skills-catalog-v1']) {
      const served = await get(`${SITE}/schemas/${name}.schema.json`);
      assert.equal(served.status, 200, name);
      const shipped = fs.readFileSync(path.join(ROOT, `schemas/${name}.schema.json`), 'utf8');
      assert.deepEqual(JSON.parse(served.body.toString()), JSON.parse(shipped), name);
    }
  });

  test('WEB-08 The license the website issued verifies offline', {
    skip: LICENSE ? false : 'set FQA_E2E_LICENSE to a license file the website issued',
  }, () => {
    const license = issuedLicense();
    assert.equal(license.valid, true, license.message);
    assert.notEqual(license.tier, 'free');
    const issued = JSON.parse(fs.readFileSync(String(LICENSE), 'utf8')) as { license_id?: string };
    assert.equal(license.licenseId, issued.license_id);
  });

  test('WEB-09 The website confirms a paid call, and a build that trusts other keys falls back to free', {
    skip: LICENSE ? false : 'set FQA_E2E_LICENSE to a license file the website issued',
  }, async () => {
    const license = issuedLicense();
    const keys = STATUS_KEY ? trustedKeys({ [STATUS_KEY_ID]: STATUS_KEY }) : undefined;
    const confirmed = await confirmLicense(license, { fetch: siteFetch, keys });
    assert.equal(confirmed.valid, true, confirmed.message);
    assert.equal(confirmed.tier, license.tier);
    if (STATUS_KEY) {
      // A dev website's answer never unlocks a build that ships only the production status key.
      const shipped = await confirmLicense(license, { fetch: siteFetch });
      assert.equal(shipped.tier, 'free');
    }
    assert.equal(STATUS_URL, `${PRODUCTION}/api/v1/license/status`);
  });

  test('WEB-10 The status endpoint signs an answer for an unknown license, which grants nothing', async () => {
    const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    const response = await siteFetch(STATUS_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        license_id: 'lic_000000000000000000000000',
        server_version: '4.0.0',
        nonce,
      }),
    });
    assert.equal(response.status, 200);
    const answer = (await response.json()) as Record<string, unknown>;
    assert.equal(answer.status, 'unknown');
    assert.equal(answer.nonce, nonce);
    assert.equal(typeof answer.signature, 'string');
  });
});
