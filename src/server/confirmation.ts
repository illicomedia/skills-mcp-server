/**
 * Writes confirmed by the user, not by the model (decision D34; MCP 2026-07-28 multi round-trip
 * requests and form elicitation). A prompt-injected model can pass `confirm: true` itself; an
 * elicitation form is shown by the client to the user, and only the user's "accept" with the box
 * ticked lets the work run. The retry repeats the full arguments, so no requestState is issued:
 * everything is checked again on the retry, and a requestState sent by the client is ignored.
 */

import path from 'node:path';
import { isObject, type JsonObject, own } from '../json.js';
import { validateSafeProjectPath } from '../security/path-guard.js';
import { SKILLS_DIR } from '../skills/paths.js';
import type { SkillCatalog } from '../skills/skill-catalog.js';
import { INVALID_PARAMS } from './protocol.js';
import type { JsonRpcError } from './protocol.types.js';
import { projectPathOf } from './tools/context.js';
import type { ToolHandler } from './tools/types.js';

/** What to do with a tool call: run it, answer without running it, or refuse the request. */
type Gate = { run: true } | { answer: JsonObject } | { error: JsonRpcError };

/** What a modern request says about confirmations: its declared capabilities and its answers. */
interface ConfirmationContext {
  readonly capabilities: JsonObject;
  readonly inputResponses: unknown;
}

/** The key of the one form the server asks, in inputRequests and in the client's inputResponses. */
const ANSWER_KEY = 'confirm';

/** How many names a question lists before it counts the rest. */
const MAX_LISTED = 20;

/** A value as JSON text: a crafted name shows its escapes instead of forging the question. */
function quoted(value: unknown): string {
  return JSON.stringify(value);
}

/** `values` as quoted names (the first MAX_LISTED, then a count), or `fallback` when empty. */
function quotedList(values: unknown, fallback: string): string {
  if (!Array.isArray(values) || values.length === 0) {
    return fallback;
  }
  const shown = values.slice(0, MAX_LISTED).map(quoted).join(', ');
  return values.length > MAX_LISTED ? `${shown} and ${values.length - MAX_LISTED} more` : shown;
}

/** Where the skills of `project` are installed. */
function skillsDir(project: string): string {
  return path.join(project, ...SKILLS_DIR);
}

/**
 * Throws unless every id is a skill of `catalog`, so the user is never asked about a target the
 * tool would refuse: a crafted id like "../../.ssh" would otherwise show an alarming false path.
 */
function requireKnownSkills(ids: readonly unknown[], catalog: SkillCatalog): void {
  const unknown = ids.find((id) => typeof id !== 'string' || !catalog.has(id));
  if (unknown !== undefined) {
    throw new Error(
      `Unknown skill ${quoted(unknown)}: nothing was asked and nothing was changed. Use 'list_skills' to see the catalog.`,
    );
  }
}

/** Form elicitation, declared on this request (`elicitation: {}` means form, as the spec says). */
function supportsFormElicitation(capabilities: JsonObject): boolean {
  const elicitation = own(capabilities, 'elicitation');
  return (
    isObject(elicitation) &&
    (Object.keys(elicitation).length === 0 || isObject(own(elicitation, 'form')))
  );
}

/** The input_required answer: one yes/no form, no requestState (the retry repeats the arguments). */
function ask(message: string): Gate {
  const confirm = {
    type: 'boolean',
    title: 'Allow',
    description: 'Tick to allow this change.',
    default: false,
  };
  return {
    answer: {
      resultType: 'input_required',
      inputRequests: {
        [ANSWER_KEY]: {
          method: 'elicitation/create',
          params: {
            mode: 'form',
            message,
            requestedSchema: { type: 'object', properties: { confirm }, required: ['confirm'] },
          },
        },
      },
    },
  };
}

function malformed(detail: string): Gate {
  return { error: { code: INVALID_PARAMS, message: `Invalid params: inputResponses ${detail}.` } };
}

/** Whether `reply` is an ElicitResult (an action; form content, if any, an object), and a yes. */
function readAnswer(reply: unknown): { accepted: boolean } | null {
  if (!isObject(reply)) {
    return null;
  }
  const action = own(reply, 'action');
  const content = own(reply, 'content');
  if (
    !(
      ['accept', 'decline', 'cancel'].includes(action as string) &&
      (content === undefined || isObject(content))
    )
  ) {
    return null;
  }
  return { accepted: action === 'accept' && isObject(content) && own(content, 'confirm') === true };
}

/**
 * The confirmation step of a modern tool call. It asks the user only when the model asked to
 * proceed (`confirm: true`), the tool takes a confirmation and the client can show a form. The
 * question is the tool's own (`question`); a tool that takes `confirm` without one fails closed:
 * the user must never read a guessed description of a change.
 */
function confirmationGate(
  request: ConfirmationContext,
  tool: ToolHandler,
  args: JsonObject,
  catalog: SkillCatalog,
): Gate {
  const wantsWrite =
    args.confirm === true && Object.hasOwn(tool.definition.inputSchema.properties, 'confirm');
  if (!(wantsWrite && supportsFormElicitation(request.capabilities))) {
    return { run: true };
  }
  const { question } = tool;
  if (question === undefined) {
    throw new Error(`No confirmation question for '${tool.definition.name}': nothing was changed.`);
  }
  // The path is checked before it is shown: the user is never asked about a folder refused anyway.
  const message = (): string =>
    question(validateSafeProjectPath(projectPathOf(args), tool.definition.name), args, catalog);
  // First call, or a retry without the answer: ask (again), as the specification says.
  const responses = request.inputResponses;
  if (responses === undefined) {
    return ask(message());
  }
  if (!isObject(responses)) {
    return malformed('must be an object');
  }
  const reply = own(responses, ANSWER_KEY);
  if (reply === undefined) {
    return ask(message());
  }
  // An answer that is not an ElicitResult is a malformed request, never read as a yes.
  const answer = readAnswer(reply);
  if (answer === null) {
    return malformed(`["${ANSWER_KEY}"] must be an elicitation result (accept, decline or cancel)`);
  }
  // Only "accept" with the box ticked runs the work; decline, cancel or unticked change nothing.
  if (answer.accepted) {
    return { run: true };
  }
  const text = `The user did not allow "${tool.definition.name}": nothing was changed. Do not retry unless the user asks for it.`;
  return { answer: { content: [{ type: 'text', text }], isError: true } };
}

export type { ConfirmationContext };
export { confirmationGate, quoted, quotedList, requireKnownSkills, skillsDir };
