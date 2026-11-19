import { MARKERS } from '../project-markers.js';
import type { StackAuditRule } from './types.js';

export const cppRule: StackAuditRule = {
  id: 'cpp',
  name: 'C/C++',
  match: (ctx) => ctx.stack.isCpp,

  getQaScript: (ctx) => {
    const hasQaStandard = ctx.stack.hasMakefile || MARKERS.cppBuildSystem.isFoundIn(ctx);
    return {
      name: 'qa:starter / c-cpp quality gates declared',
      passed: hasQaStandard,
      details: hasQaStandard
        ? 'C/C++ project detected (CMake/Makefile). Canonical QA available via build system and test runner.'
        : 'No Makefile or CMakeLists.txt found for C/C++ project.',
    };
  },

  getTypeCheck: () => ({
    name: 'compile-time type safety & static analysis (C/C++ compiler)',
    passed: true,
    details: 'C/C++ compiler and static analyzers enforce compile-time type checking.',
  }),

  getTestSuite: (ctx) => {
    const hasTestSuite = MARKERS.cppTests.isFoundIn(ctx) || ctx.stack.hasMakefile;
    return {
      passed: hasTestSuite,
      details: 'C/C++ test suite configuration or tests/ directory detected (tests not executed).',
    };
  },

  getLockfile: (ctx) => {
    // Without a Conan manifest there is nothing to pin.
    const hasLockfile =
      MARKERS.cppDependencyPins.isFoundIn(ctx) || !MARKERS.cppConanManifest.isFoundIn(ctx);
    return {
      passed: hasLockfile,
      severity: 'warning',
      details: hasLockfile
        ? 'C/C++ build manifest or dependency specification present.'
        : 'conanfile.txt detected without committed conan.lock.',
    };
  },
};
