// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
import type { SettingsContext } from '../github-settings-flow.mjs';

export function readState(ctx: SettingsContext, declared: any): Promise<any>;
