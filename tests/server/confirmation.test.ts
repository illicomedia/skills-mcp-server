import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { describe, test } from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { MODERN_TOOLS } from '../../dist/server/tools/registry.js';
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

/** The tools that take `confirm`: each one asks before it acts. */
const CONFIRMABLE = ['install_skill', 'prune_skills', 'quick_check', 'sync_workspace_skills'];

describe('server › confirmation', () => {
  test('confirm: true from the model makes the server ask the user, nothing written yet', async () => {
    await withProject(async (project) => {
      const message = assertAsks(await install(project), 'install');
      assert.match(message, /qa-core/u);
      assert.ok(
        message.includes(JSON.stringify(path.join(project, '.agents', 'skills', 'qa-core'))),
      );
      assert.equal(installed(project), false);
    });
  });

  test('every tool with a confirm argument asks, and says what it will do', async () => {
    const withConfirm = MODERN_TOOLS.filter((t) => 'confirm' in t.inputSchema.properties);
    assert.deepEqual(withConfirm.map((t) => t.name).sort(), CONFIRMABLE);
    await withProject(async (project) => {
      const args = { project_path: project, confirm: true };
      const asked = {
        sync_workspace_skills: await call({
          name: 'sync_workspace_skills',
          arguments: { ...args, skills: ['qa-core'] },
          _meta: ELICIT,
        }),
        prune_skills: await call({ name: 'prune_skills', arguments: args, _meta: ELICIT }),
        quick_check: await call({ name: 'quick_check', arguments: args, _meta: ELICIT }),
      };
      assert.match(assertAsks(asked.sync_workspace_skills, 'sync'), /"qa-core"/u);
      assert.match(assertAsks(asked.prune_skills, 'prune'), /\.archive/u);
      assert.match(assertAsks(asked.quick_check, 'quick_check'), /Nothing is written/u);
      assert.equal(fs.existsSync(path.join(project, '.agents')), false);
    });
  });

  test('a long skill list is cut after 20 names, and the count of the rest is given', async () => {
    await withProject(async (project) => {
      // the whole catalog: 25 real ids (unknown ids are refused before asking)
      const skills = SKILL_CATALOG.all.map((s) => s.id);
      assert.equal(skills.length > 20, true);
      const message = assertAsks(
        await call({
          name: 'sync_workspace_skills',
          arguments: { project_path: project, skills, confirm: true },
          _meta: ELICIT,
        }),
        'long list',
      );
      assert.ok(message.includes(`${JSON.stringify(skills[19])} and ${skills.length - 20} more`));
      assert.equal(message.includes(JSON.stringify(skills[20])), false);
    });
  });

  test('with no project_path, the question names the folder the server runs in', async () => {
    // only asked, never answered: nothing is written in the folder the tests run in
    const res = await call({
      name: 'install_skill',
      arguments: { skill_id: 'qa-core', confirm: true },
      _meta: ELICIT,
    });
    const target = path.join(process.cwd(), '.agents', 'skills', 'qa-core');
    assert.ok(assertAsks(res, 'cwd').includes(JSON.stringify(target)));
  });

  test('the user accepts: the work runs once, as a complete result', async () => {
    await withProject(async (project) => {
      const result = (await install(project, { inputResponses: ACCEPT })).result as Result;
      assert.equal(result.resultType, 'complete');
      assert.equal(result.isError, undefined);
      assert.equal(installed(project), true);
      const schema = MODERN_TOOLS.find((t) => t.name === 'install_skill')?.outputSchema ?? {};
      assert.equal(new Ajv2020({ strict: true }).validate(schema, result.structuredContent), true);
    });
  });

  test('the user declines, cancels or leaves the box unticked: nothing is changed', async () => {
    const refusals: [string, unknown][] = [
      ['decline', { action: 'decline' }],
      ['cancel', { action: 'cancel' }],
      ['unticked', { action: 'accept', content: { confirm: false } }],
      ['no content', { action: 'accept' }],
      ['empty content', { action: 'accept', content: {} }],
      ['string "true"', { action: 'accept', content: { confirm: 'true' } }],
    ];
    for (const [label, reply] of refusals) {
      await withProject(async (project) => {
        const result = (await install(project, { inputResponses: { confirm: reply } }))
          .result as Result;
        assert.equal(result.resultType, 'complete', label);
        assert.equal(result.isError, true, label);
        assert.match(result.content?.[0].text ?? '', /nothing was changed/iu, label);
        assert.equal('structuredContent' in result, false, label);
        assert.equal(installed(project), false, label);
      });
    }
  });

  test('a retry without the answer is asked again', async () => {
    await withProject(async (project) => {
      for (const inputResponses of [{}, { other: { action: 'accept' } }]) {
        assertAsks(await install(project, { inputResponses }), JSON.stringify(inputResponses));
      }
      assert.equal(installed(project), false);
    });
  });

  test('form elicitation declared explicitly is used too', async () => {
    await withProject(async (project) => {
      assertAsks(
        await install(project, {}, metaWith({ elicitation: { form: {}, url: {} } })),
        'form + url',
      );
    });
  });

  test('no confirm, or confirm: false, is a preview and asks nothing', async () => {
    await withProject(async (project) => {
      for (const confirm of [false, undefined]) {
        const result = (
          await call({
            name: 'install_skill',
            arguments: { skill_id: 'qa-core', project_path: project, confirm },
            _meta: ELICIT,
          })
        ).result as Result;
        assert.equal(result.resultType, 'complete');
        assert.equal(installed(project), false);
      }
    });
  });

  test('legacy requests are unchanged: confirm: true writes, inputResponses is ignored', async () => {
    await withProject(async (project) => {
      const res = await call({
        name: 'install_skill',
        arguments: { skill_id: 'qa-core', project_path: project, confirm: true },
        inputResponses: { confirm: { action: 'decline' } },
      });
      assert.equal((res.result as Result).resultType, undefined);
      assert.equal(installed(project), true);
    });
  });
});
