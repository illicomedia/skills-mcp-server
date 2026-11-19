import { hasDeclaredLocalQa } from '../evidence.js';
import { lockfileNotApplicable, lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { PHP_MARKERS } from './markers.js';

export const phpRule: StackAuditRule = {
  id: 'php',
  name: 'PHP',
  match: (ctx) => ctx.stack.isPhp,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / php quality gates declared',
      PHP_MARKERS.qaConfig.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'PHP quality gates declared (phpcs/php-cs-fixer, Makefile, or scripts/qa.sh).',
      'No phpcs/php-cs-fixer config, Makefile, or scripts/qa.sh found for PHP project.',
    ),

  getTypeCheck: (ctx) =>
    namedOutcome(
      'static analysis configured (PHPStan / Psalm)',
      PHP_MARKERS.staticAnalysis.isFoundIn(ctx),
      'PHP static analysis configuration detected (PHPStan / Psalm).',
      'No PHPStan or Psalm configuration detected for PHP static analysis.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      PHP_MARKERS.tests.isFoundIn(ctx),
      'PHPUnit or Pest test configuration detected (tests not executed).',
      'No phpunit.xml, pest.php, or tests/ directory found for PHP project.',
    ),

  getLockfile: (ctx) => {
    if (!PHP_MARKERS.manifest.isFoundIn(ctx)) {
      return lockfileNotApplicable();
    }
    return lockfileOutcome(
      PHP_MARKERS.lockfile.isFoundIn(ctx),
      'composer.lock present for reproducible dependency resolution.',
      'composer.lock missing for PHP Composer project.',
    );
  },
};
