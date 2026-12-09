import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Readable, Writable } from 'node:stream';
import { ToolExecutor } from '../../dist/server/executor.js';
import type { ToolSession } from '../../dist/server/executor.types.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { TextWithData } from '../../dist/server/tools/answer.js';
import { findTool } from '../../dist/server/tools/registry.js';
import { installSkill } from '../../dist/skills/installer.js';
import type { SkillCatalog } from '../../dist/skills/skill-catalog.js';
import { syncWorkspaceSkills } from '../../dist/skills/sync.js';
import { TEST_LICENSE_OPTIONS } from './license-fixture.ts';
import { FIXTURE_CATALOG } from './skill-fixture.ts';

/** Installs fake skills (`.agents/skills/<id>/SKILL.md`) into a project folder. */
function addSkills(project: string, skills: Record<string, string>): void {
  for (const [id, content] of Object.entries(skills)) {
    const dir = path.join(project, '.agents', 'skills', id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), content);
  }
}

/** Calls an MCP tool through the server's JSON-RPC handler: its text answer, and whether it failed. */
export async function callTool(
  server: FredoQaMcpServer,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ isError: boolean; text: string }> {
  const res = await server.handleRequest({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const result = res.result as { isError?: boolean; content: { text: string }[] };
  return { isError: result.isError === true, text: result.content[0].text };
}

/** Calls an MCP tool through the server's JSON-RPC handler and returns its text answer. */
export async function callToolText(
  server: FredoQaMcpServer,
  name: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  return (await callTool(server, name, args)).text;
}

/**
 * Asserts that `skillId` in `dir` is refused with `reason` everywhere it can be read:
 * get_skill_rules (an error, never a watermark), install_skill in preview and confirmed, and
 * sync_workspace_skills; and that nothing is written. Returns get_skill_rules' answer.
 */
export async function assertRefusedEverywhere(
  dir: string,
  skillId: string,
  reason: RegExp,
  catalog?: SkillCatalog,
): Promise<string> {
  const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS, catalog);
  const answer = await callTool(server, 'get_skill_rules', {
    skill_id: skillId,
    project_path: dir,
  });
  assert.equal(answer.isError, true);
  assert.match(answer.text, reason);
  assert.doesNotMatch(answer.text, /Provenance/u);
  for (const confirm of [false, true]) {
    const res = installSkill(skillId, dir, undefined, { confirm, catalog });
    assert.equal(res.success, false, `confirm: ${confirm}`);
    assert.match(res.message, reason);
  }
  const sync = syncWorkspaceSkills(dir, [skillId], undefined, { confirm: true, catalog });
  assert.deepEqual(sync.installed, []);
  assert.match(sync.failed[0]?.message ?? '', reason);
  assert.equal(fs.existsSync(path.join(dir, '.agents')), false);
  return answer.text;
}

/**
 * Runs `run` in a fresh temporary folder, removed afterwards even when the test fails: at once for
 * a synchronous `run`, once its promise settles for an asynchronous one.
 */
export function withTempDir(prefix: string, run: (dir: string) => Promise<unknown>): Promise<void>;
export function withTempDir(prefix: string, run: (dir: string) => void): void;
export function withTempDir(
  prefix: string,
  run: (dir: string) => unknown,
): Promise<void> | undefined {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const remove = (): void => fs.rmSync(dir, { recursive: true, force: true });
  let result: unknown;
  try {
    result = run(dir);
  } catch (error) {
    remove();
    throw error;
  }
  if (result instanceof Promise) {
    return result.then(() => undefined).finally(remove);
  }
  remove();
  return undefined;
}

/** A Go project (go.mod) with fake installed skills, the setup the prune tests share. */
export function goProjectWithSkills(project: string, skills: Record<string, string>): void {
  fs.writeFileSync(path.join(project, 'go.mod'), 'module example.com/test\ngo 1.22\n');
  addSkills(project, skills);
}

/**
 * Runs `startStdio` on in-memory pipes: `feed` pushes into the server's stdin (end it with
 * `input.push(null)`), and the text the server wrote to stdout is returned.
 */
export async function runStdio(
  server: FredoQaMcpServer,
  feed: (input: Readable) => void,
): Promise<string> {
  const input = new Readable({
    read() {
      // Nothing to fetch: `feed` pushes the input.
    },
  });
  let text = '';
  const output = new Writable({
    write(chunk, _encoding, callback) {
      text += chunk.toString();
      callback();
    },
  });
  const origStdin = process.stdin;
  const origStdout = process.stdout;
  Object.defineProperty(process, 'stdin', { value: input, configurable: true });
  Object.defineProperty(process, 'stdout', { value: output, configurable: true });
  try {
    server.startStdio();
    feed(input);
    await new Promise((resolve) => setTimeout(resolve, 50));
  } finally {
    Object.defineProperty(process, 'stdin', { value: origStdin, configurable: true });
    Object.defineProperty(process, 'stdout', { value: origStdout, configurable: true });
  }
  return text;
}

/**
 * A tool session like the server's: `set_license_key` stores the key in it. Licenses are read with
 * the test key and a throwaway home folder (TEST_LICENSE_OPTIONS), never the real license.
 */
export function testSession(licenseKey?: string): ToolSession {
  const session: ToolSession = {
    licenseKey,
    keepLicense: (key) => {
      session.licenseKey = key;
    },
    licenseOptions: TEST_LICENSE_OPTIONS,
    catalog: FIXTURE_CATALOG,
  };
  return session;
}

/** The text of a tool's answer: itself, or the text of an answer given in both forms. */
export function textOf(output: unknown): string {
  return output instanceof TextWithData ? output.text : (output as string);
}

/** What tool `name` answers to `args` under `session`, run as the server runs it. */
export function runTool(
  name: string,
  args: Record<string, unknown>,
  session: ToolSession,
): ReturnType<typeof ToolExecutor.execute> {
  const tool = findTool(name);
  assert.ok(tool, `no tool named ${name}`);
  return ToolExecutor.execute(tool, args, session);
}
