// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * A step that changes shared state (a release, repository settings): refused unless someone said
 * yes, or passed --yes.
 */
export function approve(ctx, question, { yes }) {
  if (yes) {
    return Promise.resolve(true);
  }
  if (!ctx.interactive) {
    return Promise.reject(
      new Error(`${question} Needs confirmation: run in a terminal or pass --yes.`),
    );
  }
  return ctx.confirm(question);
}
