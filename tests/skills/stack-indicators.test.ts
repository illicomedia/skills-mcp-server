import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { loadStackMarkers } from '../../dist/audit/markers/load.js';
import {
  CORE_SKILL_IDS,
  loadStackSkillsFrom,
  parseStackSkills,
  STACK_SKILLS,
} from '../../dist/skills/stack-indicators.js';

const VALID = {
  core: ['qa-core', 'dev-flow'],
  languages: {
    node: { marker: 'manifest', skills: ['qa-javascript-typescript'] },
  },
  auditSignals: { web: ['qa-seo-website'] },
  pathGroups: {
    mcp: { skills: ['qa-mcp'], files: ['server.json'], dirs: [] },
  },
  procedural: { bash: 'qa-bash', mcp: 'qa-mcp', php: 'qa-php' },
};

describe('skills › stack-indicators', () => {
  test('shipped catalog loads and exposes core skill ids', () => {
    assert.deepEqual([...CORE_SKILL_IDS], ['qa-core', 'dev-flow']);
    assert.equal(STACK_SKILLS.procedural.mcp, 'qa-mcp');
    assert.ok(Object.keys(STACK_SKILLS.languages).length >= 7);
  });

  test('every language stack id names an audit markers catalog and marker', () => {
    for (const [stackId, route] of Object.entries(STACK_SKILLS.languages)) {
      const markers = loadStackMarkers(stackId);
      assert.ok(
        markers[route.marker],
        `languages.${stackId} marker ${route.marker} missing from audit catalog`,
      );
    }
  });

  test('parseStackSkills: accepts a minimal catalog', () => {
    const catalog = parseStackSkills(JSON.stringify(VALID));
    assert.deepEqual([...catalog.core], VALID.core);
    assert.equal(catalog.languages.node?.marker, 'manifest');
  });

  test('parseStackSkills: rejects empty, bad JSON, and non-object roots', () => {
    assert.throws(() => parseStackSkills(''), /missing or exceeds/u);
    assert.throws(() => parseStackSkills('{'), /not valid JSON/u);
    assert.throws(() => parseStackSkills('[]'), /root must be an object/u);
  });

  test('loadStackSkillsFrom: rejects a missing file', () => {
    assert.throws(
      () => loadStackSkillsFrom('/no/such/stack-skills.json'),
      /missing or exceeds the size limit/u,
    );
  });

  test('parseStackSkills: rejects bad core, languages, and marker shapes', () => {
    assert.throws(
      () => parseStackSkills(JSON.stringify({ ...VALID, core: [] })),
      /core must be a non-empty string array/u,
    );
    assert.throws(
      () => parseStackSkills(JSON.stringify({ ...VALID, core: ['Bad_Id'] })),
      /invalid skill id/u,
    );
    assert.throws(
      () => parseStackSkills(JSON.stringify({ ...VALID, languages: {} })),
      /languages must be a non-empty object/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            languages: { 'Bad-Stack': { marker: 'manifest', skills: ['qa-go'] } },
          }),
        ),
      /invalid stack id/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            languages: { node: { marker: 'bad-marker', skills: ['qa-go'] } },
          }),
        ),
      /camelCase marker id/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            languages: { node: null },
          }),
        ),
      /languages\.node must be an object/u,
    );
  });

  test('parseStackSkills: rejects bad pathGroups, auditSignals, and procedural', () => {
    assert.throws(
      () => parseStackSkills(JSON.stringify({ ...VALID, pathGroups: {} })),
      /pathGroups must be a non-empty object/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            pathGroups: { mcp: { skills: ['qa-mcp'], files: [], dirs: [] } },
          }),
        ),
      /at least one file or directory/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            pathGroups: { 'Bad Id': { skills: ['qa-mcp'], files: ['a'], dirs: [] } },
          }),
        ),
      /invalid id/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            pathGroups: { mcp: null },
          }),
        ),
      /pathGroups\.mcp must be an object/u,
    );
    assert.throws(
      () => parseStackSkills(JSON.stringify({ ...VALID, auditSignals: null })),
      /auditSignals must be an object/u,
    );
    assert.throws(
      () => parseStackSkills(JSON.stringify({ ...VALID, procedural: null })),
      /procedural must be an object/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            procedural: { bash: 'qa-bash', mcp: 'qa-mcp', php: '' },
          }),
        ),
      /procedural\.php must be a skill id/u,
    );
    assert.throws(
      () =>
        parseStackSkills(
          JSON.stringify({
            ...VALID,
            pathGroups: { mcp: { skills: ['qa-mcp'], files: [1], dirs: [] } },
          }),
        ),
      /pathGroups\.mcp\.files must be a string array/u,
    );
  });
});
