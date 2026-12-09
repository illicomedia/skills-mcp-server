/**
 * How a tools/call is resolved and answered, in either protocol era: the era's choices (which
 * tools, which license, what confirms a write, how it answers), the checks of the call itself, and
 * the shape of a tool's answer.
 */

import { isObject, type JsonObject } from '../json.js';
import type { Gate } from './confirmation.js';
import type { ToolSession } from './executor.types.js';
import type { JsonRpcId, JsonRpcRequest, JsonRpcResponse } from './protocol.types.js';
import { TextWithData } from './tools/answer.js';
import type { SharedTool, ToolHandler, ToolOutput } from './tools/types.js';
import { validateToolParams } from './tools/validate.js';

type Params = JsonRpcRequest['params'];

/**
 * How one protocol era serves tools/call: which tools it reaches, which license it reads and
 * whether it keeps one, what confirms a write, and how it answers. Built per request, so nothing
 * of a modern request outlives it.
 */
interface Era<T extends ToolHandler = ToolHandler> {
  readonly find: (name: string) => T | undefined;
  readonly session: Pick<ToolSession, 'licenseKey' | 'keepLicense'>;
  readonly gate: (tool: T, args: JsonObject) => Gate;
  /** Arguments that fail the tool's input schema. */
  readonly invalidArguments: (
    id: JsonRpcId | undefined,
    message: string,
    call: ResolvedCall<T>,
  ) => JsonRpcResponse;
  /** What a tool answered, as this era's result. */
  readonly result: (id: JsonRpcId | undefined, output: ToolOutput) => JsonRpcResponse;
  /**
   * A call that ended without a normal answer (refused by the user, or the work threw): `text`
   * for its content, `message` (why) for the tool's failure answer, in an era that structures it.
   */
  readonly failed: (
    id: JsonRpcId | undefined,
    call: ResolvedCall<T>,
    text: string,
    message: string,
  ) => JsonRpcResponse;
}

/** The legacy era runs a tool as asked: `confirm: true` from the client is the confirmation. */
const RUN_AS_ASKED: Gate = { run: true };

/** A tools/call whose tool is known: its arguments, valid unless said otherwise. */
interface ResolvedCall<T extends ToolHandler = ToolHandler> {
  readonly tool: T;
  readonly args: JsonObject;
}

/**
 * What a tools/call asks for, or why it cannot be served: a malformed call or an unknown tool, or
 * arguments that fail the tool's input schema (`invalidArguments`: the call, answered as the era
 * says).
 */
function resolveCall<T extends ToolHandler>(
  params: Params,
  era: Era<T>,
): ResolvedCall<T> | { error: string; invalidArguments?: ResolvedCall<T> } {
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
    ? { error: `Invalid params for tool '${name}': ${invalid}`, invalidArguments: { tool, args } }
    : { tool, args };
}

/** An answer's two forms: its text, and its data when it has any (a JSON object's is itself). */
function formsOf(output: ToolOutput): { text: string; data?: object } {
  if (output instanceof TextWithData) {
    return { text: output.text, data: output.data };
  }
  if (typeof output === 'string') {
    return { text: output };
  }
  return { text: JSON.stringify(output, null, 2), data: output };
}

/**
 * A tool's answer as a result. Text as is; a JSON object as text and, when `structured` (a modern
 * client), as the same object in structuredContent (2026-07-28: a tool with an outputSchema returns
 * structuredContent, and should also return it serialized as text); both forms (TextWithData) as
 * its text, and its data in structuredContent.
 * An answer whose data says `success: false` (a refused install), or one the caller says `failed`,
 * is a failed call: flagged isError in both eras, and structured like a success. The revision
 * leaves structuredContent with isError unspecified, but the answer follows the tool's
 * outputSchema, and a code-mode client hands a script the structuredContent: without it, the
 * script would read an empty result.
 */
function toolResult(
  id: JsonRpcId | undefined,
  output: ToolOutput,
  structured: boolean,
  failed?: boolean,
): JsonRpcResponse {
  const { text, data } = formsOf(output);
  const isError = failed ?? (data as { success?: unknown } | undefined)?.success === false;
  return {
    jsonrpc: '2.0',
    id,
    result: {
      content: [{ type: 'text', text }],
      ...(structured && data !== undefined ? { structuredContent: data } : {}),
      ...(isError ? { isError: true } : {}),
    },
  };
}

/**
 * A failed call in the modern era: `text` as its content, the tool's failure answer
 * (SharedTool.failure) as structuredContent, flagged isError.
 */
function failedResult(
  id: JsonRpcId | undefined,
  { tool, args }: ResolvedCall<SharedTool>,
  text: string,
  message: string,
): JsonRpcResponse {
  return toolResult(id, new TextWithData(text, tool.failure(args, message)), true, true);
}

export type { Era, ResolvedCall };
export { failedResult, RUN_AS_ASKED, resolveCall, toolResult };
