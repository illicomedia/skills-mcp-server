import type { AuditContext } from '../../context.types.js';
import { hasDeclaredLocalQa } from '../evidence.js';
import { lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { NODE_MARKERS, NODE_SCRIPTS } from './markers.js';
import { packageScripts } from './package-json.js';

/** Whether the package.json declares one of `names` as a script with a command. */
function declaresScript(ctx: AuditContext, names: readonly string[]): boolean {
  const scripts = ctx.parsed('package.json', packageScripts);
  return names.some((name) => scripts.has(name));
}

export const nodeRule: StackAuditRule = {
  id: 'node',
  name: 'Node.js / TypeScript',
  match: (ctx) => ctx.stack.isNode,

  getQaScript: (ctx) => {
    const declared = ctx.parsed('package.json', packageScripts);
    const scripts = NODE_SCRIPTS.qa.filter((name) => declared.has(name));
    const found = [
      ...(scripts.length > 0 ? [`package.json script ${scripts.join(', ')}`] : []),
      ...(hasDeclaredLocalQa(ctx)
        ? ['a local QA runner (Makefile, task runner, scripts/qa.sh or git hooks)']
        : []),
    ];
    return namedOutcome(
      'qa:starter or qa:standard script declared',
      found.length > 0,
      `Declared: ${found.join('; ')} (not executed).`,
      'No qa:starter / qa:standard script, Makefile, or scripts/qa.sh found.',
    );
  },

  getTypeCheck: (ctx) => {
    const hasTypeCheck =
      declaresScript(ctx, NODE_SCRIPTS.typeCheck) || NODE_MARKERS.typeCheckConfig.isFoundIn(ctx);
    return namedOutcome(
      'type-check script declared',
      hasTypeCheck,
      'package.json type-check script or tsconfig/jsconfig detected (script not executed).',
      'No type-check script in package.json and no tsconfig.json / jsconfig.json.',
    );
  },

  getTestSuite: (ctx) => {
    const hasTestSuite =
      declaresScript(ctx, NODE_SCRIPTS.tests) || NODE_MARKERS.tests.isFoundIn(ctx);
    return outcome(
      hasTestSuite,
      'package.json test script or test runner configuration detected (tests not executed).',
      'No test runner script or test config declared in package.json.',
    );
  },

  getLockfile: (ctx) =>
    lockfileOutcome(
      NODE_MARKERS.lockfiles.isFoundIn(ctx),
      'Dependency lockfile present for reproducible dependency resolution.',
      'Node package.json detected without committed lockfile (pnpm-lock.yaml, package-lock.json, bun.lock).',
    ),
};
