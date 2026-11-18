// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
/** What an approval needs: whether a person can answer, and how to ask them. */
export interface ApprovalContext {
  interactive: boolean;
  confirm(question: string): Promise<boolean>;
}
/** True when `yes` was passed or the person agrees; throws when nobody can be asked. */
export function approve(ctx: ApprovalContext, question: string, options: { yes: boolean }): Promise<boolean>;
