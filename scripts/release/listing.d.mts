// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

import type { Pkg, ReleaseContext } from './context.mjs';
export function listingProblems(listing: Record<string, unknown>, pkg: Record<string, unknown>, version: string): string[];
export function listingAtVersion(listing: Record<string, unknown>, version: string): Record<string, unknown>;
export function publishListing(
  ctx: ReleaseContext,
  pkg: Pkg,
  options: { version: string; dryRun?: boolean; yes?: boolean },
): Promise<void>;
/** The MCP Registry listing file in the package folder. */
export const LISTING: string;
/** server.json, or null when the package has none. */
export function readListing(ctx: ReleaseContext): Record<string, unknown> | null;
/** Throws, listing every problem, unless server.json is ready for this version. */
export function listingReady(listing: Record<string, unknown>, pkg: Pkg, version: string): void;
