// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * Dependencies always at the newest versions pnpm allows (owner rule, roadmap R9). pnpm decides:
 * a copy of the files it reads runs `pnpm update --latest --lockfile-only` (registry metadata
 * only, nothing installed), and any change it makes is an update that is due. Its own rules apply
 * exactly: `minimumReleaseAge` to the minute, its exclusions, the `latest` tag, and indirect
 * dependencies. Reimplementing them got them wrong (B11).
 */

/** What pnpm needs to resolve the dependency tree, and what it reads when present. */
const REQUIRED_FILES = ['package.json', 'pnpm-lock.yaml'];
const OPTIONAL_FILES = ['pnpm-workspace.yaml', '.npmrc', '.pnpmfile.cjs'];
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies'];
/** A normal run takes about a second; pnpm hangs silently on an unreachable registry. */
const PNPM_TIMEOUT_MS = 120_000;

/** The direct dependencies pnpm moved between two package.json texts, as "name old -> new". */
function manifestChanges(before, after) {
  const specs = (text) => {
    const pkg = JSON.parse(text);
    return Object.assign({}, ...DEPENDENCY_FIELDS.map((field) => pkg[field] ?? {}));
  };
  const [old, now] = [specs(before), specs(after)];
  return Object.keys(now)
    .filter((name) => old[name] !== now[name])
    .map((name) => `${name} ${old[name]} -> ${now[name]}`);
}

/** The message for the maintainer, or null when pnpm changed nothing. */
function describeUpdates(before, after) {
  if (before.manifest === after.manifest && before.lockfile === after.lockfile) {
    return null;
  }
  const moves = manifestChanges(before.manifest, after.manifest);
  const lines = moves.length > 0 ? moves : ['(indirect dependencies in pnpm-lock.yaml)'];
  return `Dependencies are not at the newest versions pnpm allows:\n${lines.map((line) => `    ${line}`).join('\n')}\n  Run pnpm update --latest, review the lockfile, run the gates, commit.`;
}

/** Runs pnpm on a copy of the repository's files: the update that is due, or null. */
function pendingUpdate(ctx) {
  const work = ctx.makeTempDir();
  try {
    const present = new Set(ctx.listDir(ctx.pkgDir));
    const files = [...REQUIRED_FILES, ...OPTIONAL_FILES.filter((name) => present.has(name))];
    for (const file of files) {
      ctx.copy(ctx.join(ctx.pkgDir, file), ctx.join(work, file));
    }
    const state = (dir) => ({
      manifest: ctx.readFile(ctx.join(dir, 'package.json')),
      lockfile: ctx.readFile(ctx.join(dir, 'pnpm-lock.yaml')),
    });
    const before = state(ctx.pkgDir);
    if (typeof before.manifest !== 'string' || typeof before.lockfile !== 'string') {
      throw new Error('package.json and pnpm-lock.yaml are both needed: run pnpm install');
    }
    ctx.sh('pnpm', ['update', '--latest', '--lockfile-only'], {
      cwd: work,
      timeoutMs: PNPM_TIMEOUT_MS,
    });
    return describeUpdates(before, state(work));
  } finally {
    ctx.removeDir(work);
  }
}

/** The dependency problem to report, or null. A check that cannot run is a problem, never a pass. */
function dependencyProblem(ctx) {
  try {
    return pendingUpdate(ctx);
  } catch (error) {
    return `Could not check the dependencies with pnpm: ${error.message}`;
  }
}

export { dependencyProblem, describeUpdates, manifestChanges };
