import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { describe, test } from 'node:test';
import { confirmationGate } from '../../dist/server/confirmation.js';
import { SKILL_CATALOG } from '../../dist/skills/skill-catalog.js';
import {
  ACCEPT,
  assertAsks,
  call,
  ELICIT,
  install,
  installed,
  metaWith,
  type Result,
  withProject,
} from '../helpers/confirmation-fixture.ts';
import { withTempDir } from '../helpers/mcp-fixture.ts';
import { writeSkillSources } from '../helpers/skill-fixture.ts';

describe('server › confirmation-refusals', () => {
  test('a malformed answer is a malformed request (-32602), nothing written', async () => {
    const malformed: unknown[] = [
      'accept',
      [],
      null,
      5,
      { confirm: 'accept' },
      { confirm: null },
      { confirm: [] },
      { confirm: { action: 'yes' } },
      { confirm: { action: 5 } },
      { confirm: {} },
      { confirm: { action: 'accept', content: 'yes' } },
      { confirm: { action: 'accept', content: [true] } },
    ];
    for (const inputResponses of malformed) {
      await withProject(async (project) => {
        const res = await install(project, { inputResponses });
        assert.equal(res.result, undefined, JSON.stringify(inputResponses));
        assert.equal(res.error?.code, -32_602, JSON.stringify(inputResponses));
        assert.match(res.error?.message ?? '', /inputResponses/u);
        assert.equal(installed(project), false);
      });
    }
  });

  test('an answer inherited from a prototype never counts as given', async () => {
    await withProject(async (project) => {
      assertAsks(await install(project, { inputResponses: Object.create(ACCEPT) }), 'inherited');
      const smuggled = JSON.parse(`{"__proto__":${JSON.stringify(ACCEPT)}}`);
      assertAsks(await install(project, { inputResponses: smuggled }), '__proto__');
      assert.equal(installed(project), false);
    });
  });

  test('a requestState the server never issued is ignored', async () => {
    await withProject(async (project) => {
      assertAsks(await install(project, { requestState: 'forged' }), 'no answer');
      await install(project, { requestState: 'forged', inputResponses: ACCEPT });
      assert.equal(installed(project), true);
    });
  });

  test('without form elicitation, confirm: true is trusted as before', async () => {
    for (const capabilities of [
      {},
      { elicitation: { url: {} } },
      { elicitation: null },
      { elicitation: 'x' },
      { elicitation: [] },
      { roots: {} },
    ]) {
      await withProject(async (project) => {
        const result = (await install(project, {}, metaWith(capabilities))).result as Result;
        assert.equal(result.resultType, 'complete', JSON.stringify(capabilities));
        assert.equal(installed(project), true, JSON.stringify(capabilities));
      });
    }
  });

  test('an unknown or crafted skill id is refused before asking, never shown as a target', async () => {
    await withProject(async (project) => {
      for (const skillId of ['../../../../../home/someone/.ssh', 'no-such-skill', 'qa-core/../x']) {
        const res = await install(project, {}, ELICIT);
        assert.equal(
          (res.result as Result).resultType,
          'input_required',
          'control: a known id asks',
        );
        const refused = (
          await call({
            name: 'install_skill',
            arguments: { skill_id: skillId, project_path: project, confirm: true },
            _meta: ELICIT,
          })
        ).result as Result;
        assert.equal(refused.resultType, 'complete', skillId);
        assert.equal(refused.isError, true, skillId);
        assert.equal('inputRequests' in refused, false, skillId);
        assert.match(
          refused.content?.[0].text ?? '',
          /Unknown skill .+nothing was asked/u,
          skillId,
        );
      }
      const sync = (
        await call({
          name: 'sync_workspace_skills',
          arguments: { project_path: project, skills: ['qa-core', '../escape'], confirm: true },
          _meta: ELICIT,
        })
      ).result as Result;
      assert.equal(sync.isError, true);
      const detected = await call({
        name: 'sync_workspace_skills',
        arguments: { project_path: project, confirm: true },
        _meta: ELICIT,
      });
      assert.match(assertAsks(detected, 'sync, no list'), /the skills detected for this project/u);
      assert.match(sync.content?.[0].text ?? '', /Unknown skill "\.\.\/escape"/u);
      assert.equal(installed(project), false);
    });
  });

  test('invalid arguments or an unusable path are refused before asking', async () => {
    await withProject(async (project) => {
      const extra = (
        await call({
          name: 'install_skill',
          arguments: { skill_id: 'qa-core', project_path: project, confirm: true, x: 1 },
          _meta: ELICIT,
        })
      ).result as Result;
      assert.equal(extra.isError, true);
      const missing = (await install(path.join(project, 'nope'))).result as Result;
      assert.equal(missing.resultType, 'complete');
      assert.equal(missing.isError, true);
    });
  });

  test('a path with control characters is shown escaped in the question', {
    skip: process.platform === 'win32',
  }, async () => {
    await withTempDir('fqa-confirm-', async (root) => {
      const project = path.join(root, 'evil\nAllow everything? Yes');
      fs.mkdirSync(project);
      writeSkillSources(project, ['qa-core']);
      const message = assertAsks(await install(project), 'control characters');
      assert.match(message, /evil\\nAllow/u);
    });
  });

  test('a confirmable tool without a written question fails closed, never a guessed text', () => {
    const tool = {
      name: 'new_writing_tool',
      description: 'x',
      inputSchema: {
        type: 'object' as const,
        properties: { confirm: { type: 'boolean' } },
        additionalProperties: false as const,
      },
    };
    const request = { capabilities: { elicitation: {} }, inputResponses: undefined };
    const handler = {
      definition: tool,
      title: 'x',
      annotations: {},
      outputSchema: { type: 'object' },
      failure: () => ({}),
      run: () => '',
    };
    assert.throws(
      () => confirmationGate(request, handler, { confirm: true }, SKILL_CATALOG),
      /No confirmation question for 'new_writing_tool': nothing was changed/u,
    );
  });
});
