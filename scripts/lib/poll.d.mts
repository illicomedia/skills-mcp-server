// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
/** The first answer of `attempt` other than undefined, trying `attempts` times `waitMs` apart. */
export function poll<T>(
  ctx: { sleep(ms: number): Promise<unknown> },
  options: { attempts: number; waitMs: number },
  attempt: (n: number) => T | undefined | Promise<T | undefined>,
): Promise<T | undefined>;
