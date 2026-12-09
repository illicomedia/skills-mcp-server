# Changelog

All notable changes to `@illicomedia/skills-mcp-server`. Versions follow [Semantic Versioning](https://semver.org/).

Add notes under `## Unreleased` as you work; `pnpm release` turns that section into the version's.

## Unreleased

## 4.1.0 - 2026-12-09

### Added

- Full code-mode support: every tool declares an `outputSchema` and answers `structuredContent` in the MCP 2026-07-28 era. `list_skills` (the catalog, with each skill's tier and availability), `get_skill_rules` (the rules and their version, or why they are closed), `sync_workspace_skills` (what was installed, skipped or failed) and `prune_skills` (what was archived or kept) keep their text answer unchanged and add the data beside it.
- Every way a call can end without its normal answer is structured too, in the tool's own schema and flagged `isError`: invalid arguments, an unknown skill, a license the website refuses, a refused confirmation. A script reads the reason in `message` instead of an empty result. The 2024-11-05 era answers as before.

### Fixed

- A failed call of a JSON tool (`success: false`, flagged `isError`) carries its answer in `structuredContent` too, in the MCP 2026-07-28 era, as a success does. A code-mode client hands a script the `structuredContent`, so a script calling `install_skill` read an empty result instead of the failure and its message (seen with Claude Code 2.1.340 in Code Mode).
- When the user refuses a confirmation (decline, cancel, or the box left unticked), `install_skill` and `quick_check` answer in their own schema, flagged `isError`: a failed install with the refusal as `message`, or `quick_check`'s preview report (nothing read) with the refusal as `message`. The refusal was text only, so a code-mode script read an empty result. `sync_workspace_skills` and `prune_skills` do the same (see Added).
- A refusal says which answer the user gave in which form: "Decline", closed without answering, or submitted without ticking "Allow", and that the form came from this server apart from the chat. "The user did not allow" alone led a model, told by the same user to run the tool, to blame a setting instead.

### Changed

- A `prune_skills` answer with `success: false` is flagged `isError`, as `install_skill`'s is.
- The tools' input and output schemas are a contract within a major version, written down in `docs/reference.md`: a minor or patch release may add an optional parameter, an answer field or a tool, and never removes a field, adds a value to an answer's enum or makes a parameter required. A test compares every build with the recorded 4.x contract.

## 4.0.0 - 2026-12-08

### Added

- The skills catalog is the one the website exports from its manifests (`/mcp/skills-catalog.json`, written by the skills repository's `export-mcp-catalog.php`), no longer interim data: 26 skills, with `qa-css` 1.0.0 (free) added and 16 skills at their published versions (`qa-core` 1.11.0, CRA, IAM/SSO, health data and PCI DSS 2.0.0, among others). The versions pinned before stay accepted, with a notice naming the current one. The e2e scenario WEB-02 checks that the website's export is byte for byte the catalog the package ships.
- Update notices. The server never asks for its own updates, so it says so from what it holds: a seat file may carry release hints the website signed (`server_latest`, `server_minimum`), and a build more than 90 days old says a newer version is probably available. `get_version` gives `releasedOn` and, when an update is due, `updateAdvice` with the exact commands (`npx -y @illicomedia/skills-mcp-server@^<major>`, `npm install -g ...@^<major>`); `verify_license` gives the advice too, and an old build says so in its startup line on stderr. Below the signed minimum the advice is a security notice, and it comes first. A hint never locks anything.
- Seat licenses (license format 2, `schemas/qa-license-v2.schema.json`): an organization's seated member holds a personal seat file with opaque ids only (license, organization, team, seat), no name, email or device data. It unlocks its tier while it is current by this computer's clock: from `issued_at` (5 minutes of clock tolerance) to `valid_until`, at most 92 days. Outside that window it falls back to the free tier with a message saying how to renew; a format 2 file keeps no retention of past builds. Format 1 files keep working exactly as before. `verify_license` reports `seatId`, `validUntil` and the new status `SEAT_INACTIVE`, and a seat's organization id as `customer`. A license file named by path gives its reason only once its signature verified: an unverified file's content is never shown back.
- MCP 2026-07-28, beside the 2024-11-05 handshake: one server serves both eras, in one process, in any order. A request whose `_meta` carries `io.modelcontextprotocol/protocolVersion` or `io.modelcontextprotocol/clientCapabilities`, or `server/discover`, is served statelessly from that request alone; `initialize` keeps the legacy behaviour, so today's clients work unchanged.
  - `server/discover` answers the modern revisions, the capabilities and the server identity, with a one-hour public cache hint (as `tools/list` does).
  - Every modern result carries `resultType: "complete"` and `_meta["io.modelcontextprotocol/serverInfo"]`.
  - A modern request missing a required `_meta` field is `-32602`; an unsupported revision is `-32022` with `data: { supported, requested }`. A legacy revision is reached through `initialize` only.
  - In the modern era, arguments that fail a tool's input schema are a result flagged `isError`, as the revision says; `ping` and `notifications/initialized` do not exist.
  - Modern `tools/list` gives each tool a `title` and behaviour `annotations`: the read-only tools say so (`list_skills`, `get_skill_rules`, `verify_license`, `get_version`, each checked to leave the project byte for byte unchanged), the writing tools are destructive (they overwrite skill files or archive them), and no tool reaches an open world (the license status check talks to one fixed service). `quick_check` writes nothing but reads any folder it is given, so it gets no read-only hint: a client still asks before running it. The legacy `tools/list` is unchanged.
  - The tools that answer JSON (`get_version`, `verify_license`, `install_skill`, `quick_check`) advertise an `outputSchema` to modern clients and answer them with `structuredContent`, the same object as the text block, which stays for clients that read text. The schemas are open, so a client that cached `tools/list` keeps working when a later release adds a field. A result flagged `isError` and every legacy answer carry no `structuredContent`.
  - Writes are confirmed by the user, not the model. When a modern client declares form elicitation, `confirm: true` on `install_skill`, `sync_workspace_skills`, `prune_skills` or `quick_check` makes the server answer `input_required` with one yes/no form that says what will change and where (names JSON-quoted, the path and skill ids checked first). Only the user's "accept" with the box ticked runs the work; decline, cancel or an unticked box change nothing. A malformed answer is `-32602`; a retry without the answer is asked again. A client without form elicitation keeps `confirm: true` as the confirmation, as legacy clients do.
  - `set_license_key` is legacy-only: a modern request keeps no session. It uses the configured license, the license file, or `license_key` on that call, which serves that call only.

### Breaking

- A Pro or Enterprise license is confirmed with the website on every call that runs under it (decisions D42, D43): one HTTPS `POST` to `https://www.illicomedia.com/api/v1/license/status` with the license id, the seat id of a seat file, the server version and a random nonce. The answer must be signed by a dedicated status key (Ed25519) and echo the nonce and ids. `active` and `expired` keep the tier (version retention is unchanged); `suspended`, `revoked` (the key was replaced, the new file emailed to its owner) and `unknown` fall back to the free tier, saying why. Offline, on a timeout (3 s), an oversized answer (4 KiB), a redirect, a refusal or a bad signature, that call runs in the free tier: paid skills need the website, free skills never send anything. This is the server's only network code (`dist/license/status.js`, checked by the capability tests); README and SECURITY.md no longer claim zero network requests. `pnpm release` refuses a build that ships no status public key.
- Tool calls are answered in order, one at a time, since a paid call may wait for the status check.

- `get_version` gives `protocolVersion: "2026-07-28"`, the newest revision the server implements, and `supportedProtocolVersions` lists both eras (`["2026-07-28", "2024-11-05"]`).
- `tools/call` with an unknown tool name answers `-32602` with `Unknown tool: <name>`, as the MCP specification says; it was `-32601` with `Tool not found`. A `name` that is not a string, or `arguments` that are not an object (`null`, an array, a string), are `-32602` too: an array name such as `["verify_license"]` used to reach the tool of that name.
- A line that is JSON but not a JSON-RPC 2.0 request answers `-32600 Invalid Request`: `null`, a batch (an array), a number or a string, a `jsonrpc` other than `"2.0"`, a missing or empty `method`, an `id` that is neither a string nor a number, or `params` that are not an object.
- The package is a command, not a library: `package.json` declares `"exports": { "./package.json": "./package.json" }` and no `main` or `types`, and the tarball ships no type declarations. Running the server (`npx @illicomedia/skills-mcp-server`, the `fredo-qa-mcp-server` bin, or `node <package>/dist/index.js`) is unchanged; importing a module of `dist/` no longer works.

### Changed

- License discovery: when the license at `~/.config/fredo-qa/license.json` unlocks nothing (an expired seat, a damaged file), the project's `.qa-license.json` is tried next; when neither unlocks, the user file's reason is given. It used to hide a valid project file.
- Every "how to unlock a paid skill" message (`verify_license`, `get_skill_rules`, `install_skill`, `sync_workspace_skills`) names the license file first, then the `license_key` argument, and `set_license_key` only as the way of clients that use the `initialize` handshake: a `2026-07-28` client has none.
- The published `package.json` no longer lists the GitHub repository tools (`github:check`, `github:apply`, `github:audit`): they manage the repository, not the package. Maintainers run `node scripts/github-settings.mjs --check` / `--apply` and `bash scripts/github-audit.sh`. A test keeps the published manifest free of install hooks (`preinstall`, `install`, `postinstall`, `prepare`, ...): installing the package runs nothing.
- The package `author` is the owner's full name, Frédéric Charles Viallet.
- Tool answers carry no emojis: `list_skills` says `Available` or `Requires Pro license` / `Requires Enterprise license`, and the install, sync and prune reports list skill names without symbols.
- The provenance mark's token is an HMAC-SHA3-512 (key `fredo-qa-skills-provenance-v2`), no longer HMAC-SHA256: a copy installed by 4.0.0 carries a different token than one installed by 3.x on the same day.
- Internal modules are reorganized: one module per concern, under a stricter lint.
- The published `package.json` holds only what users and the registries read: the build scripts, the dev tools (`devDependencies`) and the package manager pin stay in the repository. A pnpm hook (`beforePacking` in `.pnpmfile.cjs`) keeps an allowlist of fields; a test fails on any `package.json` field that is neither published nor kept back, and the release rehearsal packs the same manifest.

### Fixed

- A tool that refuses (`install_skill` or `prune_skills` answering `success: false`, such as a paid skill without a license or a skill matching no published version) is now a result flagged `isError`, in both eras, so the agent sees the call failed. It answers with its text block only: the revision leaves `structuredContent` with `isError` unspecified.
- `quick_check` reads a Makefile's targets and a `package.json`'s scripts as what they are. A variable assignment (`qa_dir := build`), a recipe line, a comment or a longer name (`pytest:`) no longer counts as a `qa` or `test` target, and a script with no command (`"test": true`, `"test": ""`) no longer counts as a script.
- `quick_check` fails the exception register check when it cannot check it: a `.qa-exceptions.yaml` that is not a readable file of at most 1 MiB, or an expiration date that is no real day (`2026-02-30`), is a blocker, like an expired entry. Both used to pass as "all declared expiration dates are active".
- `quick_check` no longer credits a project with files that are not its own. Outside a git repository, it looked for parent-folder files (`AGENTS.md`, `LICENSE`, CI files, `.gitignore`, lockfiles) up to the filesystem root, so a project under a home folder or `/tmp` could pass a check with someone else's file, and the audit read outside the folder it was given. Now the search stops at the repository root, and a project outside any repository is audited on its own files only.
- A skill's `LICENSE` is never taken from the user's own project. When a skill's own `LICENSE` was missing, `install_skill` used the project's root `LICENSE` instead of the server's text, so in an MIT project a paid skill was installed with "MIT License" above its commercial activation block: a false notice of the skill's terms (B8).
- A skill's `LICENSE` is looked for in its own tier only: `skills/<tier>/<id>/`, the tier's `skills/<tier>/LICENSE` for a paid skill, and `skills/<id>/`. A paid skill could take an MIT text placed under `skills/free/<id>/`, and a free skill the commercial text of `skills/pro/` (B9).
- `get_skill_rules` serving an installed paid skill gave two watermark lines, the one written at install and the current one, so an answer could carry two license ids. It now replaces the installed line with the current one (B10).

### Maintainers (not in the published package)

- `pnpm release` refuses to cut a release while a dependency has a newer version that pnpm allows (at least 7 days old), and `pnpm release` without an action warns about it. pnpm decides, on a throwaway copy of the files it reads (`pnpm update --latest --lockfile-only`: registry metadata only, nothing installed, the repository never touched). A check that cannot run (offline, a registry error, no lockfile, or no answer within 120 s) refuses the release too.
- Both protocol eras are tested end to end: one stdio process of the built server serves a dual-era client's probe, modern requests and a legacy handshake, interleaved, and writes nothing but JSON-RPC on stdout. The release smoke test checks the modern revision too, on the packed tarball, whenever the build claims it in `get_version`. The end-to-end tests share one stdio client (`tests/helpers/stdio-client.ts`).
- Dev tools at their newest versions at least 7 days old (`pnpm update --latest`): Biome 2.6.9, jscpd 5.4.3, knip 6.48.0, pnpm 12.23.0 (pinned by hash).
- The type declarations of the release scripts list every export again: 14 had drifted out of four `.d.mts` files (B12). A test now fails on any runtime export a declaration file misses.
- `pnpm run lint` builds first, like the other gates: the linter checks that every module a test imports from `dist/` exists, which a clean checkout (CI) has not built yet.
- Lint at its strictest: every stable Biome rule at error severity and its default options (`biome.jsonc`), including the 147 rules whose own default is "info", which `--error-on-warnings` lets through. Each exception is listed with why it cannot apply here, and every line-level exception gives its reason. `.pnpmfile.cjs` is linted too. The functions over the default complexity limit are split into named steps (license parsing and loading, `.gitignore` matching, the skill `LICENSE` lookup, the scripts' argument parsing), each checked by deliberate bugs the tests catch. Three behaviours no test covered now are: an unreadable or empty skill `LICENSE` is skipped, and the activation block's placeholders.
- The audit's file and folder rules are data, in one normalized format (sorted lists of relative paths). Each stack has a folder, `src/audit/languages/<stack>/`, holding its markers (`markers.ts`) next to its checks (`rule.ts`); the project-wide markers (agent, web, governance, security and CI files) are in `src/audit/project-markers.ts`. Each marker is a `ProjectMarker` that tells whether a project holds it, so the checks name a marker and spell no path out; a test fails on a marker built anywhere else. A test pins the SHA3-512 of all markers data, so a rule change is always a deliberate commit. The audit reports exactly what it did before; five behaviours no test covered now are (a monorepo's root files, a bundler config without a static root, the `www/` and nested web folders, no advice for a passed check, no lockfile advice without a manifest).
- Classes where they serve better, after a file-by-file review: writes go through a `ProjectRoot`, which can only be built from a validated project folder, and a prune is a `PrunePlan` object. The rest stays functions where those read better (pure helpers, data, the language rules' strategy objects). The review also found three behaviours no test covered, tested now: a skill both archived and retained, the polyglot QA-gates fallback, and a secondary stack that fails too.
- Tests sit next to what they test: `tests/<area>/<module>.test.ts` for the server, `tests/scripts/...` mirroring `scripts/`, and the workflow and packaging policy checks in `tests/ci/`. No test file is over 300 lines, and each is named after the module, MCP tool, policy or scenario it tests (`tests/README.md`; a test enforces it). Moving them changed no test: the bodies were compared one by one.
- Maintainer scripts: one folder per tool (`scripts/release/`, `scripts/github-settings/`) and the shared helpers in `scripts/lib/`. The release's catch-all `shared.mjs` is split by content: `release/context.mjs`, `release/registry.mjs`, `lib/approve.mjs`, `lib/poll.mjs`.

## 3.2.1 - 2026-11-12

### Security

- Installed paid skills and `get_skill_rules` answers no longer carry the licensee's name. Their provenance watermark now gives the license id (`License=<id>`; it was `Licensee=<name>`). These files are committed by projects and sent to AI providers, and the name could be the buyer's email. The watermark writes only letters, digits, `-`, `_` and `/`.

### Maintainers (not in the published package)

- Maintainer scripts: `--help` / `-h` on `pnpm release`, `github:check` / `github:apply`, `check:clean`, `test:coverage` and `scripts/github-audit.sh`. Each prints its usage, options and process, then exits without doing anything else, whatever else is on the command line. A wrong option now points to `--help`.
- `pnpm release` without an action or `--bump` shows a read-only status (versions on npm, pending commits and changelog notes, the next command) followed by the help. Cutting a release always needs an explicit `--bump`.
- `pnpm release --undeprecate <version>`: lifts a deprecation (checked, confirmed), the first step of an emergency rollback since `--promote` refuses a deprecated version. The release runbook now explains deprecating a version and the emergency rollback step by step.
- Dependencies: pnpm installs only versions published at least 7 days ago (`minimumReleaseAge`), so a hijacked release cannot reach the release job the day it is published. pnpm enforces it on every install, CI's frozen installs included, so the dev tools move to their newest versions at least 7 days old: Biome 2.6.5, jscpd 5.4.2, knip 6.44.1 (which brings `zod`).
- pnpm 12.18.0 (pinned by hash). The WebAssembly fallback of knip's resolver is no longer installed, which removes 7 packages from the lockfile (`tslib`, `@emnapi/*`, `@napi-rs/wasm-runtime`, ...).
- Release tooling: the MCP Registry publisher is pinned to `mcp-publisher` 1.8.9 (Sigstore-verified; 1.8.8 updated its `go-jose` dependency), and the Scorecard workflow uses `github/codeql-action/upload-sarif` 4.39.3.
- Tests and fixtures use fictitious people only.

## 3.2.0 - 2026-11-11

### Added

- Preflight audit (`quick_check`): a warning when a project holds `.qa-license.json` and `.gitignore` does not ignore it. Committing the file shares the signed license with everyone who can read the repository. Projects without the file see no new check.
- `get_skill_rules`: optional `project_path`, so the skill is read from the project instead of the server's working directory (many MCP clients start the server elsewhere).
- `get_version`: `supportedProtocolVersions` lists the MCP revisions the server implements. `initialize` answers the client's requested revision when it is supported, the latest supported one otherwise (still `2024-11-05` only).
- `set_license_key`: the answer carries `sessionUpdated`.
- `get_version`: `helpUrl`, the website to visit in case of a problem (`https://www.illicomedia.com/qa-skills/`).

### Changed

- Preflight audit (`quick_check`): the `.env`, private-key and license-file checks read `.gitignore` the way git does (verified case by case against `git check-ignore`). A rule git does not apply no longer counts, so a project can move from `ready` to `needs_attention`; rules with globs or folders that were missed before now count. Each private-key file found must itself be ignored.
- Project paths: a path inside a system directory is refused, not only the directory itself (`/etc/ssh`, `/usr/bin`, `/lib`, `/var/run`, `C:\Windows\System32`, WSL mounts such as `/mnt/c/Windows`, macOS `/System` and `/Library`), and more credential stores are refused (`~/.config/gcloud`, `~/.config/gh`, `~/.password-store`, `~/.oci`, `~/Library/Keychains`). `/usr/local/src` or `/root/project` stay usable.
- `get_skill_rules` with an unknown skill id answers "Unknown skill" instead of presenting it as a paid skill.
- The decision record and the design strategy are no longer part of this repository; public files refer to decisions by number.
- README: configuration for GitHub Copilot and VS Code, Windsurf (now Devin Desktop) and Cline, checked against their documentation.

### Fixed

- Security: the 1 MB request limit is enforced while the request streams in, in bytes. It was checked after the whole line had been buffered, and in characters, so one huge line could exhaust memory.
- Security: a license path must be a regular file and is read with a hard 64 KB cap, also when the license is passed as JSON text. A path such as `/dev/zero` made the server read until it ran out of memory, and a named pipe blocked it (also when swapped in between the check and the read).
- Security: license errors no longer repeat what the file contains. `set_license_key` and `verify_license` accept any path, and the messages named unknown fields and the key id of that file.
- Security: a license given with a tool call replaces the session license only when it verifies, and never through `verify_license`. A mistyped key silently dropped a valid session to the free tier.
- Security: a license path passed to `set_license_key`, `verify_license` or a `license_key` argument gets the same answer for every failure, so the tools no longer tell whether a file exists, is a folder or a device, or is JSON. Inline JSON and the fixed locations keep the detailed reason.
- Security: project files the server reads (`.gitignore`, `package.json`, `AGENTS.md`, `Makefile`, `SKILL.md`, `LICENSE`, ...) must be regular files of at most 1 MiB. A named pipe under one of those names hung the server, and a link to `/dev/zero` or a huge file exhausted its memory; such files now count as missing, so the checks fail closed.
- A license file saved with a UTF-8 byte order mark (Windows PowerShell 5.1, older Notepad) is accepted.
- An empty or whitespace-only `SKILL.md` (a failed download) is refused by `install_skill` and `get_skill_rules` instead of being installed as a success.
- Coverage CLI: route `test:coverage` through `scripts/run-coverage.mjs` so `--test-isolation=none` is never passed on Node 22 (CI#31 `bad option` regression guard); opt-in only via `FREDO_TEST_ISOLATION_NONE=1` on Node 24+.

## 3.1.0 - 2026-11-06

### Added

- Preflight audit (`quick_check`): report `stack` (detected languages, web vs non-web, forge) and `summary.ok` / `summary.attention` so agents list passing checks as well as failures, not only remediation recommendations.

### Fixed

- Preflight audit (`quick_check`): stop treating a bare `dist/` or `public/` directory as a website. Node CLI/MCP/library packages with compile output no longer fail for missing `public/.well-known/security.txt` when `SECURITY.md` is present; RFC 9116 `security.txt` remains required only for detected HTTP/HTTPS web origins (document root, web frameworks, Vite/Webpack static sites, nested `website|apps/web|client` packages).
- Skill detection: select `qa-mcp` from MCP Registry signals (`package.json` `mcpName`, `server.json`) or `@modelcontextprotocol/*` dependencies, not a bare `modelcontextprotocol` substring in `package.json`.
- Test coverage gate: emit without `useDefineForClassFields` so V8 does not count empty `<instance_members_initializer>` functions that process-isolated coverage could leave as false gaps.

## 3.0.1 - 2026-11-05

### Changed

- Support policy: only the latest major version is supported. 1.x and 2.x are end of life and are deprecated on npm, pointing to `^3.0.0`. This withdraws the six months of security fixes announced for 2.x with 3.0.0, so that every user runs the hardened code.

### Fixed

- Security: strict validation of the `confirm` boolean parameter and runtime schema types in `validateToolParams`. Passing non-boolean values (such as string `"false"` or number `0`) no longer coerces to `true`, preventing dry-run confirmation bypass.
- Security: `validateSafeProjectPath` resolves the canonical realpath to prevent symlink traversal to root and sensitive credential directories (`~/.ssh`, `~/.aws`, etc.).
- Security: release preparation automatically stamps `SERVER_RELEASE_DATE` in `src/license/keys.ts` with the release date, and a continuous policy test enforces that `SERVER_RELEASE_DATE` matches `CHANGELOG.md` to prevent license version retention bypass.
- Cleaned up private repository deployment script references in skill detection heuristics.

## 3.0.0 - 2026-11-04

**Why 3.0:** a supply-chain hardening release. The server now reads no environment variable and all
file access goes through one audited module. Only setups that point at a license with
`FREDO_QA_LICENSE_FILE` need a one-minute change (below); everything else works as in 2.0.x, which
keeps receiving security and critical fixes for 6 months.

### Breaking

- The server reads no environment variable. `FREDO_QA_LICENSE_FILE` is ignored: place the license at `~/.config/fredo-qa/license.json` or the project's `.qa-license.json`, or load it with `set_license_key`. Only setups that used the variable are affected.

### Changed

- Uninstall guide: a notice about QA files an AI agent may have created (`scripts/qa.sh`, `scripts/qa/<profile>.d/`), from server versions before 1.4.5 or the `qa-core` skill's optional template, and how to check whether anything still uses them before removing them.
- All file access goes through one audited module (`security/path-guard`). Every write checks its target against the project root before acting, including skill archiving, which previously relied on the caller's checks. Nothing changes for normal use.

## 2.0.2 - 2026-11-03

### Changed

- The server reads exactly one environment variable, `FREDO_QA_LICENSE_FILE`, by name; it no longer reads the whole environment. A test enforces it on the built package, along with no network and no child processes.
- The package contains only four links, shown to people and never fetched; a test rejects any other URL.

### Removed

- `FREDO_QA_API_URL`: it configured an API address the server never called. Nothing changes for users.

## 2.0.1 - 2026-11-03

### Fixed

- First published 2.x release. 2.0.0 was tagged but never reached npm: the release workflow passed the tarball to `npm stage publish` as `release/<file>.tgz`, which npm reads as a GitHub repository. It now passes an absolute path, and CI dry-runs that exact command on every push. Upgrading from 1.x: see the 2.0.0 notes below (Node.js 22, 24 or 26+ required).

## 2.0.0 - 2026-11-03

Not published to npm (see 2.0.1).


### Breaking

- Requires Node.js 22, 24 or 26+ (`^22.0.0 || ^24.0.0 || >=26.0.0`). The server refuses to start on Node.js lines without security fixes (18, 20 and odd-numbered lines), because it reads your codebase. Upgrade Node.js, or point your MCP client's `command` at a supported `node` binary.

### Changed

- Releases are staged on npm by GitHub Actions through npm Trusted Publishing, with provenance attestations, only after the full CI passes on the release tag; a maintainer approves each version with 2FA before it goes public under `next`, and `latest` moves only after the published version is verified.
- The release script no longer deprecates older versions automatically.

## 1.4.7 - 2026-11-02

### Changed

- Transitioned repository governance to official organization repository `github.com/illicomedia/skills-mcp-server`.
- Enhanced release automation script with automated Git release tagging and changelog summary extraction.
- Added comprehensive operational publishing documentation in `docs/operations/mcp-publish-process.md`.

## 1.4.6 - 2026-11-02

### Changed

- Updated `qa-rust` catalog metadata to v1.3.0 (`forbid(unsafe_code)`, Clippy panic-restriction and `# Errors` doc-contract lints, pure domain/parser architectural boundary isolation, and adversarial input complexity bounds).
- Refined `README.md` prompt examples to emphasize deterministic engineering contract enforcement and `qa-core` evidence verification over generic LLM advice.

## 1.4.5 - 2026-11-02

### Added

- Vibe coding documentation: added natural language prompting examples for all core tools and developer intents in `README.md`.
- Safety and transport documentation: clarified the `stdio` architecture (zero open ports, kernel pipe containment, automatic lifecycle termination) and why running `npx` directly in an interactive shell pauses waiting for JSON-RPC input.

### Changed

- Preflight audit (`quick_check`): codified native toolchain recognition (`cargo`, `pytest`, `npm test`, `go test`, `make`) as first-class citizens, guaranteeing zero unsolicited wrapper scripts (`scripts/qa.sh`).

## 1.4.4 - 2026-11-02

### Changed

- The commercial license text now matches the terms of sale, which prevail: client work is allowed and termination for breach is what ends the license.
- Preflight audit (`quick_check`): treat missing `AGENTS.md` as advisory info for human-only workflows, recognize local QA runners (`scripts/qa.sh`, `Makefile`, git hooks) and multi-forge CI definitions (GitLab, Forgejo, Bitbucket, Azure, Woodpecker, Jenkins), decouple advisory checks from readiness status, and provide forge-tailored recommendations.

## 1.4.3 - 2026-11-01

### Fixed

- The published package no longer declares the repository's pnpm-only rule, which could stop `npm` and `npx` with `EBADDEVENGINES`.

## 1.4.2 - 2026-11-01

Internal quality release: behaviour is unchanged for users, and the server still makes no API calls.

### Changed

- The API endpoint defaults to `/api/v1`, and `FREDO_QA_API_URL` must be HTTPS.
- Source reorganized, with 100% test coverage enforced.
- Releases now go through the `next` tag before reaching `latest`.

## 1.4.1 - 2026-10-30

### Changed

- The commercial license text no longer limits use to "seats bought".

## 1.4.0 - 2026-10-26

### Added

- `prune_skills` tool, with safe archiving.

Earlier versions are not recorded here.
