import type { AuditContext } from '../../context.types.js';
import { hasDeclaredLocalQa } from '../evidence.js';
import { lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { NODE_MARKERS, NODE_SCRIPTS } from './markers.js';

interface PackageManifest {
  scripts?: Record<string, string>;
  [field: string]: unknown;
}

function declaresScript(pkg: PackageManifest | null, names: readonly string[]): boolean {
  return names.some((name) => Boolean(pkg?.scripts?.[name]));
}

function parsePackageJson(ctx: AuditContext): PackageManifest | null {
  const content = ctx.readFile('package.json');
  if (!content) {
    return null;
  }
  try {
    return JSON.parse(content) as PackageManifest;
  } catch {
    return null;
  }
}

export const nodeRule: StackAuditRule = {
  id: 'node',
  name: 'Node.js / TypeScript',
  match: (ctx) => ctx.stack.isNode,

  getQaScript: (ctx) => {
    const hasQa = declaresScript(parsePackageJson(ctx), NODE_SCRIPTS.qa) || hasDeclaredLocalQa(ctx);
    return namedOutcome(
      'qa:starter or qa:standard script declared',
      hasQa,
      'package.json qa scripts or a local QA runner (Makefile / scripts/qa.sh) declared.',
      'No qa:starter / qa:standard script, Makefile, or scripts/qa.sh found.',
    );
  },

  getTypeCheck: (ctx) => {
    const pkg = parsePackageJson(ctx);
    const hasTypeCheck =
      declaresScript(pkg, NODE_SCRIPTS.typeCheck) || NODE_MARKERS.typeCheckConfig.isFoundIn(ctx);
    return namedOutcome(
      'type-check script declared',
      hasTypeCheck,
      'package.json type-check script or tsconfig/jsconfig detected (script not executed).',
      'No type-check script in package.json and no tsconfig.json / jsconfig.json.',
    );
  },

  getTestSuite: (ctx) => {
    const pkg = parsePackageJson(ctx);
    const hasTestSuite =
      declaresScript(pkg, NODE_SCRIPTS.tests) || NODE_MARKERS.tests.isFoundIn(ctx);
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
