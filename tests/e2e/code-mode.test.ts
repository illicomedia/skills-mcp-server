import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import { ACCEPT, type Result } from '../helpers/confirmation-fixture.ts';
import { CAPS_KEY, MODERN, VERSION_KEY } from '../helpers/modern-fixture.ts';
import { copiedServer, pinsOf, writeSkillSources } from '../helpers/skill-fixture.ts';
import { StdioMcpClient } from '../helpers/stdio-client.ts';

// Code mode (Claude Code's scripts, and any client like it) reads a tool's structuredContent, not
// its text. This runs the built server over stdio as such a client: the modern protocol, form
// elicitation declared, and checks that every outcome of every tool (an answer, a failure, a
// refusal, invalid arguments) carries structured content that follows the tool's outputSchema.

/** The `_meta` of Claude Code in code mode: the modern protocol, both elicitation modes. */
const CODE_MODE = { [VERSION_KEY]: MODERN, [CAPS_KEY]: { elicitation: { form: {}, url: {} } } };

/** The user's answers in the confirmation form. */
const ANSWERS = {
  accept: ACCEPT,
  decline: { confirm: { action: 'decline' } },
  cancel: { confirm: { action: 'cancel' } },
};

type Answer = keyof typeof ANSWERS;

/** One tool call and what it must end as. */
interface Case {
  label: string;
  name: string;
  args: Record<string, unknown>;
  /** The user's answer when the server asks first (a confirmed write). */
  answer?: Answer;
  failed: boolean;
}

/** The skill the project holds, the one its plan does not open, and one that does not exist. */
const OPEN = 'qa-core';
const CLOSED = 'qa-security';
const UNKNOWN = 'qa-nope';

function casesFor(project: string): Case[] {
  const at = { project_path: project };
  return [
    { label: 'version', name: 'get_version', args: {}, failed: false },
    { label: 'free license', name: 'verify_license', args: {}, failed: false },
    { label: 'catalog', name: 'list_skills', args: {}, failed: false },
    { label: 'category', name: 'list_skills', args: { category: 'core' }, failed: false },
    { label: 'rules', name: 'get_skill_rules', args: { ...at, skill_id: OPEN }, failed: false },
    { label: 'closed rules', name: 'get_skill_rules', args: { skill_id: CLOSED }, failed: false },
    { label: 'unknown rules', name: 'get_skill_rules', args: { skill_id: UNKNOWN }, failed: true },
    {
      label: 'install preview',
      name: 'install_skill',
      args: { ...at, skill_id: OPEN },
      failed: false,
    },
    {
      label: 'install declined',
      name: 'install_skill',
      args: { ...at, skill_id: OPEN, confirm: true },
      answer: 'decline',
      failed: true,
    },
    {
      label: 'install',
      name: 'install_skill',
      args: { ...at, skill_id: OPEN, confirm: true },
      answer: 'accept',
      failed: false,
    },
    {
      label: 'unknown install',
      name: 'install_skill',
      args: { ...at, skill_id: UNKNOWN },
      failed: true,
    },
    {
      label: 'sync preview',
      name: 'sync_workspace_skills',
      args: { ...at, skills: [OPEN] },
      failed: false,
    },
    {
      label: 'sync',
      name: 'sync_workspace_skills',
      args: { ...at, skills: [OPEN], confirm: true },
      answer: 'accept',
      failed: false,
    },
    {
      label: 'prune preview',
      name: 'prune_skills',
      args: { ...at, keep_skills: [] },
      failed: false,
    },
    {
      label: 'prune cancelled',
      name: 'prune_skills',
      args: { ...at, keep_skills: [], confirm: true },
      answer: 'cancel',
      failed: true,
    },
    { label: 'audit preview', name: 'quick_check', args: at, failed: false },
    {
      label: 'audit',
      name: 'quick_check',
      args: { ...at, confirm: true },
      answer: 'accept',
      failed: false,
    },
  ];
}

/** Every tool's output schema, as the server lists it to a modern client. */
async function schemasOf(client: StdioMcpClient): Promise<Map<string, ValidateFunction>> {
  const listed = await client.request('tools/list', { _meta: CODE_MODE });
  assert.equal(listed.error, undefined);
  const { tools } = listed.result as { tools: { name: string; outputSchema?: object }[] };
  const ajv = new Ajv2020({ strict: true });
  return new Map(
    tools.map(({ name, outputSchema }) => {
      assert.ok(outputSchema, `${name} lists an output schema`);
      return [name, ajv.compile(outputSchema)];
    }),
  );
}

/** Runs `item` as a script would: asks are answered by the user's `answer`, then the result. */
async function run(client: StdioMcpClient, item: Case): Promise<Result> {
  const params = { name: item.name, arguments: item.args, _meta: CODE_MODE };
  const first = await client.request('tools/call', params);
  assert.equal(first.error, undefined, item.label);
  const result = first.result as Result;
  if (item.answer === undefined) {
    assert.notEqual(result.resultType, 'input_required', `${item.label}: no question`);
    return result;
  }
  assert.equal(result.resultType, 'input_required', `${item.label}: the user is asked`);
  const answered = await client.request('tools/call', {
    ...params,
    inputResponses: ANSWERS[item.answer],
  });
  assert.equal(answered.error, undefined, item.label);
  return answered.result as Result;
}

/** Asserts that `result` is the structured outcome `item` expects. */
function assertStructured(
  item: Case,
  result: Result,
  validate: ValidateFunction | undefined,
): void {
  assert.ok(validate, `${item.name} has a schema`);
  assert.ok(result.structuredContent !== undefined, `${item.label}: structured content`);
  assert.ok(
    validate(result.structuredContent),
    `${item.label}: ${JSON.stringify(validate.errors)}`,
  );
  assert.equal(result.isError === true, item.failed, `${item.label}: isError`);
  assert.ok((result.content?.[0]?.text ?? '').length > 0, `${item.label}: text for the model`);
}

describe('e2e › code-mode', () => {
  test('every outcome of every tool reaches a script as structured content in its schema', async () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-code-mode-'));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-code-mode-home-'));
    writeSkillSources(project, [OPEN]);
    const { root, cli } = copiedServer(pinsOf(project));
    const client = new StdioMcpClient(cli, project, { HOME: home, USERPROFILE: home });
    try {
      const schemas = await schemasOf(client);
      const cases = casesFor(project);
      for (const item of cases) {
        assertStructured(item, await run(client, item), schemas.get(item.name));
      }
      for (const name of schemas.keys()) {
        const item = {
          label: `${name} invalid arguments`,
          name,
          args: { no_such_argument: 1 },
          failed: true,
        };
        assertStructured(item, await run(client, item), schemas.get(name));
      }
      assert.deepEqual(
        [...new Set(cases.map(({ name }) => name))].sort(),
        [...schemas.keys()].sort(),
        'every tool is run',
      );
      assert.ok(
        fs.existsSync(path.join(project, '.agents', 'skills', OPEN, 'SKILL.md')),
        'installed',
      );
    } finally {
      await client.close();
      for (const dir of [project, home, root]) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});
