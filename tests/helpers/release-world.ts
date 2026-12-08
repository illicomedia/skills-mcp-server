import path from 'node:path';
import type { Pkg, ReleaseContext } from '../../scripts/release/context.mjs';
import { fakeCommands } from './release-commands.ts';
import { fakeWebAnswer } from './release-web.ts';
import { settled } from './settled.ts';

/** The fake release world shared by the release-step tests: a ReleaseContext over an in-memory repo, npm and GitHub. */

/** The repository's lockfile as a release finds it. */
const LOCKFILE = "lockfileVersion: '9.0'\n";

/** The repository's trust.ts as a release finds it: the previous build's date, and a status key. */
const TRUST_TS =
  "export const RELEASE_DATE = '2026-10-23T00:00:00Z';\n" +
  "export const STATUS_PUBLIC_KEYS = Object.freeze({ 'status-1': 'PEM' });\n";

export const NAME = '@illicomedia/skills-mcp-server';
export const PKG_DIR = '/repo';
export const CHANGELOG = '# Changelog\n\n## Unreleased\n\n- Fix.\n\n## 1.4.0 - 2026-10-26\n';

export interface World {
  branch: string;
  status: string;
  head: string;
  originHead: string;
  tags: string[];
  versions: string[];
  distTags: Record<string, string>;
  deprecated: Record<string, string>;
  registryMissing: boolean;
  registryBroken: boolean;
  loggedIn: boolean;
  failScript: string | null;
  installFailures: number;
  publishAfterPolls: number;
  smokeFails: boolean;
  interactive: boolean;
  answer: boolean;
  ci: 'green' | 'red' | 'unreachable';
  npmVersion: string;
  ghReleaseExists: boolean;
  refuses: boolean;
  publisher: string | null;
  listedVersions: string[] | null;
  npmMcpName: string;
  /** What `pnpm update --latest --lockfile-only` finds: nothing due, a move, or a failure. */
  dependencies: 'current' | 'direct' | 'indirect' | 'offline' | 'timeout';
  stage: { id: string; version: string; shasum: string; afterPolls: number } | null;
  run:
    | { status: string; conclusion: string | null; html_url: string }
    | null
    | 'unreachable'
    | 'empty';
  releaseSha1: string | null;
  approvedPublic: boolean;
  env: Record<string, string | undefined>;
}

/** A fake git + npm + pnpm + file system that records every command it is asked to run. */
export function fakeWorld(overrides: Partial<World> = {}) {
  const world: World = {
    branch: 'main',
    status: '',
    head: 'abc',
    originHead: 'abc',
    tags: [],
    versions: ['1.4.0'],
    distTags: { latest: '1.4.0' },
    deprecated: {},
    registryMissing: false,
    registryBroken: false,
    loggedIn: true,
    failScript: null,
    installFailures: 0,
    publishAfterPolls: 0,
    smokeFails: false,
    interactive: true,
    answer: true,
    ci: 'green',
    npmVersion: '11.6.0',
    ghReleaseExists: false,
    refuses: true,
    publisher: '2026/11/03 10:00:00 mcp-publisher v1.8.9 (commit: abc, built: x)',
    listedVersions: [],
    npmMcpName: 'io.github.illicomedia/skills-mcp-server',
    dependencies: 'current',
    stage: null,
    run: null,
    releaseSha1: null,
    approvedPublic: true,
    env: {},
    ...overrides,
  };
  const files = new Map<string, string>([
    [path.join(PKG_DIR, 'CHANGELOG.md'), CHANGELOG],
    [path.join(PKG_DIR, 'package.json'), JSON.stringify({ devDependencies: { knip: '6.48.0' } })],
    [path.join(PKG_DIR, 'pnpm-lock.yaml'), LOCKFILE],
    [path.join(PKG_DIR, 'src', 'license', 'trust.ts'), TRUST_TS],
  ]);
  const calls: string[] = [];
  const logs: string[] = [];
  const removed: string[] = [];
  const questions: string[] = [];
  const summaries: string[] = [];
  /** Folder listings: what `pnpm pack` / `npm pack` wrote, or what a test put there. */
  const dirs = new Map<string, string[]>();
  const run = fakeCommands(world, { files, dirs }, { name: NAME, dir: PKG_DIR });

  const ctx: ReleaseContext = {
    pkgDir: PKG_DIR,
    downloadSha1(url) {
      calls.push(`download ${url}`);
      return Promise.resolve(world.releaseSha1);
    },
    fetchJson(url) {
      calls.push(`fetch ${url}`);
      return settled(() => fakeWebAnswer(world, url));
    },
    interactive: world.interactive,
    sh(command, args, options = {}) {
      calls.push(`${command} ${args.join(' ')}${options.cwd ? ` @${options.cwd}` : ''}`);
      return run(command, args, options);
    },
    confirm(question) {
      questions.push(question);
      return Promise.resolve(world.answer);
    },
    smokeServer() {
      return world.smokeFails
        ? Promise.reject(new Error('server crashed'))
        : Promise.resolve({ tools: 9 });
    },
    refusingServer() {
      return world.refuses
        ? Promise.resolve('[FATAL] Node.js v20.20.2 is not supported')
        : Promise.reject(new Error('Expected a refusal, got exit 0'));
    },
    sleep: () => Promise.resolve(),
    log: (message) => logs.push(message),
    ok: (message) => logs.push(message),
    warn: (message) => logs.push(message),
    join: path.join,
    resolve: (file) => file,
    readFile: (file) => files.get(file) as string,
    writeFile: (file, text) => {
      files.set(file, text);
    },
    // What a test put in the folder, and the files the fake disk holds there, as a listing would.
    listDir: (dir) => [
      ...new Set([
        ...(dirs.get(dir) ?? []),
        ...[...files.keys()]
          .filter((file) => path.dirname(file) === dir)
          .map((file) => path.basename(file)),
      ]),
    ],
    copy: (from, to) => {
      calls.push(`copy ${from} ${to}`);
      const text = files.get(from);
      if (text !== undefined) {
        files.set(to, text);
      }
    },
    summary: (markdown) => {
      summaries.push(markdown);
    },
    env: world.env,
    makeTempDir: () => `/tmp/fqa-${calls.length}-${removed.length}-${dirs.size}`,
    removeDir: (dir) => {
      removed.push(dir);
    },
    today: () => '2026-11-03',
  };
  return { world, ctx, files, calls, logs, removed, questions, summaries, dirs };
}

export const PKG: Pkg = {
  name: NAME,
  version: '1.4.0',
  files: ['dist', '!dist/**/*.d.ts', 'README.md', 'CHANGELOG.md', 'LICENSE'],
  repository: { type: 'git', url: 'git+https://github.com/illicomedia/skills-mcp-server.git' },
};
