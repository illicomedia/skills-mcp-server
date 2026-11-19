# Tests

A test file is named after what it tests, so the tests of a module, a tool or a script are found
by name. `tests/ci/test-layout.test.ts` checks these rules.

| What is tested | Where |
| --- | --- |
| A module `src/<area>/<module>.ts` | `tests/<area>/<module>.test.ts`, or `<module>-<topic>.test.ts` when it needs several files |
| The audit run (`src/audit/index.ts`) | `tests/audit/audit-<topic>.test.ts` |
| An MCP tool, called through the server | `tests/server/tool-<tool-name>[-<topic>].test.ts`, e.g. `tool-get-skill-rules-path` |
| A maintainer script `scripts/<path>.mjs` | `tests/scripts/<path>.test.ts`, or `<path>-<topic>.test.ts` |
| A policy over the whole repository (capabilities, source hygiene, script declarations) | `tests/security/` or `tests/scripts/`, named by the policy |
| The CI workflows, the packaging and the test layout | `tests/ci/<policy>.test.ts` |
| The packed package, end to end over stdio | `tests/e2e/<scenario>.test.ts` |

Every test file holds one top-level `describe`, named after its path: `tests/server/tool-list-skills.test.ts`
is `describe('server › tool-list-skills')`. Shared code lives in `tests/helpers/` (fixtures, fakes,
small utilities) and test data in `tests/fixtures/`; neither holds test files.

The tests import the build (`dist/`), not `src/`, so they check what ships: run `pnpm run build`
first, or a script that builds (`pnpm test`, `pnpm run test:coverage`, `pnpm run check`).
