// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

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
