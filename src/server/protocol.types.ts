/**
 * JSON-RPC 2.0 request/response shapes used by the MCP stdio server.
 */

/** Request id: string, number, or omitted on notifications. */
export type JsonRpcId = string | number;

/** @public */
export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: JsonRpcId | null;
  result?: unknown;
  error?: JsonRpcError;
}
