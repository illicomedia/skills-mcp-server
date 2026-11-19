import { hasDeclaredLocalQa } from '../evidence.js';
import {
  alwaysNamed,
  lockfileNotApplicable,
  lockfileOutcome,
  namedOutcome,
  outcome,
} from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { JAVA_MARKERS } from './markers.js';

export const javaRule: StackAuditRule = {
  id: 'java',
  name: 'Java',
  match: (ctx) => ctx.stack.isJava,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / java quality gates declared',
      JAVA_MARKERS.qaConfig.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'Java quality gates declared (checkstyle, Makefile, or scripts/qa.sh).',
      'No checkstyle.xml, Makefile, or scripts/qa.sh found for Java project.',
    ),

  getTypeCheck: () =>
    alwaysNamed(
      'compile-time type safety (javac / JVM)',
      'Java compiler (javac) enforces compile-time type safety and interface contracts.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      JAVA_MARKERS.tests.isFoundIn(ctx),
      'Java test sources detected under src/test or tests/ (tests not executed).',
      'No src/test or tests/ directory found for Java project.',
    ),

  getLockfile: (ctx) => {
    // Gradle has gradle.lockfile; Maven has no standard lockfile — do not invent one.
    if (!JAVA_MARKERS.gradleProject.isFoundIn(ctx)) {
      return lockfileNotApplicable();
    }
    return lockfileOutcome(
      JAVA_MARKERS.lockfile.isFoundIn(ctx),
      'gradle.lockfile present for reproducible dependency resolution.',
      'No gradle.lockfile found for Gradle project.',
    );
  },
};
