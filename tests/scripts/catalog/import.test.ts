import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { CATALOG_FILE, importCatalog } from '../../../scripts/catalog/import.mjs';
import { suiteProjects } from '../../helpers/audit-fixture.ts';
import { type CatalogSkill as Skill, shippedCatalog } from '../../helpers/skill-fixture.ts';

const SHIPPED = shippedCatalog();

/** qa-core, the skills around it, its current version and the next one: none of it hard-coded. */
const CORE = SHIPPED.skills.find(({ id }) => id === 'qa-core') as Skill;
const OTHERS = SHIPPED.skills.filter((skill) => skill !== CORE);
const CURRENT = CORE.versions[0].version;
const [MAJOR, MINOR] = CURRENT.split('.').map(Number);
const NEXT = `${MAJOR}.${MINOR + 1}.0`;
const escaped = (text: string): string => text.replaceAll('.', '\\.');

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

  /** What the import reads and writes through: the real disk, the shipped catalog as current. */
  const context = () => ({
    readFile: (file: string) => fs.readFileSync(file),
    current: SHIPPED,
    copyFile: (from: string, to: string) => fs.copyFileSync(from, to),
    log: () => undefined,
  });

  /** Imports `exportDir` into a new target folder; returns what changed, the log and the folder. */
  function run(exportDir: string, allowRemoval = false) {
    const targetDir = fs.mkdtempSync(path.join(root, 'target-'));
    const log: string[] = [];
    const ctx = { ...context(), log: (line: string) => log.push(line) };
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
    assert.deepEqual(fs.readdirSync(targetDir), [CATALOG_FILE]);
    const count = SHIPPED.skills.length;
    assert.equal(
      log[0],
      `Imported ${count} skills: 0 added, 0 upgraded, 0 removed, ${count} unchanged.`,
    );
  });

  test('a newer version and a new skill are imported and listed', () => {
    const added = { ...CORE, id: 'qa-new-skill' };
    const { change, log } = run(exportOf([withVersion(CORE, NEXT), ...OTHERS, added]));
    assert.deepEqual(change.upgraded, [`qa-core ${CURRENT} -> ${NEXT}`]);
    assert.deepEqual(change.added, [`qa-new-skill ${CURRENT}`]);
    assert.ok(log.includes(`  ^ qa-core ${CURRENT} -> ${NEXT}`));
    assert.ok(log.includes(`  + qa-new-skill ${CURRENT}`));
  });

  test('refused, and nothing copied: an older version, the same version with other files, a removal', () => {
    const older = { ...CORE, versions: [{ ...CORE.versions[0], version: '0.0.1' }] };
    const republished = {
      ...CORE,
      versions: [{ ...CORE.versions[0], skill: fingerprint('edited') }],
    };
    for (const [skills, reason] of [
      [[older, ...OTHERS], new RegExp(`qa-core: 0\\.0\\.1 is older than ${escaped(CURRENT)}`, 'u')],
      [
        [republished, ...OTHERS],
        new RegExp(`qa-core: ${escaped(CURRENT)} is published again with other files`, 'u'),
      ],
      [OTHERS, /qa-core: removed \(pass --allow-removal\)/u],
    ] as const) {
      const targetDir = fs.mkdtempSync(path.join(root, 'target-'));
      assert.throws(
        () => importCatalog(context(), { exportDir: exportOf([...skills]), targetDir }),
        reason,
      );
      assert.deepEqual(fs.readdirSync(targetDir), [], 'nothing copied');
    }
  });

  test('a removal is accepted with allowRemoval, and listed', () => {
    const { change, log } = run(exportOf(OTHERS), true);
    assert.deepEqual(change.removed, ['qa-core']);
    assert.ok(log.includes('  - qa-core'));
  });

  test('refused before any comparison: bytes off their pin, not JSON, or failing a check', () => {
    const offPin = exportOf(SHIPPED.skills);
    fs.writeFileSync(path.join(offPin, `${CATALOG_FILE}.sha3-512`), `${fingerprint('other')}\n`);
    assert.throws(
      () => run(offPin),
      /skills-catalog\.json does not match skills-catalog\.json\.sha3-512/u,
    );

    const notJson = fs.mkdtempSync(path.join(root, 'export-'));
    fs.writeFileSync(path.join(notJson, CATALOG_FILE), '{');
    fs.writeFileSync(path.join(notJson, `${CATALOG_FILE}.sha3-512`), `${fingerprint('{')}\n`);
    assert.throws(() => run(notJson), /skills-catalog\.json is not valid JSON/u);

    assert.throws(() => run(exportOf([CORE, CORE])), /skill "qa-core" is listed twice/u);
  });
});
