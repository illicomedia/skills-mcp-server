// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** What the npm registry says: the package's versions and tags, deprecations, the logged-in user. */

import { parseRegistryState } from './checks.mjs';
import { npm } from './context.mjs';

const NOT_FOUND = /E404/u;

export const REGISTRY_ATTEMPTS = 30;

export const REGISTRY_WAIT_MS = 10_000;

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
