import { hasDeclaredLocalQa } from '../evidence.js';
import { lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { PYTHON_MARKERS } from './markers.js';

export const pythonRule: StackAuditRule = {
  id: 'python',
  name: 'Python',
  match: (ctx) => ctx.stack.isPython,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / python quality gates declared',
      PYTHON_MARKERS.qaConfig.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'Python quality gates declared (ruff/flake8/tox/nox, Makefile, or scripts/qa.sh).',
      'No ruff/flake8/tox/nox config, Makefile, or scripts/qa.sh found for Python project.',
    ),

  getTypeCheck: (ctx) =>
    namedOutcome(
      'static typing / type-check configured',
      PYTHON_MARKERS.typeCheck.isFoundIn(ctx),
      'Python type checking configuration detected (mypy / pyright).',
      'No mypy.ini or pyrightconfig.json detected for Python type checking.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      PYTHON_MARKERS.tests.isFoundIn(ctx),
      'Python test runner configuration or tests/ directory detected (tests not executed).',
      'No pytest.ini, tox.ini, conftest.py, or tests/ directory found for Python project.',
    ),

  getLockfile: (ctx) =>
    lockfileOutcome(
      PYTHON_MARKERS.lockfiles.isFoundIn(ctx),
      'Python dependency lockfile present for reproducible dependency resolution.',
      'No Python dependency lockfile found (poetry.lock, uv.lock, Pipfile.lock).',
    ),
};
