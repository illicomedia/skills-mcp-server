// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * The release context, through which every release step runs git and npm (its type, ReleaseContext,
 * is in context.d.mts), and the branch releases are cut from.
 */

export const RELEASE_BRANCH = 'main';

export function git(ctx, ...args) {
  return ctx.sh('git', args);
}

export function npm(ctx, ...args) {
  return ctx.sh('npm', args);
}
