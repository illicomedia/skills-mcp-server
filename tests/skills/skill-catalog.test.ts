import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { SKILL_CATALOG, SkillCatalog } from '../../dist/skills/skill-catalog.js';
import { catalogProblems } from '../../scripts/catalog/check.mjs';
import { suiteProjects } from '../helpers/audit-fixture.ts';
import {
  planCounts,
  SHIPPED_CATALOG_FILE as SHIPPED_FILE,
  shippedCatalog,
} from '../helpers/skill-fixture.ts';

describe('skills › skill-catalog', () => {
  const { root } = suiteProjects('fqa-skill-catalog-');

  test('the shipped catalog passes every check the import runs: it may ship', () => {
    assert.deepEqual(catalogProblems(shippedCatalog()), []);
  });

  test('the shipped catalog: its skills by tier, found by id, deeply frozen', () => {
    const plan = planCounts();
    assert.equal(SKILL_CATALOG.all.length, plan.enterprise);
    assert.equal(SKILL_CATALOG.availableTo('free').length, plan.free);
    assert.equal(SKILL_CATALOG.availableTo('pro').length, plan.pro);
    assert.equal(SKILL_CATALOG.availableTo('enterprise').length, plan.enterprise);
    assert.equal(SKILL_CATALOG.find('qa-core')?.tier, 'free');
    assert.equal(SKILL_CATALOG.has('qa-core'), true);
    assert.equal(SKILL_CATALOG.find('qa-unknown'), undefined);
    assert.equal(SKILL_CATALOG.has('constructor'), false);
    assert.equal(Object.isFrozen(SKILL_CATALOG.all), true);
    assert.equal(Object.isFrozen(SKILL_CATALOG.all[0].versions[0]), true);
  });

  test('load reads a folder holding skills-catalog.json; it throws on no file, too large or not JSON', () => {
    const dir = fs.mkdtempSync(path.join(root, 'c-'));
    assert.throws(() => SkillCatalog.load(dir));
    fs.copyFileSync(SHIPPED_FILE, path.join(dir, 'skills-catalog.json'));
    assert.deepEqual(SkillCatalog.load(dir).all, SKILL_CATALOG.all);
    fs.writeFileSync(path.join(dir, 'skills-catalog.json'), '{');
    assert.throws(() => SkillCatalog.load(dir), SyntaxError);
    fs.writeFileSync(path.join(dir, 'skills-catalog.json'), ' '.repeat(1_048_577));
    assert.throws(() => SkillCatalog.load(dir), /exceeds/u);
  });
});
