# Reference

Details behind the [README](../README.md): the protocol, each tool, the `quick_check` audit and how
a license is found. Security boundaries are in [SECURITY.md](../SECURITY.md).

## Protocol support

JSON-RPC 2.0 over `stdio`. One server process answers both MCP revisions, in any order.

| | Current revision `2026-07-28` | Legacy revision `2024-11-05` |
| --- | --- | --- |
| How a client starts | Each request carries `_meta` `io.modelcontextprotocol/protocolVersion` and `clientCapabilities`; a client may probe with `server/discover` | The `initialize` handshake |
| State between requests | None: each request stands alone | The session license of `set_license_key` |
| `tools/list` | Titles, `annotations` (`readOnlyHint`, `destructiveHint`, `openWorldHint: false`), `outputSchema` for every tool; cacheable (`ttlMs` one hour, `cacheScope: "public"`) | Names, descriptions and input schemas |
| Tool results | `resultType`, `structuredContent` for every answer, failures included, the server identity in `_meta` | Text content |
| Arguments failing a tool's schema | A tool result with `isError: true`, so the agent can correct them | Error `-32602` |
| Write confirmation | Your approval through elicitation when the client supports it; otherwise `confirm: true` | `confirm: true` |
| Protocol errors | `-32602` for a missing `_meta` field; `-32022` for an unsupported version, with `data.supported` and `data.requested` | Standard JSON-RPC errors |

In both eras an unknown tool is error `-32602` (`Unknown tool: <name>`). `ping` and
`notifications/initialized` exist in the legacy revision only. Requests are answered one at a time,
in the order received.

The input and output schemas are a contract within a major version, for clients and for scripts
that call the tools (code mode). A minor or patch release may add an optional parameter, an
answer field or a tool; it never removes or renames a field, never adds a value to an answer's
enum, and never makes a parameter required.

## Tools

| Tool | Kind | Parameters | What it does |
| --- | --- | --- | --- |
| `list_skills` | Read-only | `{ category?: string }` | The whole built-in catalog with tier and category, marking which skills your license unlocks. |
| `get_skill_rules` | Read-only | `{ skill_id: string, project_path?: string }` | The `SKILL.md` of a skill already downloaded into the project, if your license covers its tier. Fails with instructions when the file is missing. Without `project_path`, reads the server's working directory. |
| `verify_license` | Read-only | `{ license_key?: string }` | The license signature, tier, licensee (or organization), validity, version retention and, for a seat file, `seatId`, `validUntil` and the status `SEAT_INACTIVE`. |
| `get_version` | Read-only | `{}` | Package version, MCP revisions (`supportedProtocolVersions`), Node runtime, catalog size, `helpUrl`, `releasedOn`, and `updateAdvice` once the build is more than 90 days old. |
| `quick_check` | Reads the project | `{ project_path: string, confirm?: boolean }` | The preflight audit below. Without `confirm: true`, a preview of the scope only. |
| `install_skill` | Writes | `{ skill_id: string, project_path?: string, license_key?: string, confirm?: boolean }` | Copies the skill's `SKILL.md` and `LICENSE` into `.agents/skills/<id>/` (a paid skill's `LICENSE` gets the activation lines of your license). |
| `sync_workspace_skills` | Writes | `{ project_path?: string, skills?: string[], license_key?: string, confirm?: boolean }` | Detects the project's stacks and installs the matching skills. |
| `prune_skills` | Moves files | `{ project_path?: string, keep_skills?: string[], confirm?: boolean }` | Moves skills that match no stack to `.agents/.archive/` (recoverable, never deleted). |
| `set_license_key` | Session only | `{ license_key: string }` | Legacy clients only. Loads a license (path or JSON) for the session; one that does not verify leaves the session unchanged (`sessionUpdated: false`). |

### Confirmation

The reading and writing tools do nothing without `confirm: true`: they answer a preview of what
would be read or changed, and where. With a client that supports MCP elicitation (`2026-07-28`),
`confirm: true` from the agent is not enough: the server asks you, through your client, what will
change and where, and runs only when you tick "Allow" and accept. Declining, cancelling or leaving
the box unticked changes nothing. Clients without elicitation cannot ask you, so there the agent's
`confirm: true` is the confirmation. Many clients also show their own prompt before a tool runs; it
belongs to the client.

### Which skill files are served

Skills are read from the project: `skills/<id>/SKILL.md`, `skills/{free,pro,enterprise}/<id>/SKILL.md`
or `.agents/skills/<id>/SKILL.md`, each with its `LICENSE`. Each release pins the SHA3-512 of both
files for the current published version and up to two before it; both must match one version
together. An installed paid copy is compared without what `install_skill` added (the provenance line
on top, the activation lines of its `LICENSE`). The current version is served as is, an older one
with a notice naming the current one; anything else is refused without showing its content. Keep
project-specific adjustments in `.qa-exceptions.yaml`, never in the skill.

Served and installed paid skills start with a provenance comment giving the license id (and the
seat id of a seat file) and the skill, never a name or an email. It traces where a copy came from;
anyone can delete it.

## `quick_check`

A static audit of file names, the directory structure and a few configuration files. It runs no
subprocess, compiles nothing and makes no network request.

Domains:

1. **Governance**: `AGENTS.md`, a `LICENSE` file, `.qa-exceptions.yaml` (with expiry dates).
2. **Secrets**: `.gitignore` covers `.env` files and private keys; private-key files in the project
   (`id_rsa`, `id_ed25519`, `*.pem`, `*.key`, `*.p12`, up to 2 folder levels); `SECURITY.md`,
   `.well-known/security.txt` (RFC 9116); a project `.qa-license.json` that `.gitignore` misses.
3. **Quality gates**: a test command or runner for the detected stack (for Node.js also `qa:starter`
   and `qa:standard` scripts).
4. **Supply chain**: a lockfile for the stack (`pnpm-lock.yaml`, `package-lock.json`, `Cargo.lock`,
   `go.sum`, `poetry.lock`, ...). It does not read SBOMs or verify dependencies.
5. **CI**: GitHub Actions, GitLab CI, Forgejo/Gitea, Bitbucket, Azure DevOps, CircleCI, Jenkins,
   Drone, Woodpecker, Cirrus, Travis.

Stacks (project files, not installed tools): Node.js/TypeScript, Rust, Go, Python, Java, C/C++, PHP,
Shell, and a generic fallback (`Makefile` test targets, `scripts/test.sh`). Native commands
(`npm test`, `cargo test`, `pytest`, `go test`, `make test`, `mvn test`) count as QA; the server never
creates wrapper scripts.

## Where a license is found

1. A license passed with the call: the `license_key` argument of `install_skill`,
   `sync_workspace_skills`, `get_skill_rules` or `verify_license`, for that call. Legacy clients also
   keep a session license: one loaded with `set_license_key`, or a `license_key` that verifies on
   `install_skill`, `sync_workspace_skills` or `get_skill_rules`. `verify_license` never changes it.
   A `2026-07-28` request never stores or reads a session license.
2. `~/.config/fredo-qa/license.json`.
3. `.qa-license.json` in the server's working directory (the folder your client starts it in; a
   tool's `project_path` does not change it). Add it to `.gitignore`.

If the file at step 2 exists, step 3 is not read, even when the step 2 file is invalid. The server
reads no environment variable: `FREDO_QA_LICENSE_FILE` from 2.x is ignored since 3.0.

A format 1 license unlocks every release published up to its `updates_until`, permanently. A seat
file (format 2) also covers releases up to its `updates_until`, but only while the seat is current
(`issued_at` to `valid_until`, by this computer's clock); afterwards the server runs in free mode
until you download a fresh seat file.

## Upgrading from scripts created by older versions

Versions before 1.4.5 reported a missing `scripts/qa.sh`, which could lead an agent to create one,
and the `qa-core` skill describes such a wrapper as an optional template. If you remove the server,
check whether anything still uses them before deleting:

```bash
git log --diff-filter=A --format='%h %ad %an  %s' --date=short -- scripts/qa.sh scripts/qa
grep -rn "scripts/qa" .github .gitlab-ci.yml Makefile justfile package.json .githooks 2>/dev/null
```
