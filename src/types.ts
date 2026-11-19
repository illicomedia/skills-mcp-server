/**
 * Thin re-exports for deep imports and tests (knip: @public — consumed via dist/, not src/).
 */

/** @public */
export type {
  JsonRpcError,
  JsonRpcId,
  JsonRpcRequest,
  JsonRpcResponse,
} from './server/protocol.types.js';
/** @public */
export type { McpTool, SchemaProperty } from './server/tools.types.js';
/** @public */
export type { SkillCategory, SkillMetadata, SkillTier } from './skills/catalog.types.js';
