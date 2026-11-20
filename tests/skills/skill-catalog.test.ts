import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { SKILL_CATALOG, SkillCatalog } from '../../dist/skills/skill-catalog.js';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import { REPO_ROOT } from '../helpers/paths.ts';

const SHIPPED = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, 'src', 'skills', 'skills-catalog.json'), 'utf8'),
) as { skills: Record<string, unknown>[] };

const FINGERPRINT = /^sha3-512:[0-9a-f]{128}$/u;

/** A catalog of one skill holding `versions` (its other fields from the shipped qa-core). */
function oneSkill(versions: string[]): object {
  const [core] = SHIPPED.skills;
  const [first] = core.versions as { skill: string; license: string }[];
  return {
    schemaVersion: 1,
    skills: [{ ...core, versions: versions.map((version) => ({ ...first, version })) }],
  };
}

describe('skills › skill-catalog', () => {
  const { root } = suiteProjects('fqa-skill-catalog-');

  /** Loads a folder holding `catalog` as skills-catalog.json, pinned (or with `pin`). */
  function load(catalog: object, pin?: string): SkillCatalog {
    const dir = fs.mkdtempSync(path.join(root, 'c-'));
    const text = `${JSON.stringify(catalog, null, 2)}\n`;
    fs.writeFileSync(path.join(dir, 'skills-catalog.json'), text);
    const digest = crypto.createHash('sha3-512').update(text).digest('hex');
    fs.writeFileSync(path.join(dir, 'skills-catalog.json.sha3-512'), pin ?? `sha3-512:${digest}\n`);
    return SkillCatalog.load(dir);
  }

  test('the shipped catalog: 25 skills by tier, each with pinned versions, frozen', () => {
    assert.equal(SKILL_CATALOG.all.length, 25);
    assert.equal(SKILL_CATALOG.availableTo('free').length, 11);
    assert.equal(SKILL_CATALOG.availableTo('pro').length, 19);
    assert.equal(SKILL_CATALOG.availableTo('enterprise').length, 25);
    assert.equal(SKILL_CATALOG.find('qa-core')?.tier, 'free');
    assert.equal(SKILL_CATALOG.find('qa-unknown'), undefined);
    for (const skill of SKILL_CATALOG.all) {
      assert.ok(skill.versions.length > 0 && skill.versions.length <= 3, skill.id);
      for (const version of skill.versions) {
        assert.match(version.skill, FINGERPRINT, skill.id);
        assert.match(version.license, FINGERPRINT, skill.id);
      }
    }
    assert.equal(Object.isFrozen(SKILL_CATALOG.all), true);
    assert.equal(Object.isFrozen(SKILL_CATALOG.all[0].versions[0]), true);
  });

  test('a catalog read as a copy of the shipped one is the same catalog', () => {
    const copy = load(SHIPPED);
    assert.deepEqual(copy.all, SKILL_CATALOG.all);
  });

  test('refused: an edited catalog under its old pin', () => {
    const text = `${JSON.stringify(SHIPPED, null, 2)}\n`;
    const pin = `sha3-512:${crypto.createHash('sha3-512').update(text).digest('hex')}\n`;
    const edited = { ...SHIPPED, skills: SHIPPED.skills.slice(1) };
    assert.throws(() => load(edited, pin), /does not match its pinned SHA3-512 fingerprint/u);
  });

  test('refused: a catalog that does not follow its schema', () => {
    const [core] = SHIPPED.skills;
    assert.throws(
      () => load({ schemaVersion: 1, skills: [{ ...core, tier: 'gold' }] }),
      /does not follow its schema: \$\.skills\[0\]\.tier: must be one of/u,
    );
    assert.throws(
      () => load({ schemaVersion: 2, skills: SHIPPED.skills }),
      /\$\.schemaVersion: must be 1/u,
    );
  });

  test('refused: a skill listed twice', () => {
    const [core] = SHIPPED.skills;
    assert.throws(
      () => load({ schemaVersion: 1, skills: [core, core] }),
      /skill "qa-core" is listed twice/u,
    );
  });

  test('versions must be strictly newest first, compared as numbers', () => {
    for (const versions of [
      ['1.0.0'],
      ['2.0.0', '1.9.9'],
      ['1.10.0', '1.2.0', '0.9.9'],
      ['1.0.1', '1.0.0'],
    ]) {
      assert.equal(
        load(oneSkill(versions)).all[0].versions.length,
        versions.length,
        versions.join(),
      );
    }
    for (const versions of [
      ['1.0.0', '2.0.0'],
      ['1.2.0', '1.10.0'],
      ['1.0.0', '1.0.0'],
      ['1.0.0', '1.0.1'],
    ]) {
      assert.throws(() => load(oneSkill(versions)), /not strictly newest first/u, versions.join());
    }
  });
});
