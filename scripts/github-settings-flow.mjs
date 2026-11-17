/**
 * Repository settings as code (.github/settings.json, decision D20): reads the live GitHub
 * settings, lists every difference from the declared ones, and applies them on request.
 *
 * All GitHub access goes through `ctx.api(method, path, body)` -> { status, data }, so tests drive
 * it with a fake API. Nothing is ever deleted: a ruleset or deployment policy that is not declared
 * is reported as drift, for a person to remove on purpose.
 */

import { planEnvironment, planRulesets } from './github-settings/plan-access.mjs';
import { planActions, planFeatures, planSecurity } from './github-settings/plan-repository.mjs';
import { readState } from './github-settings/state.mjs';
import { FIRST_NON_SUCCESS } from './http-status.mjs';
import { approve } from './release/shared.mjs';

const COLORS = { header: '1', actual: '31', required: '32', review: '33' };

function report(ctx, plan) {
  for (const row of formatPlan(plan, { color: ctx.color })) {
    ctx.print(row);
  }
}

function countWords({ changes, drift }) {
  const parts = [`${changes.length} change${changes.length === 1 ? '' : 's'}`];
  if (drift.length > 0) {
    parts.push(`${drift.length} item${drift.length === 1 ? '' : 's'} to review by hand`);
  }
  return parts.join(', ');
}

/**
 * The plan as a table: PATH, ACTUAL, REQUIRED. With `color`, actual values are red, required
 * ones green, and rows that need a person (undeclared settings) yellow.
 */
export function formatPlan({ changes, drift }, { color = false } = {}) {
  const paint = (code, text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const rows = [
    ...changes.flatMap((change) => change.rows.map((row) => ({ ...row, review: false }))),
    ...drift.map((row) => ({ ...row, review: true })),
  ];
  const header = { path: 'PATH', actual: 'ACTUAL', required: 'REQUIRED' };
  const width = (key) => Math.max(...[header, ...rows].map((row) => row[key].length));
  const [pathWidth, actualWidth] = [width('path'), width('actual')];
  const line = (row, codes) =>
    [
      paint(codes[0], row.path.padEnd(pathWidth)),
      paint(codes[1], row.actual.padEnd(actualWidth)),
      paint(codes[2], row.required),
    ].join('  ');
  return [
    line(header, [COLORS.header, COLORS.header, COLORS.header]),
    ...rows.map((row) =>
      row.review
        ? line(row, [COLORS.review, COLORS.review, COLORS.review])
        : line(row, ['0', COLORS.actual, COLORS.required]),
    ),
  ];
}

/** Read-only: true when the live settings match the declaration and nothing undeclared exists. */
export async function checkSettings(ctx, declared) {
  const plan = planSettings(declared, await readState(ctx, declared));
  if (plan.changes.length === 0 && plan.drift.length === 0) {
    ctx.ok(`GitHub settings of ${declared.repository} match .github/settings.json.`);
    return true;
  }
  ctx.warn(`${declared.repository} differs from .github/settings.json: ${countWords(plan)}.`);
  report(ctx, plan);
  if (plan.changes.length > 0) {
    ctx.log('Nothing was changed. To apply: node scripts/github-settings.mjs --apply');
  }
  return false;
}

/** Applies the differences after a confirmation, then reads everything back to verify. */
export async function applySettings(ctx, declared, { yes = false } = {}) {
  const plan = planSettings(declared, await readState(ctx, declared));
  if (plan.changes.length === 0) {
    ctx.ok('Nothing to change.');
    report(ctx, plan);
    return plan.drift.length === 0;
  }
  ctx.log(`${declared.repository}: ${countWords(plan)}.`);
  report(ctx, plan);
  if (!(await approve(ctx, `Apply ${plan.changes.length} change(s) to GitHub?`, { yes }))) {
    ctx.log('Nothing applied.');
    return false;
  }
  for (const change of plan.changes) {
    // biome-ignore lint/performance/noAwaitInLoops: changes apply one at a time, in their safe order.
    const { status, data } = await ctx.api(change.method, change.path, change.body);
    if (status >= FIRST_NON_SUCCESS) {
      throw new Error(`${change.summary} failed: ${status} ${data?.message ?? ''}`.trim());
    }
    ctx.ok(change.summary);
  }
  return checkSettings(ctx, declared);
}

/** Turns the command line into one action; anything unknown throws. */
export function parseSettingsArgs(argv) {
  const actions = [];
  let yes = false;
  let tokenFile = null;
  const items = argv.filter((item) => item !== '--');
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item === '--check' || item === '--apply') {
      if (actions.length > 0) {
        throw new Error('Choose one of --check or --apply');
      }
      actions.push(item.slice(2));
    } else if (item === '--yes' || item === '-y') {
      yes = true;
    } else if (item === '--token-file') {
      index += 1;
      const file = items[index];
      if (!file) {
        throw new Error('--token-file expects a path');
      }
      tokenFile = file;
    } else {
      throw new Error(`Unknown option: ${item}`);
    }
  }
  if (actions.length === 0) {
    throw new Error('Choose one of --check or --apply');
  }
  return { action: actions[0], yes, tokenFile };
}

/** The changes that make the live settings match the declaration, in a safe order, and the drift. */
export function planSettings(declared, state) {
  const plan = { declared, state, repo: `/repos/${declared.repository}`, changes: [], drift: [] };
  planRulesets(plan);
  planEnvironment(plan);
  planActions(plan);
  planSecurity(plan);
  planFeatures(plan);
  return { changes: plan.changes, drift: plan.drift };
}
