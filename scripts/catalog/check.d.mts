// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** Every problem of a parsed catalog (schema, duplicate ids, version order); none when it may ship. */
export function catalogProblems(catalog: unknown): string[];
/** Whether SemVer `a` is newer than `b` (both "x.y.z"). */
export function isNewer(a: string, b: string): boolean;
