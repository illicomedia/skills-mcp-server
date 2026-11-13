import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { validateLicense } from '../../dist/license/license.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { installSkill } from '../../dist/skills/installer.js';
import { signedLicense, TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { withTempDir } from '../helpers/mcp-fixture.ts';

// B10: get_skill_rules serving an installed paid copy put its watermark above the one written at
// install, so an answer could carry two license ids. One line now: the current license's.
const LINE =
  /^<!-- Fredo QA Skills Provenance: License=[^;]+; Skill=[a-z0-9-]+; Token=[0-9a-f]{16}; Copyright \(c\) Frédéric Charles Viallet -->$/;

function write(dir: string, files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
}

function rules(key: string | undefined, dir: string, skillId: string): string {
  const res = new FredoQaMcpServer(key, TEST_LICENSE_OPTIONS).handleRequest({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'get_skill_rules', arguments: { skill_id: skillId, project_path: dir } },
  });
  return (res.result as { content: { text: string }[] }).content[0].text;
}

describe('skills › skill-rules-watermark', () => {
  test('an installed paid copy is served with one watermark: the current license', () => {
    withTempDir('fqa-rules-mark-', (dir) => {
      write(dir, {
        'skills/pro/qa-security/SKILL.md': '# rules\n',
        'skills/pro/qa-security/LICENSE': 'Published terms\n',
      });
      const before = signedLicense({ tier: 'pro', license_id: 'LIC-2026-000001' });
      const result = installSkill(
        'qa-security',
        dir,
        validateLicense(before, TEST_LICENSE_OPTIONS),
        {
          confirm: true,
        },
      );
      assert.equal(result.success, true);
      fs.rmSync(path.join(dir, 'skills'), { recursive: true });

      const now = signedLicense({ tier: 'pro', license_id: 'LIC-2026-000002' });
      const [first, blank, ...body] = rules(now, dir, 'qa-security').split('\n');
      assert.match(first, LINE);
      assert.match(first, /License=LIC-2026-000002;/);
      assert.equal(blank, '');
      assert.equal(body.join('\n'), '# rules\n', 'no second watermark, no other license id');
    });
  });

  test("a first line that only looks like a watermark is the skill's own text and stays", () => {
    withTempDir('fqa-rules-mark-', (dir) => {
      const lookalike = '<!-- Fredo QA Skills Provenance: License=x; Skill=qa-core; Token=zz -->';
      const text = `${lookalike}\n\n# rules\n`;
      write(dir, { 'skills/free/qa-core/SKILL.md': text, 'skills/free/qa-core/LICENSE': 'MIT\n' });
      const [first, blank, ...body] = rules(undefined, dir, 'qa-core').split('\n');
      assert.match(first, LINE);
      assert.equal(blank, '');
      assert.equal(body.join('\n'), text);
    });
  });
});
