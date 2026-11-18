// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
import type { ReleaseContext } from './context.mjs';

/** How many times the registry is polled before giving up. */
export const REGISTRY_ATTEMPTS: number;
/** How long to wait between registry polls, in milliseconds. */
export const REGISTRY_WAIT_MS: number;
/** The published versions and dist-tags; none when the package does not exist yet. */
export function registryState(
  ctx: ReleaseContext,
  packageName: string,
): { versions: string[]; distTags: Record<string, string> };
/** The deprecation message of a published version, or an empty string. */
export function deprecationOf(ctx: ReleaseContext, packageName: string, version: string): string;
/** Throws unless npm has a logged-in user. */
export function requireLogin(ctx: ReleaseContext): void;
