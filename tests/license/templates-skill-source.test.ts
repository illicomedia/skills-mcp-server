import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { resolveSkillLicense } from '../../dist/license/templates.js';
import { findSkill } from '../../dist/skills/catalog.js';
import type { SkillMetadata } from '../../dist/types.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { withTempDir } from '../helpers/mcp-fixture.ts';

// B8: a skill's LICENSE comes from the skill's own files or the server's texts, never from the
// user's project: a project LICENSE (MIT, GPL, proprietary) would misstate a skill's terms.
const PROJECT_LICENSE = 'MIT License\n\nCopyright (c) 2026 Example Project Ltd\n';
const free = findSkill('qa-core') as SkillMetadata;
const paid = findSkill('qa-security') as SkillMetadata;
const pro = () => validateLicense(signedLicense({ tier: 'pro' }), TEST_LICENSE_OPTIONS);

describe('license › templates-skill-source', () => {
  test("the project's own LICENSE never becomes a skill's LICENSE", () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      fs.writeFileSync(path.join(dir, 'LICENSE'), PROJECT_LICENSE);
      const freeText = resolveSkillLicense(free, pro(), dir);
      assert.doesNotMatch(freeText, /Example Project/u);
      assert.match(freeText, /^MIT License/u);
      const paidText = resolveSkillLicense(paid, pro(), dir);
      assert.doesNotMatch(paidText, /Example Project|^MIT License/u);
      assert.match(paidText, /Fredo QA Commercial Skills License/u);
    });
  });

  test("the skill's own LICENSE file still wins over the server's text", () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      fs.writeFileSync(path.join(dir, 'LICENSE'), PROJECT_LICENSE);
      const own = path.join(dir, 'skills', 'pro', 'qa-security');
      fs.mkdirSync(own, { recursive: true });
      fs.writeFileSync(path.join(own, 'LICENSE'), 'Skill terms from the download\n');
      const text = resolveSkillLicense(paid, pro(), dir);
      assert.match(text, /^Skill terms from the download\n\n---\nCOMMERCIAL LICENSE ACTIVATION\n/u);
    });
  });

  // B9: the search follows the skill's tier: a LICENSE under another tier's folder is not this
  // skill's, so a paid skill never takes an MIT text from skills/free/, and the reverse.
  test("a LICENSE in another tier's folder is never used", () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      const write = (rel: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
      };
      write('skills/free/qa-security/LICENSE', 'MIT License\n');
      write('skills/pro/LICENSE', 'Commercial terms of the pro tier\n');
      write('skills/pro/qa-core/LICENSE', 'Commercial terms in the wrong folder\n');
      const enterprise = findSkill('qa-ai-infrastructure-compliance') as SkillMetadata;
      const paidText = resolveSkillLicense(paid, pro(), dir);
      assert.match(
        paidText,
        /^Commercial terms of the pro tier\n/u,
        'its own tier, not skills/free/',
      );
      const freeText = resolveSkillLicense(free, pro(), dir);
      assert.match(freeText, /^MIT License\n/u);
      assert.doesNotMatch(freeText, /Commercial terms/u);
      const enterpriseText = resolveSkillLicense(enterprise, pro(), dir);
      assert.doesNotMatch(enterpriseText, /Commercial terms of the pro tier/u);
      assert.match(enterpriseText, /Fredo QA Commercial Skills License/u);
    });
  });

  test('an unreadable LICENSE is skipped: the next candidate, else the server text', () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      // A folder named LICENSE exists but cannot be read as a file.
      fs.mkdirSync(path.join(dir, 'skills', 'pro', 'qa-security', 'LICENSE'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'skills', 'pro', 'LICENSE'),
        'Commercial terms of the pro tier\n',
      );
      assert.match(
        resolveSkillLicense(paid, pro(), dir),
        /^Commercial terms of the pro tier\n\n---\n/u,
      );

      fs.mkdirSync(path.join(dir, 'skills', 'free', 'qa-core', 'LICENSE'), { recursive: true });
      assert.match(resolveSkillLicense(free, pro(), dir), /^MIT License/u);
    });
  });

  test('an empty LICENSE is skipped like a missing one', () => {
    withTempDir('fqa-skill-lic-', (dir) => {
      const own = path.join(dir, 'skills', 'free', 'qa-core');
      fs.mkdirSync(own, { recursive: true });
      fs.writeFileSync(path.join(own, 'LICENSE'), ' \n\t\n');
      fs.mkdirSync(path.join(dir, 'skills', 'qa-core'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'skills', 'qa-core', 'LICENSE'),
        'Terms of the next candidate\n',
      );
      assert.equal(resolveSkillLicense(free, pro(), dir), 'Terms of the next candidate');
    });
  });
});
