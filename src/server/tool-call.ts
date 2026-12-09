/**
 * How a tools/call is resolved and answered, in either protocol era: the era's choices (which
 * tools, which license, what confirms a write, how it answers), the checks of the call itself, and
 * the shape of a tool's answer.
 */

import { isObject, type JsonObject } from '../json.js';
import type { Gate } from './confirmation.js';
import type { ToolSession } from './executor.types.js';
import type { JsonRpcId, JsonRpcRequest, JsonRpcResponse } from './protocol.types.js';
import type { ToolHandler, ToolOutput } from './tools/types.js';
import { validateToolParams } from './tools/validate.js';

type Params = JsonRpcRequest['params'];

/**
 * How one protocol era serves tools/call: which tools it reaches, which license it reads and
 * whether it keeps one, what confirms a write, and how it answers. Built per request, so nothing
 * of a modern request outlives it.
 */
interface Era {
  readonly find: (name: string) => ToolHandler | undefined;
  readonly session: Pick<ToolSession, 'licenseKey' | 'keepLicense'>;
  readonly gate: (tool: ToolHandler, args: JsonObject) => Gate;
  /** Arguments that fail the tool's input schema. */
  readonly invalidArguments: (id: JsonRpcId | undefined, message: string) => JsonRpcResponse;
  /** What a tool answered, as this era's result; `failed` flags it isError. */
  readonly result: (
    id: JsonRpcId | undefined,
    output: ToolOutput,
    failed?: boolean,
  ) => JsonRpcResponse;
}

/** The legacy era runs a tool as asked: `confirm: true` from the client is the confirmation. */
const RUN_AS_ASKED: Gate = { run: true };

/** A tools/call whose arguments and tool are known and valid. */
interface ResolvedCall {
  readonly tool: ToolHandler;
  readonly args: JsonObject;
}

/**
 * What a tools/call asks for, or why it cannot be served: a malformed call or an unknown tool, or
 * arguments that fail the tool's input schema (`invalidArguments`, answered as the era says).
 */
function resolveCall(
  params: Params,
  era: Era,
): ResolvedCall | { error: string; invalidArguments?: true } {
  const name = params?.name;
  if (typeof name !== 'string') {
    return { error: 'Invalid params: name must be a tool name (a string).' };
  }
  const args = params?.arguments === undefined ? {} : params.arguments;
  if (!isObject(args)) {
    return { error: 'Invalid params: arguments must be an object.' };
  }
  const tool = era.find(name);
  if (tool === undefined) {
    return { error: `Unknown tool: ${name}` };
  }
  const invalid = validateToolParams(tool.definition, args);
  return invalid
    ? { error: `Invalid params for tool '${name}': ${invalid}`, invalidArguments: true }
    : { tool, args };
}

/**
 * A tool's answer as a result: text as is; a JSON object as text and, when `structured` (a
 * modern client), as the same object in structuredContent (2026-07-28: a tool with an
 * outputSchema returns structuredContent, and should also return it serialized as text).
 * An answer with `success: false` (a refused install), or one the caller says `failed` (the user's
 * refusal), is a failed call: flagged isError in both eras, and structured like a success. The
 * revision leaves structuredContent with isError unspecified, but the answer follows the tool's
 * outputSchema, and a code-mode client hands a script the structuredContent: without it, the
 * script would read an empty result.
 */
function toolResult(
  id: JsonRpcId | undefined,
  output: ToolOutput,
  structured: boolean,
  failed = typeof output !== 'string' && (output as { success?: unknown }).success === false,
): JsonRpcResponse {
  const json = typeof output !== 'string';
  const content = [{ type: 'text', text: json ? JSON.stringify(output, null, 2) : output }];
  return {
    jsonrpc: '2.0',
    id,
    result: {
      content,
      ...(structured && json ? { structuredContent: output } : {}),
      ...(failed ? { isError: true } : {}),
    },
  };
}

export type { Era, ResolvedCall };
export { RUN_AS_ASKED, resolveCall, toolResult };
