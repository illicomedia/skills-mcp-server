/**
 * What a modern client (MCP 2026-07-28 ToolAnnotations) is told about a tool's behaviour. An unset
 * hint takes the specification's default (readOnlyHint false, destructiveHint true,
 * idempotentHint false, openWorldHint true). A client may skip its confirmation prompt on
 * readOnlyHint, so every hint must be true of the tool:
 * tests/server/tools/annotations.test.ts calls each read-only tool and compares the project before
 * and after. No tool uses the network, so the world is closed for all of them.
 */

import type { ToolAnnotations } from '../tools.types.js';

/** Reads the server's own data or the project, and writes nothing. */
const READ_ONLY: ToolAnnotations = Object.freeze({ readOnlyHint: true, openWorldHint: false });

/**
 * Overwrites SKILL.md and LICENSE under .agents/skills/, or moves skill folders to the archive.
 * idempotentHint stays at its default (false): a paid skill's watermark may differ between calls.
 */
const OVERWRITES: ToolAnnotations = Object.freeze({
  readOnlyHint: false,
  destructiveHint: true,
  openWorldHint: false,
});

/**
 * Writes nothing, but reads any folder it is given: without a read-only hint, a client that runs
 * read-only tools on its own still asks the user first (vulnerability review B3). It must say it
 * is not destructive, since an unset destructiveHint means true.
 */
const READS_ANY_FOLDER: ToolAnnotations = Object.freeze({
  destructiveHint: false,
  openWorldHint: false,
});

export { OVERWRITES, READ_ONLY, READS_ANY_FOLDER };
