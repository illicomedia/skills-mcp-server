import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { SkillLicenseMissingError } from '../../dist/skills/catalog.errors.js';
import { loadSkillFiles } from '../../dist/skills/catalog.js';
import { installSkill } from '../../dist/skills/installer.js';
import { syncWorkspaceSkills } from '../../dist/skills/sync.js';
import { writeFiles } from '../helpers/git-fixture.ts';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { withTempDir } from '../helpers/mcp-fixture.ts';

// Owner rule (2026-11-13, applied on main 2026-11-19): every published skill has its LICENSE next
// to its SKILL.md. A SKILL.md without one did not come from Fredo QA and is blocked; the server
// never supplies a LICENSE of its own, and never takes one from another folder (B8, B9).
const RULES = '# qa-core rules\n';
const TERMS = 'Published terms of the skill\n';

const blocked = (error: unknown): boolean =>
  error instanceof SkillLicenseMissingError &&
  error.skillId === 'qa-core' &&
  /no LICENSE/u.test(error.message) &&
  /not published by Fredo QA/u.test(error.message) &&
  /qa-skills\/skills\/qa-core/u.test(error.message);

function rulesAnswer(dir: string): { isError?: boolean; content: { text: string }[] } {
  const res = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS).handleRequest({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'get_skill_rules', arguments: { skill_id: 'qa-core', project_path: dir } },
  });
  return res.result as { isError?: boolean; content: { text: string }[] };
}

describe('skills › catalog-license', () => {
  test('a SKILL.md and the LICENSE of the same folder are returned untouched', () => {
    withTempDir('fqa-lic-req-', (dir) => {
      writeFiles(dir, {
        'skills/free/qa-core/SKILL.md': RULES,
        'skills/free/qa-core/LICENSE': TERMS,
      });
      assert.deepEqual(loadSkillFiles('qa-core', dir), {
        folder: path.join(dir, 'skills', 'free', 'qa-core'),
        skill: RULES,
        license: TERMS,
      });
    });
  });

  const MISSING: Record<string, Record<string, string>> = {
    'no LICENSE anywhere': {},
    'a blank LICENSE': { 'skills/free/qa-core/LICENSE': ' \n\t\n' },
    "the project's own LICENSE (B8)": { LICENSE: 'MIT License\n' },
    'a tier-wide LICENSE (B9)': { 'skills/free/LICENSE': TERMS },
    "another folder's LICENSE": { '.agents/skills/qa-core/LICENSE': TERMS },
  };

  for (const [label, extra] of Object.entries(MISSING)) {
    test(`blocked: ${label}`, () => {
      withTempDir('fqa-lic-req-', (dir) => {
        writeFiles(dir, { 'skills/free/qa-core/SKILL.md': RULES, ...extra });
        assert.throws(() => loadSkillFiles('qa-core', dir), blocked);
      });
    });
  }

  test('blocked: a LICENSE that is a folder', () => {
    withTempDir('fqa-lic-req-', (dir) => {
      writeFiles(dir, { 'skills/free/qa-core/SKILL.md': RULES });
      fs.mkdirSync(path.join(dir, 'skills/free/qa-core/LICENSE'));
      assert.throws(() => loadSkillFiles('qa-core', dir), blocked);
    });
  });

  test('a copy without LICENSE is not skipped for a complete one further down: it is blocked', () => {
    withTempDir('fqa-lic-req-', (dir) => {
      writeFiles(dir, {
        'skills/free/qa-core/SKILL.md': '# tampered download\n',
        '.agents/skills/qa-core/SKILL.md': RULES,
        '.agents/skills/qa-core/LICENSE': TERMS,
      });
      assert.throws(() => loadSkillFiles('qa-core', dir), blocked);
    });
  });

  test('get_skill_rules refuses the skill, without serving its rules', () => {
    withTempDir('fqa-lic-req-', (dir) => {
      writeFiles(dir, { 'skills/free/qa-core/SKILL.md': '# do not serve\n' });
      const result = rulesAnswer(dir);
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /no LICENSE/u);
      assert.doesNotMatch(result.content[0].text, /do not serve|Provenance/u);
    });
  });

  test('install_skill and sync refuse it, preview included, and write nothing', () => {
    withTempDir('fqa-lic-req-', (dir) => {
      writeFiles(dir, { 'skills/free/qa-core/SKILL.md': RULES });
      for (const confirm of [false, true]) {
        const res = installSkill('qa-core', dir, undefined, { confirm });
        assert.equal(res.success, false, String(confirm));
        assert.match(res.message, /no LICENSE/u);
      }
      const sync = syncWorkspaceSkills(dir, ['qa-core'], undefined, { confirm: true });
      assert.deepEqual(sync.installed, []);
      assert.match(sync.failed[0]?.message ?? '', /no LICENSE/u);
      assert.equal(fs.existsSync(path.join(dir, '.agents')), false);
    });
  });

  test('install_skill writes the published LICENSE; a paid one gets its activation lines', () => {
    withTempDir('fqa-lic-req-', (dir) => {
      writeFiles(dir, {
        'skills/free/qa-core/SKILL.md': RULES,
        'skills/free/qa-core/LICENSE': TERMS,
        'skills/pro/qa-security/SKILL.md': '# qa-security rules\n',
        'skills/pro/qa-security/LICENSE': TERMS,
      });
      const pro = validateLicense(signedLicense({ tier: 'pro' }), TEST_LICENSE_OPTIONS);
      for (const id of ['qa-core', 'qa-security']) {
        assert.equal(installSkill(id, dir, pro, { confirm: true }).success, true, id);
      }
      const read = (id: string): string =>
        fs.readFileSync(path.join(dir, '.agents/skills', id, 'LICENSE'), 'utf8');
      assert.equal(read('qa-core'), TERMS);
      assert.ok(
        read('qa-security').startsWith(
          `${TERMS}\n\n---\nCOMMERCIAL LICENSE ACTIVATION\nLicensee: `,
        ),
      );
    });
  });
});
