# Behaviour catalogue: what users can rely on (end-to-end, real conditions)

Every user story of the MCP server, as executable scenarios. One file per category, numbered;
inside a file, stories and scenarios are sorted by id. The suite (`tests/e2e/behaviors.test.ts`)
runs each scenario against the **packed package**, installed with `npm install` into an empty
folder and started from its `bin`, over stdio, as an MCP client does. Each scenario gets a fresh
project folder and a fresh `HOME`.

**Status: draft, the starting point of the BDD suite.** No suite runs these files yet, and they
are not exhaustive: every tool, every refusal and every documented side effect (or its absence)
still needs its scenarios, and so do the 4.0.0 behaviours (both protocol revisions, license v2
seat files, update notices). The suite and its step definitions come with the shared stdio
client of `tests/helpers/`.

Rules:
- An id is `<CATEGORY>-<NN>` and never reused; a removed scenario leaves a gap.
- Every step has a step definition; an unknown step fails the suite.
- Every tool call is written to the audit log (one JSON line per request and response). The
  final audit checks that every tool was called, that every request got exactly one answer, and
  that no answer leaks a stack trace, a home path or personal data.
- A new behaviour starts here, as a failing scenario (BDD), before any code.

| File | Category | Ids |
| --- | --- | --- |
| `01-connection.feature` | Connection and protocol | CON |
| `02-catalog.feature` | Catalog and version | CAT |
| `03-skill-rules.feature` | Reading a skill's rules | RUL |
| `04-install.feature` | Installing a skill | INS |
| `05-sync.feature` | Syncing a project's skills | SYN |
| `06-prune.feature` | Pruning skills a project does not use | PRU |
| `07-audit.feature` | The project audit (quick_check) | AUD |
| `08-license.feature` | Licenses | LIC |
| `09-security.feature` | Hostile input and the file system | SEC |
| `10-package.feature` | The published package | PKG |
| `11-website.feature` | The live website, from the maintainer's machine before a release (D39) | WEB |
| `12-website-bc-3.2.1.feature` | Temporary: the latest website still serves MCP 3.2.1 users; delete when 3.2.1 is deprecated | BC3 |
