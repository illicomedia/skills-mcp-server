import type { AuditContext } from '../../types.js';
import type { StackAuditRule } from '../types.js';
import { NODE_MARKERS, NODE_SCRIPTS } from './markers.js';

interface PackageManifest {
  scripts?: Record<string, string>;
  [field: string]: unknown;
}

/** True when package.json declares any of these scripts (a non-empty command). */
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
    const pkg = parsePackageJson(ctx);
    const hasQaStandard = declaresScript(pkg, NODE_SCRIPTS.qa);
    return {
      name: 'qa:starter or qa:standard script declared',
      passed: hasQaStandard,
      details: hasQaStandard
        ? 'package.json declares qa:starter or qa:standard (script not executed).'
        : 'No qa:starter / qa:standard script in package.json.',
    };
  },

  getTypeCheck: (ctx) => {
    const pkg = parsePackageJson(ctx);
    const hasTypeCheck =
      declaresScript(pkg, NODE_SCRIPTS.typeCheck) || NODE_MARKERS.typeCheckConfig.isFoundIn(ctx);
    return {
      name: 'type-check script declared',
      passed: hasTypeCheck,
      details: hasTypeCheck
        ? 'package.json declares a type-check script (script not executed).'
        : 'No type-check or tsc script in package.json.',
    };
  },

  getTestSuite: (ctx) => {
    const pkg = parsePackageJson(ctx);
    const hasTestSuite =
      declaresScript(pkg, NODE_SCRIPTS.tests) || NODE_MARKERS.tests.isFoundIn(ctx);

    return {
      passed: hasTestSuite,
      details: hasTestSuite
        ? 'package.json declares test script or test runner configuration (tests not executed).'
        : 'No test runner script or test config declared in package.json.',
    };
  },

  getLockfile: (ctx) => {
    const hasLockfile = NODE_MARKERS.lockfiles.isFoundIn(ctx);

    return {
      passed: hasLockfile,
      severity: 'warning',
      details: hasLockfile
        ? 'Dependency lockfile present for reproducible dependency resolution.'
        : 'Node package.json detected without committed lockfile (pnpm-lock.yaml, package-lock.json).',
    };
  },
};
