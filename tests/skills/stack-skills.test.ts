import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { SKILL_CATALOG } from '../../dist/skills/skill-catalog.js';
import {
  BASH_SKILL,
  CORE_SKILLS,
  MCP_SKILL,
  PHP_SKILL,
  STACK_ROUTES,
  WEB_SKILLS,
} from '../../dist/skills/stack-skills.js';

describe('skills › stack-skills', () => {
  const named = [
    ...CORE_SKILLS,
    ...WEB_SKILLS,
    BASH_SKILL,
    MCP_SKILL,
    PHP_SKILL,
    ...STACK_ROUTES.flatMap((route) => route.skills),
  ];

  test('every skill a project is routed to is in the catalog this build ships', () => {
    assert.deepEqual(
      named.filter((id) => !SKILL_CATALOG.has(id)),
      [],
    );
  });

  test('the core skills are the ones every project keeps', () => {
    assert.deepEqual([...CORE_SKILLS], ['qa-core', 'dev-flow']);
  });

  test('the routes are frozen: no module can change where a project is sent', () => {
    for (const value of [CORE_SKILLS, WEB_SKILLS, STACK_ROUTES]) {
      assert.ok(Object.isFrozen(value));
    }
    assert.throws(() => {
      (STACK_ROUTES as unknown[]).push({});
    }, TypeError);
  });
});
