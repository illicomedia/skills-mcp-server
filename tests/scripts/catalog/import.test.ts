import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { SKILL_CATALOG, SkillCatalog } from '../../../dist/skills/skill-catalog.js';
import { CATALOG_FILES, importCatalog } from '../../../scripts/catalog/import.mjs';
import { suiteProjects } from '../../helpers/audit-fixture.ts';
import { REPO_ROOT } from '../../helpers/paths.ts';

interface Skill {
  id: string;
  versions: { version: string; skill: string; license: string }[];
}

const SHIPPED = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'src', 'skills', 'skills-catalog.json'), 'utf8'),
) as { skills: Skill[] };

const fingerprint = (text: string): string =>
  `sha3-512:${crypto.createHash('sha3-512').update(text).digest('hex')}`;

describe('scripts › catalog › import', () => {
  const { root } = suiteProjects('fqa-catalog-import-');

  /** An export folder holding `skills` as a pinned skills-catalog.json. */
  function exportOf(skills: Skill[]): string {
    const dir = fs.mkdtempSync(path.join(root, 'export-'));
    const text = `${JSON.stringify({ ...SHIPPED, skills }, null, 2)}\n`;
    fs.writeFileSync(path.join(dir, 'skills-catalog.json'), text);
    fs.writeFileSync(path.join(dir, 'skills-catalog.json.sha3-512'), `${fingerprint(text)}\n`);
    return dir;
  }

  /** Imports `exportDir` into a new target folder; returns what changed, the log and the folder. */
  function run(exportDir: string, allowRemoval = false) {
    const targetDir = fs.mkdtempSync(path.join(root, 'target-'));
    const log: string[] = [];
    const ctx = {
      loadCatalog: (dir: string) => SkillCatalog.load(dir),
      current: SKILL_CATALOG,
      copyFile: (from: string, to: string) => fs.copyFileSync(from, to),
      log: (line: string) => log.push(line),
    };
    return { change: importCatalog(ctx, { exportDir, targetDir, allowRemoval }), log, targetDir };
  }

  const withVersion = (skill: Skill, version: string, text = version): Skill => ({
    ...skill,
    versions: [
      { version, skill: fingerprint(`${skill.id} ${text}`), license: skill.versions[0].license },
      ...skill.versions,
    ].slice(0, 3),
  });

  test('an export equal to the current catalog is copied, every skill unchanged', () => {
    const { change, log, targetDir } = run(exportOf(SHIPPED.skills));
    assert.equal(change.unchanged.length, SHIPPED.skills.length);
    assert.deepEqual(
      [change.added, change.upgraded, change.removed, change.refused],
      [[], [], [], []],
    );
    for (const file of CATALOG_FILES) {
      assert.equal(fs.existsSync(path.join(targetDir, file)), true, file);
    }
    assert.match(log[0], /^Imported 25 skills: 0 added, 0 upgraded, 0 removed, 25 unchanged\.$/u);
  });

  test('a newer version and a new skill are imported and listed', () => {
    const [core, ...others] = SHIPPED.skills;
    const added = { ...core, id: 'qa-new-skill' };
    const { change, log } = run(exportOf([withVersion(core, '1.11.0'), ...others, added]));
    assert.deepEqual(change.upgraded, ['qa-core 1.10.0 -> 1.11.0']);
    assert.deepEqual(change.added, ['qa-new-skill 1.10.0']);
    assert.ok(log.includes('  ^ qa-core 1.10.0 -> 1.11.0'));
    assert.ok(log.includes('  + qa-new-skill 1.10.0'));
  });

  test('refused, and nothing copied: an older version, the same version with other files, a removal', () => {
    const [core, ...others] = SHIPPED.skills;
    const older = { ...core, versions: [{ ...core.versions[0], version: '1.9.0' }] };
    const republished = {
      ...core,
      versions: [{ ...core.versions[0], skill: fingerprint('edited') }],
    };
    for (const [skills, reason] of [
      [[older, ...others], /qa-core: 1\.9\.0 is older than 1\.10\.0/u],
      [[republished, ...others], /qa-core: 1\.10\.0 is published again with other files/u],
      [others, /qa-core: removed \(pass --allow-removal\)/u],
    ] as const) {
      const targetDir = fs.mkdtempSync(path.join(root, 'target-'));
      const ctx = {
        loadCatalog: (dir: string) => SkillCatalog.load(dir),
        current: SKILL_CATALOG,
        copyFile: (from: string, to: string) => fs.copyFileSync(from, to),
        log: () => undefined,
      };
      assert.throws(
        () => importCatalog(ctx, { exportDir: exportOf([...skills]), targetDir }),
        reason,
      );
      assert.deepEqual(fs.readdirSync(targetDir), [], 'nothing copied');
    }
  });

  test('a removal is accepted with allowRemoval, and listed', () => {
    const [, ...others] = SHIPPED.skills;
    const { change, log } = run(exportOf(others), true);
    assert.deepEqual(change.removed, ['qa-core']);
    assert.ok(log.includes('  - qa-core'));
  });

  test('an export that fails the server checks is refused before any comparison', () => {
    const dir = exportOf(SHIPPED.skills);
    fs.writeFileSync(path.join(dir, 'skills-catalog.json.sha3-512'), `${fingerprint('other')}\n`);
    assert.throws(() => run(dir), /does not match its pinned SHA3-512 fingerprint/u);
  });
});
