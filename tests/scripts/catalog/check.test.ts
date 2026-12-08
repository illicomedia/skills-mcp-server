import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { catalogProblems, isNewer } from '../../../scripts/catalog/check.mjs';
import { type CatalogSkill as Skill, shippedCatalog } from '../../helpers/skill-fixture.ts';

const SHIPPED = shippedCatalog();

const CORE = SHIPPED.skills.find(({ id }) => id === 'qa-core') as Skill;

/** The shipped catalog with its skills replaced by `skills`. */
const withSkills = (skills: object[]): object => ({ ...SHIPPED, skills });

/** qa-core holding one version per entry of `versions`. */
const coreWith = (versions: string[]): Skill => ({
  ...CORE,
  versions: versions.map((version) => ({ ...CORE.versions[0], version })),
});

describe('scripts › catalog › check', () => {
  test('the schema: unknown fields, a wrong tier, a bad fingerprint, a wrong format version', () => {
    assert.deepEqual(catalogProblems(SHIPPED), []);
    assert.match(
      catalogProblems({ ...SHIPPED, extra: true }).join('\n'),
      /must NOT have additional properties/u,
    );
    assert.match(
      catalogProblems(withSkills([{ ...CORE, tier: 'gold' }])).join('\n'),
      /^\/skills\/0\/tier must be equal to one of the allowed values$/mu,
    );
    const badPrint = { ...CORE.versions[0], skill: 'sha256:00' };
    assert.match(
      catalogProblems(withSkills([{ ...CORE, versions: [badPrint] }])).join('\n'),
      /^\/skills\/0\/versions\/0\/skill must match pattern/mu,
    );
    assert.match(
      catalogProblems({ ...SHIPPED, schemaVersion: 2 }).join('\n'),
      /^\/schemaVersion must be equal to constant$/mu,
    );
    assert.match(catalogProblems([]).join('\n'), /^\/ must be object$/mu);
  });

  test('a skill listed twice is refused', () => {
    assert.deepEqual(catalogProblems(withSkills([CORE, CORE])), [
      'skill "qa-core" is listed twice',
    ]);
  });

  test('versions must be strictly newest first, compared as numbers', () => {
    for (const versions of [['1.0.0'], ['2.0.0', '1.9.9'], ['1.10.0', '1.2.0', '0.9.9']]) {
      assert.deepEqual(catalogProblems(withSkills([coreWith(versions)])), [], versions.join());
    }
    for (const versions of [
      ['1.0.0', '2.0.0'],
      ['1.2.0', '1.10.0'],
      ['1.0.0', '1.0.0'],
    ]) {
      assert.deepEqual(
        catalogProblems(withSkills([coreWith(versions)])),
        ['the versions of "qa-core" are not strictly newest first'],
        versions.join(),
      );
    }
  });

  test('isNewer compares each part as a number', () => {
    assert.equal(isNewer('1.10.0', '1.9.9'), true);
    assert.equal(isNewer('1.0.1', '1.0.0'), true);
    assert.equal(isNewer('1.0.0', '1.0.0'), false);
    assert.equal(isNewer('0.9.9', '1.0.0'), false);
  });
});
