# Tests

Tests run against the compiled build (`dist/`), not `src/`. Prefer **TDD**: add or extend a failing
test first, implement until it passes, then keep **`pnpm run test:coverage`** at 100% lines,
branches and functions before you stop. `tests/ci/test-layout.test.ts` enforces naming and layout.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm test` | Builds, then runs every `tests/**/*.test.ts` |
| `pnpm run test:coverage` | Builds, then runs the same suite with the 100% coverage gate |
| `pnpm run check` | Lint, types, knip, jscpd, coverage, packed-tarball smoke |

Coverage excludes `tests/**`, throwaway `fqa-*` trees, and thin CLI shims whose logic lives in
covered modules (`scripts/run-coverage.mjs`). On Node 24+, `FREDO_TEST_ISOLATION_NONE=1` can opt
into `--test-isolation=none` when process isolation skews V8 counts.

## Where a test lives

A test file is named after what it tests, so the suite for a module, tool or script is found by
name.

| What is tested | Where |
| --- | --- |
| A module `src/<area>/<module>.ts` | `tests/<area>/<module>.test.ts`, or `<module>-<topic>.test.ts` when it needs several files |
| A nested module `src/<area>/<folder>/<module>.ts` | `tests/<area>/<folder>/<module>.test.ts` (mirror the folder) |
| An MCP tool, called through the server | `tests/server/tool-<tool-name>[-<topic>].test.ts`, e.g. `tool-get-skill-rules-path` |
| A maintainer script `scripts/<path>.mjs` | `tests/scripts/<path>.test.ts`, or `<path>-<topic>.test.ts` |
| A policy over the whole repository (capabilities, source hygiene, script declarations) | `tests/security/` or `tests/scripts/`, named by the policy |
| The CI workflows, packaging and test layout | `tests/ci/<policy>.test.ts` |
| The packed package, end to end over stdio | `tests/e2e/<scenario>.test.ts` |

Every test file holds **one** top-level `describe`, named after its path:
`tests/server/tool-list-skills.test.ts` → `describe('server › tool-list-skills')`. Shared code
lives in `tests/helpers/` (fixtures, fakes, small utilities) and test data in `tests/fixtures/`;
neither holds test files.

## Kinds of tests

- **Unit / module** — import from `dist/…`, exercise one module’s behaviour and failure paths.
  Prefer pure parsers and small helpers so bad shapes need no shared-file mutation. When a
  branch cannot be reached through the public API alone, export a narrow `@public` test helper
  (knip sees `@public`) rather than weakening production encapsulation.
- **MCP tool** — drive the tool through the server (`tests/server/tool-…`), including preview vs
  `confirm: true` and path/auth refusals.
- **Policy / CI** — repository-wide invariants (only `path-guard` imports `node:fs`, data files
  at LF, workflow security, test layout).
- **E2E** — pack/install the real artifact and speak MCP over stdio (`tests/e2e/`). Release smoke
  (`pnpm run release:smoke`) is separate and also runs in `pnpm run check`.

## Practices

1. **Red → green → cover.** New behaviour or a bug fix starts with a failing test; finish with
   `pnpm run test:coverage` green (100% lines, branches, functions on shipped code).
2. **Ship what you test.** Import `dist/`, never `src/`. `pretest` / `pretest:coverage` build first.
3. **Fail closed in tests.** Hostile inputs (pipes, oversized files, symlink escapes) belong in
   security and module suites; do not soften guards to make a test pass.
4. **Pin deliberate data changes.** `tests/audit/project-markers.test.ts` pins the SHA3-512 of
   all marker data: a change to a marker updates the pin in the same commit.
5. **One public write API.** Disk writes go through `ProjectRoot` from `path-guard`; do not
   re-export private `*Inside` helpers for tests—call `ProjectRoot` instead.
6. **Keep helpers honest.** Throwaway projects use `tests/helpers/` (e.g. `suiteProjects`); put
   static trees under `tests/fixtures/`. Avoid depending on the developer’s cwd.
7. **Keep the tools contract.** `tests/fixtures/tools-contract.json` records the input and output
   schemas of the current major (`tests/server/tools/registry-contract.test.ts`). A breaking change
   fails the gate until the major is bumped; a compatible change fails until it is recorded on
   purpose: `FQA_UPDATE_TOOLS_CONTRACT=1 pnpm test`, then review the fixture's diff.
