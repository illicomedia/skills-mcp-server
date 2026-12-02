#!/usr/bin/env node

/**
 * Release command line of @illicomedia/skills-mcp-server. See docs/operations/mcp-publish-process.md.
 *
 * CI publishes (release.yml on a v* tag, npm Trusted Publishing, under `next`). This command
 * prepares releases and moves `latest`; it never publishes, never unpublishes, and never
 * deprecates in bulk. Steps that change shared state ask first, and fail closed without a
 * terminal unless --yes is given.
 *
 * Usage: pnpm release --help (the text lives in scripts/cli-help.mjs).
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { RELEASE_HELP, wantsHelp } from './lib/cli-help.mjs';
import { CYAN, GREEN, RED, YELLOW } from './lib/console-colors.mjs';
import { NOT_FOUND } from './lib/http-status.mjs';
import { parseReleaseArgs } from './release/args.mjs';
import { extractChangelogSection } from './release/changelog.mjs';
import { expectRefusal, githubRelease, rehearse, smoke, stage } from './release/ci.mjs';
import { publishListing } from './release/listing.mjs';
import { approveStaged, deprecate, promote, ship, undeprecate } from './release/npm-steps.mjs';
import { prepare } from './release/prepare.mjs';
import { expectServerRefusal, smokeTestServer } from './release/smoke-client.mjs';
import { status } from './release/status.mjs';
import { ciTagOutputs } from './release/versions.mjs';

/** A yes, in English or French. */
const YES = /^(?:y|yes|o|oui)$/iu;

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const color = (code, symbol) => (msg) =>
  console.error(`\x1b[${code}m[release]\x1b[0m ${symbol} ${msg}`);

/** Milliseconds in a second, to state a timeout in seconds. */
const MS_PER_SECOND = 1000;

/** Runs a command without a shell (arguments are never re-parsed); throws on a non-zero exit. */
function sh(
  command,
  args,
  { cwd = PKG_DIR, interactive = false, withStderr = false, timeoutMs } = {},
) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: interactive ? 'inherit' : 'pipe',
    shell: process.platform === 'win32',
    timeout: timeoutMs,
  });
  if (result.error?.code === 'ETIMEDOUT') {
    throw new Error(
      `${command} ${args.join(' ')} did not finish within ${timeoutMs / MS_PER_SECOND} s`,
    );
  }
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    const detail = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim();
    throw new Error(`${command} ${args.join(' ')} failed (exit ${result.status})\n${detail}`);
  }
  return (
    withStderr ? `${result.stdout ?? ''}${result.stderr ?? ''}` : (result.stdout ?? '')
  ).trim();
}

async function confirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = (await rl.question(`\x1b[33m[release]\x1b[0m ? ${question} [y/N] `)).trim();
    return YES.test(answer);
  } finally {
    rl.close();
  }
}

/** The installed package's bin entry, started through node so it works the same on every OS. */
function installedEntry(installDir) {
  const pkg = JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf8'));
  const installed = join(installDir, 'node_modules', ...pkg.name.split('/'));
  const { bin } = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'));
  return join(installed, Object.values(bin)[0]);
}

function smokeServer(installDir, version) {
  return smokeTestServer(process.execPath, version, undefined, [installedEntry(installDir)]);
}

function refusingServer(installDir) {
  return expectServerRefusal(process.execPath, undefined, [installedEntry(installDir)]);
}

/** Reads a public GitHub API answer (a GITHUB_TOKEN in the environment raises the rate limit). */
async function fetchJson(url) {
  const headers = {
    accept: 'application/vnd.github+json',
    'user-agent': 'skills-mcp-server-release',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  let response;
  try {
    response = await fetch(url, { headers });
  } catch (error) {
    const cause = error.cause?.code ?? error.cause?.message ?? error.message;
    throw new Error(`Could not reach ${new URL(url).host}: ${cause}`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.json();
}

/** SHA-1 of a downloaded file (the GitHub Release tarball), or null when it is not there yet. */
async function downloadSha1(url) {
  const response = await fetch(url, { redirect: 'follow' });
  if (response.status === NOT_FOUND) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not download ${url}: ${response.status}`);
  }
  return createHash('sha1')
    .update(Buffer.from(await response.arrayBuffer()))
    .digest('hex');
}

const ctx = {
  pkgDir: PKG_DIR,
  fetchJson,
  downloadSha1,
  interactive: Boolean(process.stdin.isTTY),
  sh,
  confirm,
  smokeServer,
  refusingServer,
  sleep,
  log: color(CYAN, 'i'),
  ok: color(GREEN, '✔'),
  warn: color(YELLOW, '!'),
  join,
  resolve,
  readFile: (path) => readFileSync(path, 'utf8'),
  writeFile: (path, text) => writeFileSync(path, text, 'utf8'),
  listDir: (path) => readdirSync(path),
  copy: (from, to) => cpSync(from, to, { recursive: true }),
  /** The GitHub job summary when running in Actions, the log otherwise. */
  summary: (markdown) =>
    process.env.GITHUB_STEP_SUMMARY
      ? appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
      : console.error(markdown),
  env: {
    GITHUB_RUN_ID: process.env.GITHUB_RUN_ID,
    GITHUB_RUN_ATTEMPT: process.env.GITHUB_RUN_ATTEMPT,
  },
  makeTempDir: () => mkdtempSync(join(tmpdir(), 'fqa-release-')),
  removeDir: (path) => rmSync(path, { recursive: true, force: true }),
  today: () => new Date().toISOString().slice(0, 10),
};

/** The release action of the command line; a wrong one ends here, pointing to --help. */
function readOptions(argv) {
  try {
    return parseReleaseArgs(argv);
  } catch (err) {
    color(RED, '✖')(`${err.message} (run "pnpm release --help" for usage)`);
    return process.exit(1);
  }
}

/** Each `pnpm release` action, run with package.json and the parsed options; none is prepare. */
const RUNNERS = new Map([
  [
    'check-tag',
    (pkg, options) => {
      // stdout is the GitHub step output (ref, name, version); the log goes to stderr.
      process.stdout.write(ciTagOutputs(options.tag, pkg));
      ctx.ok(`Tag ${options.tag} matches package.json.`);
    },
  ],
  ['expect-refusal', (pkg, options) => expectRefusal(ctx, pkg, options)],
  ['stage', (pkg, options) => stage(ctx, pkg, options)],
  ['rehearse', (pkg, options) => rehearse(ctx, pkg, options)],
  ['github-release', (pkg, options) => githubRelease(ctx, pkg, options)],
  [
    'release-notes',
    (_pkg, options) =>
      process.stdout.write(
        `${extractChangelogSection(ctx.readFile(join(PKG_DIR, 'CHANGELOG.md')), options.version)}\n`,
      ),
  ],
  ['smoke', (pkg, options) => smoke(ctx, pkg, options)],
  ['approve', (pkg, options) => approveStaged(ctx, pkg, options)],
  ['promote', (pkg, options) => promote(ctx, pkg, options)],
  [
    'publish-listing',
    (pkg, options) => publishListing(ctx, pkg, { ...options, version: pkg.version }),
  ],
  ['deprecate', (pkg, options) => deprecate(ctx, pkg, options)],
  ['undeprecate', (pkg, options) => undeprecate(ctx, pkg, options)],
  ['ship', (pkg, options) => ship(ctx, pkg, options)],
  [
    'status',
    (pkg) => {
      status(ctx, pkg);
      process.stdout.write(`\n${RELEASE_HELP}`);
    },
  ],
]);

async function main() {
  const argv = process.argv.slice(2);
  if (wantsHelp(argv)) {
    process.stdout.write(RELEASE_HELP);
    return;
  }
  const options = readOptions(argv);
  const pkg = JSON.parse(ctx.readFile(join(PKG_DIR, 'package.json')));
  const run = RUNNERS.get(options.action) ?? ((_pkg, opts) => prepare(ctx, _pkg, opts));
  await run(pkg, options);
}

main().catch((err) => {
  color(RED, '✖')(`Release failed: ${err.message}`);
  process.exit(1);
});
