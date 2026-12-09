# Fredo QA Skills: MCP Server

[![npm version](https://img.shields.io/npm/v/@illicomedia/skills-mcp-server.svg)](https://www.npmjs.com/package/@illicomedia/skills-mcp-server)
[![CI Status](https://github.com/illicomedia/skills-mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/illicomedia/skills-mcp-server/actions/workflows/ci.yml)
[![Socket Security](https://socket.dev/api/badge/npm/package/@illicomedia/skills-mcp-server)](https://socket.dev/npm/package/@illicomedia/skills-mcp-server)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/illicomedia/skills-mcp-server/badge)](https://scorecard.dev/viewer/?uri=github.com/illicomedia/skills-mcp-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](package.json)

A Model Context Protocol server that gives AI coding assistants (Claude, Cursor, Copilot, VS Code,
Windsurf, Cline, Antigravity) the [Fredo QA Skills](https://www.illicomedia.com/qa-skills/): QA
engineering standards and regulatory checklists your agent follows, plus a static preflight audit
of your repository.

- **Your agent loads the rules it must follow** (`get_skill_rules`) instead of improvising, and
  installs the skills that match your stack.
- **Nothing is written without your approval.** Writing tools only preview unless confirmed; with a
  client that supports MCP elicitation, the server asks you directly.
- **No runtime dependencies**: Node.js built-ins only. MCP `2026-07-28` and the `2024-11-05`
  handshake, over `stdio`.
- **Free skills are MIT and work offline.** Pro and Enterprise skills need a signed license,
  confirmed with our website on each paid call.

## Quick start

Requires Node.js 22, 24 or 26+ (older lines are refused, since the server reads your code).

Add the server to your client's MCP configuration:

```json
{
  "mcpServers": {
    "fredo-qa": {
      "command": "npx",
      "args": ["-y", "@illicomedia/skills-mcp-server@^4"]
    }
  }
}
```

| Client | Configuration file |
| --- | --- |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), `%APPDATA%\Claude\claude_desktop_config.json` (Windows), `~/.config/Claude/claude_desktop_config.json` (Linux) |
| Cursor | `.cursor/mcp.json` in the project, or the global Cursor settings |
| GitHub Copilot | `~/.copilot/mcp-config.json`, or `.mcp.json` at the workspace root |
| VS Code | `.vscode/mcp.json`: key `servers` instead of `mcpServers`, and add `"type": "stdio"` |
| Windsurf (Devin Desktop) | `~/.config/devin/mcp_config.json` (Windows: `%APPDATA%\devin\mcp_config.json`), or `.devin/mcp_config.json` |
| Cline | MCP Servers > Configure > Configure MCP Servers (keep `autoApprove` empty) |
| Google Antigravity | `~/.gemini/config/mcp_config.json` |

Any other client that starts a local `stdio` server works the same way. Started by hand in a
terminal, the server waits silently for JSON-RPC on stdin: that is normal, press `Ctrl+C`.

**Get the skills.** Skill files are not in this package. Download each skill from
[illicomedia.com/qa-skills/skills](https://www.illicomedia.com/qa-skills/skills) and extract the
whole folder (`SKILL.md` and its `LICENSE`) into your project, under `skills/` or
`.agents/skills/`. Only published versions are served: an edited or unknown copy is refused.

Then ask your agent, for example: *"Audit this repository"*, *"Install the QA skills for this
stack"*, *"Apply qa-security to this module"*.

## Tools

| Tool | What it does |
| --- | --- |
| `list_skills` | The catalog, with the skills your license unlocks. |
| `get_skill_rules` | The rules of a skill downloaded into the project. |
| `quick_check` | Static preflight audit: governance, secrets hygiene, test gates, lockfiles, CI, for 8 stacks. Reads the project only after confirmation. |
| `install_skill` | Installs one skill into `.agents/skills/`. Needs confirmation. |
| `sync_workspace_skills` | Installs the skills matching the detected stacks. Needs confirmation. |
| `prune_skills` | Moves unused skills to `.agents/.archive/` (never deletes). Needs confirmation. |
| `verify_license` | The license's tier, validity and version coverage. |
| `get_version` | Version, protocol revisions, and update advice for an old build. |
| `set_license_key` | Loads a license for the session (legacy clients only). |

Parameters, the protocol details and the audit's checks are in the
[reference](https://github.com/illicomedia/skills-mcp-server/blob/main/docs/reference.md).

### From scripts (code mode)

Clients with a code mode, such as Claude Code's Code Mode, let the agent call these tools from a
script it writes. There is nothing to set up: the script goes through the same MCP connection.

- Every tool declares an `outputSchema`, and every answer carries `structuredContent` that
  follows it: a success, a failure, invalid arguments or a refused confirmation. A failed call is
  flagged `isError`, and its reason is in `message`. Claude Code's Code Mode turns such a failure
  into an exception carrying that reason, so a script uses `try`/`catch`.
- `quick_check`, `install_skill`, `verify_license` and `get_version` answer the same JSON as text;
  the other tools keep their text for the chat and give the data beside it.
- Within a major version these schemas only grow: no field is removed, and no answer gains a new
  enum value.
- A script cannot approve for you: `confirm: true` still shows you the confirmation form on a
  client that supports it, as Claude Code does in both modes.
- Each paid call is confirmed with our website, as it is from a chat.

## Licenses

Pro and Enterprise skills need a signed license file (Ed25519), from your account on the website:
a **seat file** (personal, opaque ids only, valid 30 days, download a fresh one before it ends) or a
**license file** (format 1, issued before seats). Put it at `~/.config/fredo-qa/license.json`, or
`.qa-license.json` in the folder your client starts the server in (add that one to `.gitignore`).

- A license unlocks every release published up to its `updates_until` date, permanently (a seat
  file only while the seat is current).
- **Each call under a paid license is confirmed with our website** (below). A suspended or
  replaced key stops at once; offline, or if the website does not answer, that call runs in the
  free tier. Free skills never need it.
- `verify_license` tells you what your license unlocks and why.

## Security and privacy

- **The one network request**: for a call under a Pro or Enterprise license, one HTTPS `POST` to
  `https://www.illicomedia.com/api/v1/license/status` with the license id, the seat id of a seat
  file, the server version and a random nonce. The website sees your IP address; it keeps counts
  for rate limits, not a log of the checks. The answer must be signed by our status key and echo
  the nonce. 3-second timeout, no redirect, nothing cached. Never project content, file names or
  results; no telemetry.
- **Disk**: one module touches the disk. It reads project files and licenses, and writes only under
  `.agents/skills/` and `.agents/.archive/`, after confirmation. It refuses system directories,
  credential stores (`~/.ssh`, `~/.aws`, ...), paths outside the project and symlinks leading out.
- **Nothing else**: no environment variable, no child process, no open port, no background job.

Details and how to report a vulnerability:
[SECURITY.md](https://github.com/illicomedia/skills-mcp-server/blob/main/SECURITY.md).

## Versions and updates

`@^4` runs the newest 4.x each time your client starts the server; pin an exact version
(`@4.0.0`) for teams and CI. Versions follow [Semantic Versioning](https://semver.org/): only a
major version can break your setup. Only the latest major version is supported, in its newest
patch; older majors are deprecated on npm. `latest` is the stable channel; `next` is a release
under trial. The server never updates itself: `get_version`, `verify_license` and its startup line
say when a newer version is due. Changes: [CHANGELOG.md](CHANGELOG.md).

Without registry access, install a packed tarball: `npm install -g ./illicomedia-skills-mcp-server-<version>.tgz --offline`
(build it with `pnpm install && pnpm run build && pnpm pack` from a clone), then use the command
`fredo-qa-mcp-server`.

## Uninstall

1. Delete the `fredo-qa` entry from your client's MCP configuration and restart the client.
2. If installed globally: `npm uninstall -g @illicomedia/skills-mcp-server`.
3. Optionally remove what it wrote or read: `.agents/` in your projects, `.qa-license.json`,
   `.qa-exceptions.yaml`, and `~/.config/fredo-qa`.

Files your agent created while following the skills (such as `scripts/qa.sh`) are part of your
project: check what uses them before deleting them.

## License

The server and the free skills: [MIT](LICENSE). Pro and Enterprise skills: the Fredo QA Commercial
Skills License (the `LICENSE` of each skill) and the [terms of sale](https://www.illicomedia.com/terms).
Contributing: [CONTRIBUTING.md](https://github.com/illicomedia/skills-mcp-server/blob/main/CONTRIBUTING.md).
Copyright (c) 2026 Frédéric Charles Viallet.
