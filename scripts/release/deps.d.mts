// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
import type { ReleaseContext } from './context.mjs';

interface DependencyState {
  manifest: string;
  lockfile: string;
}
export function manifestChanges(before: string, after: string): string[];
export function describeUpdates(before: DependencyState, after: DependencyState): string | null;
export function dependencyProblem(ctx: ReleaseContext): string | null;
