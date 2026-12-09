/**
 * Writes confirmed by the user, not by the model (decision D34; MCP 2026-07-28 multi round-trip
 * requests and form elicitation). A prompt-injected model can pass `confirm: true` itself; an
 * elicitation form is shown by the client to the user, and only the user's "accept" with the box
 * ticked lets the work run. The retry repeats the full arguments, so no requestState is issued:
 * everything is checked again on the retry, and a requestState sent by the client is ignored.
 */

import { isObject, type JsonObject, own } from '../json.js';
import { validateSafeProjectPath } from '../security/path-guard.js';
import type { SkillCatalog } from '../skills/skill-catalog.js';
import { INVALID_PARAMS } from './protocol.js';
import type { JsonRpcError } from './protocol.types.js';
import { confirmOf, projectPathOf } from './tools/context.js';
import type { ToolHandler, ToolOutput } from './tools/types.js';

/**
 * What to do with a tool call: run it, answer the user's refusal as the tool's failed answer,
 * answer without running it, or refuse the request.
 */
type Gate =
  | { run: true }
  | { refused: ToolOutput }
  | { answer: JsonObject }
  | { error: JsonRpcError };

/** What a modern request says about confirmations: its declared capabilities and its answers. */
interface ConfirmationContext {
  readonly capabilities: JsonObject;
  readonly inputResponses: unknown;
}

/** The key of the one form the server asks, in inputRequests and in the client's inputResponses. */
const ANSWER_KEY = 'confirm';

/** The actions of an ElicitResult. */
const ACTIONS: ReadonlySet<unknown> = new Set(['accept', 'decline', 'cancel']);

/** The one yes/no field of the form. */
const ALLOW = Object.freeze({
  type: 'boolean',
  title: 'Allow',
  description: 'Tick to allow this change.',
  default: false,
});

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
  return {
    answer: {
      resultType: 'input_required',
      inputRequests: {
        [ANSWER_KEY]: {
          method: 'elicitation/create',
          params: {
            mode: 'form',
            message,
            requestedSchema: {
              type: 'object',
              properties: { confirm: ALLOW },
              required: ['confirm'],
            },
          },
        },
      },
    },
  };
}

function malformed(detail: string): Gate {
  return { error: { code: INVALID_PARAMS, message: `Invalid params: inputResponses ${detail}.` } };
}

/** The user's answer in the form: yes, or which way they said no. */
type Answer = 'yes' | 'decline' | 'cancel' | 'unticked';

/**
 * The user's answer when `reply` is an ElicitResult (an action, and form content, if any, an
 * object); null when it is not one. Only "accept" with the box ticked is a yes.
 */
function readAnswer(reply: unknown): Answer | null {
  if (!isObject(reply)) {
    return null;
  }
  const action = own(reply, 'action');
  const content = own(reply, 'content');
  if (!ACTIONS.has(action) || (content !== undefined && !isObject(content))) {
    return null;
  }
  if (action !== 'accept') {
    return action as 'decline' | 'cancel';
  }
  return isObject(content) && own(content, 'confirm') === true ? 'yes' : 'unticked';
}

/**
 * What the model is told when the user refuses: which answer the user gave in which form, so it
 * does not take the refusal for a setting or a rule, and not to retry on its own.
 */
function refusalMessage(name: string, answer: Exclude<Answer, 'yes'>): string {
  const what = {
    decline: `answered "Decline" in the confirmation form for "${name}"`,
    cancel: `closed the confirmation form for "${name}" without answering`,
    unticked: `submitted the confirmation form for "${name}" without ticking "Allow"`,
  }[answer];
  return `The user ${what}: nothing was changed. The form came from this server, through the user's client, apart from the chat. Do not retry unless the user asks for it.`;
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
  const { name, inputSchema } = tool.definition;
  const wantsWrite = confirmOf(args) && Object.hasOwn(inputSchema.properties, 'confirm');
  if (!(wantsWrite && supportsFormElicitation(request.capabilities))) {
    return { run: true };
  }
  const { question } = tool;
  if (question === undefined) {
    throw new Error(`No confirmation question for '${name}': nothing was changed.`);
  }
  const { inputResponses } = request;
  if (inputResponses !== undefined && !isObject(inputResponses)) {
    return malformed('must be an object');
  }
  // First call, or a retry without the answer: ask (again), as the specification says. The path
  // is checked before it is shown: the user is never asked about a folder refused anyway.
  const reply = inputResponses === undefined ? undefined : own(inputResponses, ANSWER_KEY);
  if (reply === undefined) {
    return ask(question(validateSafeProjectPath(projectPathOf(args), name), args, catalog));
  }
  // An answer that is not an ElicitResult is a malformed request, never read as a yes.
  const answer = readAnswer(reply);
  if (answer === null) {
    return malformed(`["${ANSWER_KEY}"] must be an elicitation result (accept, decline or cancel)`);
  }
  if (answer === 'yes') {
    return { run: true };
  }
  const text = refusalMessage(name, answer);
  // Structured when the tool can say it in its own answer: a code-mode script reads that, not text.
  const project = validateSafeProjectPath(projectPathOf(args), name);
  return { refused: tool.refused ? tool.refused(project, args, text) : text };
}

export type { ConfirmationContext, Gate };
export { confirmationGate };
