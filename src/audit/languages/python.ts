import { MARKERS } from '../project-markers.js';
import type { StackAuditRule } from './types.js';

export const pythonRule: StackAuditRule = {
  id: 'python',
  name: 'Python',
  match: (ctx) => ctx.stack.isPython,

  getQaScript: (ctx) => {
    const hasQaStandard = MARKERS.pythonQaConfig.isFoundIn(ctx) || ctx.stack.hasMakefile;
    return {
      name: 'qa:starter / python quality gates declared',
      passed: hasQaStandard,
      details: hasQaStandard
        ? 'Python project detected. QA configured via pyproject.toml / test runner.'
        : 'No test runner or pyproject.toml found for Python project.',
    };
  },

  getTypeCheck: (ctx) => {
    const hasTypeCheck = MARKERS.pythonTypeCheck.isFoundIn(ctx);
    return {
      name: 'static typing / type-check configured',
      passed: hasTypeCheck,
      details: hasTypeCheck
        ? 'Python type checking or linter configuration detected.'
        : 'No mypy.ini or type checking configuration detected.',
    };
  },

  getTestSuite: (ctx) => {
    const hasTestSuite = MARKERS.pythonTests.isFoundIn(ctx);
    return {
      passed: hasTestSuite,
      details: hasTestSuite
        ? 'Python test runner configuration or tests/ directory detected (tests not executed).'
        : 'No pytest.ini, tox.ini, or tests/ directory found for Python project.',
    };
  },

  getLockfile: (ctx) => {
    const hasLockfile = MARKERS.pythonLockfiles.isFoundIn(ctx);
    return {
      passed: hasLockfile,
      severity: 'warning',
      details: hasLockfile
        ? 'Python dependency lockfile present for reproducible dependency resolution.'
        : 'No Python dependency lockfile found (poetry.lock, uv.lock, Pipfile.lock).',
    };
  },
};
