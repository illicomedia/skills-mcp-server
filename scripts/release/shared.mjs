// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** What every release step uses: git and npm through ctx, the npm state, confirmations. */

import { parseRegistryState } from './checks.mjs';

const NOT_FOUND = /E404/u;
export const RELEASE_BRANCH = 'main';

export const REGISTRY_ATTEMPTS = 30;

export const REGISTRY_WAIT_MS = 10_000;

export function git(ctx, ...args) {
  return ctx.sh('git', args);
}

export function npm(ctx, ...args) {
  return ctx.sh('npm', args);
}

export function registryState(ctx, packageName) {
  try {
    return parseRegistryState(npm(ctx, 'view', packageName, 'versions', 'dist-tags', '--json'));
  } catch (error) {
    if (NOT_FOUND.test(error.message)) {
      return { versions: [], distTags: {} };
    }
    throw error;
  }
}

export function deprecationOf(ctx, packageName, version) {
  return npm(ctx, 'view', `${packageName}@${version}`, 'deprecated');
}

export function requireLogin(ctx) {
  try {
    ctx.ok(`Logged into npm as: ${npm(ctx, 'whoami')}`);
  } catch (error) {
    throw new Error('Not logged in to npm. Run `npm login` first.', { cause: error });
  }
}

/** A step that changes shared state: refused unless someone said yes (or passed --yes). */
export async function approve(ctx, question, { yes }) {
  if (yes) {
    return true;
  }
  if (!ctx.interactive) {
    throw new Error(`${question} Needs confirmation: run in a terminal or pass --yes.`);
  }
  return ctx.confirm(question);
}

/**
 * Runs `attempt(1)`, `attempt(2)`, ... until one answers something other than undefined, waiting
 * `waitMs` between attempts, at most `attempts` times: that answer, or undefined. Sequential on
 * purpose: each attempt waits for something outside to change (a workflow, the registry).
 */
export function poll(ctx, { attempts, waitMs }, attempt) {
  const run = async (n) => {
    const answer = await attempt(n);
    if (answer !== undefined || n >= attempts) {
      return answer;
    }
    await ctx.sleep(waitMs);
    return run(n + 1);
  };
  return run(1);
}
