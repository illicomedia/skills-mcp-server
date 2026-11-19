import { hasDeclaredLocalQa, hasMakefileTestTarget } from '../evidence.js';
import { alwaysNamed, lockfileOutcome, namedOutcome, outcome } from '../outcomes.js';
import type { StackAuditRule } from '../rule.types.js';
import { CPP_MARKERS } from './markers.js';

export const cppRule: StackAuditRule = {
  id: 'cpp',
  name: 'C/C++',
  match: (ctx) => ctx.stack.isCpp,

  getQaScript: (ctx) =>
    namedOutcome(
      'qa:starter / c-cpp quality gates declared',
      CPP_MARKERS.buildSystem.isFoundIn(ctx) || hasDeclaredLocalQa(ctx),
      'C/C++ quality gates declared (CMake/Meson, Makefile, or scripts/qa.sh).',
      'No CMakeLists.txt, meson.build, Makefile, or scripts/qa.sh found for C/C++ project.',
    ),

  getTypeCheck: () =>
    alwaysNamed(
      'compile-time type safety & static analysis (C/C++ compiler)',
      'C/C++ compiler and static analyzers enforce compile-time type checking.',
    ),

  getTestSuite: (ctx) =>
    outcome(
      CPP_MARKERS.tests.isFoundIn(ctx) || hasMakefileTestTarget(ctx),
      'C/C++ test suite configuration or tests/ directory detected (tests not executed).',
      'No CTest/tests/ directory or Makefile test: target found for C/C++ project.',
    ),

  getLockfile: (ctx) => {
    const passed =
      CPP_MARKERS.dependencyPins.isFoundIn(ctx) || !CPP_MARKERS.conanManifest.isFoundIn(ctx);
    return lockfileOutcome(
      passed,
      'C/C++ dependency pins present, or no Conan manifest requiring conan.lock.',
      'conanfile.txt detected without committed conan.lock.',
    );
  },
};
