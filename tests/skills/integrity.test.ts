import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { SkillFingerprintError } from '../../dist/skills/catalog.errors.js';
import { loadSkillFiles } from '../../dist/skills/catalog.js';
import { installSkill } from '../../dist/skills/installer.js';
import { writeFiles } from '../helpers/git-fixture.ts';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { assertRefusedEverywhere, callTool, withTempDir } from '../helpers/mcp-fixture.ts';
import { fixtureCatalog } from '../helpers/skill-fixture.ts';

// D33/D37: a skill copy is served only when its SKILL.md and LICENSE are, together, one of the
// published versions the catalog pins (the current one or the two before it).
const V2 = { skill: '# qa-core rules, version 2\n', license: 'Terms, version 2\n' };
const V1 = { skill: '# qa-core rules, version 1\n', license: 'Terms, version 1\n' };
const CATALOG = fixtureCatalog({
  'qa-core': [
    { ...V2, version: '2.0.0' },
    { ...V1, version: '1.0.0' },
  ],
  'qa-security': [{ skill: '# qa-security rules\n', license: 'Paid terms\n', version: '3.1.0' }],
});

const refused = (error: unknown): boolean =>
  error instanceof SkillFingerprintError &&
  error.skillId === 'qa-core' &&
  /matches no published version/u.test(error.message) &&
  /current version \(2\.0\.0\)/u.test(error.message) &&
  /qa-skills\/skills\/qa-core/u.test(error.message);

/** A project holding qa-core's two files as `texts`. */
function withCore(
  texts: { skill: string; license: string },
  run: (dir: string) => unknown,
): Promise<void> {
  return withTempDir('fqa-integrity-', async (dir) => {
    writeFiles(dir, {
      'skills/free/qa-core/SKILL.md': texts.skill,
      'skills/free/qa-core/LICENSE': texts.license,
    });
    await run(dir);
  });
}

async function rulesAnswer(dir: string): Promise<{ isError: boolean; text: string }> {
  const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, CATALOG);
  return await callTool(server, 'get_skill_rules', { skill_id: 'qa-core', project_path: dir });
}

describe('skills › integrity', () => {
  test('the current published version is served as it is, with no notice', async () => {
    await withCore(V2, async (dir) => {
      const files = loadSkillFiles('qa-core', dir, CATALOG);
      assert.deepEqual([files.version, files.latest], ['2.0.0', '2.0.0']);
      const answer = await rulesAnswer(dir);
      assert.equal(answer.isError, false);
      assert.ok(answer.text.endsWith(V2.skill));
      assert.doesNotMatch(answer.text, /Update available/u);
    });
  });

  test('an older pinned version is served, with a notice naming the current one', async () => {
    await withCore(V1, async (dir) => {
      const files = loadSkillFiles('qa-core', dir, CATALOG);
      assert.deepEqual([files.version, files.latest], ['1.0.0', '2.0.0']);
      const notice =
        "> Update available: this copy of 'qa-core' is version 1.0.0; version 2.0.0 is " +
        'published at https://www.illicomedia.com/qa-skills/skills/qa-core.';
      assert.ok((await rulesAnswer(dir)).text.endsWith(`${V1.skill}\n\n${notice}`));
      const install = installSkill('qa-core', dir, undefined, { confirm: true, catalog: CATALOG });
      assert.equal(install.success, true);
      assert.match(install.message, /version 1\.0\.0 successfully installed/u);
      assert.ok(install.message.endsWith(`\n${notice}`));
    });
  });

  test('refused: an edited SKILL.md, an edited LICENSE, or the files of two versions', async () => {
    for (const texts of [
      { ...V2, skill: `${V2.skill}One more rule.\n` },
      { ...V2, license: 'Other terms\n' },
      { skill: V2.skill, license: V1.license },
    ]) {
      await withCore(texts, (dir) => {
        assert.throws(
          () => loadSkillFiles('qa-core', dir, CATALOG),
          refused,
          JSON.stringify(texts),
        );
      });
    }
  });

  test('the shipped catalog refuses a copy it does not pin: a fixture is no published skill', async () => {
    await withCore(V2, (dir) => {
      assert.throws(
        () => loadSkillFiles('qa-core', dir),
        (error: unknown) => error instanceof SkillFingerprintError,
      );
    });
  });

  test('an installed paid copy, with its mark and activation lines, is still its published version', () => {
    withTempDir('fqa-integrity-', (dir) => {
      writeFiles(dir, {
        'skills/pro/qa-security/SKILL.md': '# qa-security rules\n',
        'skills/pro/qa-security/LICENSE': 'Paid terms\n',
      });
      const pro = validateLicense(signedLicense({ tier: 'pro' }), TEST_LICENSE_OPTIONS);
      const install = installSkill('qa-security', dir, pro, { confirm: true, catalog: CATALOG });
      assert.equal(install.success, true);
      fs.rmSync(path.join(dir, 'skills'), { recursive: true });
      const installed = loadSkillFiles('qa-security', dir, CATALOG);
      assert.equal(installed.folder, path.join(dir, '.agents', 'skills', 'qa-security'));
      assert.match(installed.skill, /^<!-- Fredo QA Skills Provenance: /u);
      assert.match(installed.license, /COMMERCIAL LICENSE ACTIVATION/u);
      assert.equal(installed.version, '3.1.0');
    });
  });

  test('an altered copy is refused by get_skill_rules, install_skill (preview included) and sync', async () => {
    await withCore({ ...V2, skill: '# do not serve\n' }, async (dir) => {
      const answer = await assertRefusedEverywhere(
        dir,
        'qa-core',
        /matches no published version/u,
        CATALOG,
      );
      assert.doesNotMatch(answer, /do not serve/u);
    });
  });
});
