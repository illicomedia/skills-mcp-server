import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { runComplianceAudit } from '../../dist/audit/run-audit.js';
import { auditOf, expectCheck } from '../helpers/audit-fixture.ts';

describe('audit › run-audit-stacks', () => {
  test('Audit: pure Rust CLI project (e.g. mdbro) passes without Node.js artifacts', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      'Cargo.toml': '[package]\nname = "mdbro"\nversion = "0.1.0"\n',
      'clippy.toml': 'msrv = "1.70"\n',
      'tests/smoke.rs': '#[test] fn smoke() {}\n',
      '.gitignore': 'target/\n',
    });
    const blockers = report.results.filter((r) => r.severity === 'blocker' && !r.passed);
    assert.equal(blockers.length, 0);
    const qaCheck = report.results.find((r) => r.category === 'quality');
    assert.equal(qaCheck?.passed, true);
    assert.match(qaCheck?.details || '', /Rust/iu);
  });

  test('Audit: pure Go project passes without package.json or security.txt', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      'go.mod': 'module example.com/service\n',
      '.golangci.yml': 'run:\n  timeout: 2m\n',
      'service_test.go': 'package main\n',
      '.gitignore': 'bin/\n',
    });
    const blockers = report.results.filter((r) => r.severity === 'blocker' && !r.passed);
    assert.equal(blockers.length, 0);
  });

  test('Audit: Node CLI/MCP with dist/ and SECURITY.md does not require security.txt', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      LICENSE: 'MIT\n',
      'package.json': JSON.stringify({
        name: 'example-mcp',
        scripts: { 'qa:starter': 'true', 'type-check': 'true', test: 'true' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      'dist/index.js': 'export {};\n',
      '.gitignore': '.env\n*.pem\n*.key\n',
      '.github/workflows/ci.yml': 'name: CI\n',
    });
    const secCheck = expectCheck(report, 'SECURITY.md present', { passed: true });
    assert.match(secCheck?.details || '', /security\.txt not required/iu);
    assert.ok(
      !report.recommendations.some((rec) => rec.includes('security.txt')),
      'must not recommend security.txt for non-web Node packages',
    );
  });

  test('Audit: Java project passes with Maven/Gradle quality gates and type safety', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      LICENSE: 'Apache 2.0\n',
      // biome-ignore lint/security/noSecrets: a minimal Maven project file, not a secret.
      'pom.xml': '<project><modelVersion>4.0.0</modelVersion></project>\n',
      'scripts/qa.sh': '#!/usr/bin/env bash\nexit 0\n',
      '.gitignore': 'target/\n',
      '.github/workflows/ci.yml': 'name: Java CI\n',
      'src/test/java/AppTest.java': 'class AppTest {}\n',
    });
    const blockers = report.results.filter((r) => r.severity === 'blocker' && !r.passed);
    assert.equal(blockers.length, 0);
    const qaCheck = report.results.find((r) => r.name.includes('java quality gates'));
    assert.equal(qaCheck?.passed, true);
    const typeCheck = report.results.find((r) => r.name.includes('javac'));
    assert.equal(typeCheck?.passed, true);
  });

  test('Audit: C/C++ project passes with CMake/Makefile quality gates and type safety', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      LICENSE: 'MIT\n',
      // biome-ignore lint/security/noSecrets: a minimal CMake file, not a secret.
      'CMakeLists.txt': 'cmake_minimum_required(VERSION 3.20)\nproject(my_engine)\n',
      Makefile: 'all:\n\tcc main.c\ntest:\n\tctest\n',
      '.gitignore': 'build/\n',
      '.github/workflows/ci.yml': 'name: C++ CI\n',
      'tests/test_main.c': 'int main() { return 0; }\n',
    });
    const blockers = report.results.filter((r) => r.severity === 'blocker' && !r.passed);
    assert.equal(blockers.length, 0);
    const qaCheck = report.results.find((r) => r.name.includes('c-cpp quality gates'));
    assert.equal(qaCheck?.passed, true);
  });

  test('Audit: PHP project passes with Composer and PHPUnit/PHPStan gates', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      LICENSE: 'MIT\n',
      'composer.json': JSON.stringify({ name: 'acme/service', require: {} }),
      'composer.lock': JSON.stringify({}),
      'scripts/qa.sh': '#!/usr/bin/env bash\nexit 0\n',
      'phpstan.neon': 'parameters:\n  level: max\n',
      'phpunit.xml': '<phpunit></phpunit>\n',
      '.gitignore': 'vendor/\n',
      '.github/workflows/ci.yml': 'name: PHP CI\n',
    });
    const blockers = report.results.filter((r) => r.severity === 'blocker' && !r.passed);
    assert.equal(blockers.length, 0);
    const qaCheck = report.results.find((r) => r.name.includes('php quality gates'));
    assert.equal(qaCheck?.passed, true);
    const typeCheck = report.results.find((r) => r.name.includes('PHPStan'));
    assert.equal(typeCheck?.passed, true);
  });

  test('Audit: Shell project passes without Node/Rust artifacts', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      LICENSE: 'MIT\n',
      'scripts/deploy.sh': '#!/usr/bin/env bash\necho deploy\n',
      'scripts/qa.sh': '#!/usr/bin/env bash\necho qa\n',
      Makefile: 'test:\n\tbats tests/\n',
      '.gitignore': '.env\n',
      // biome-ignore lint/security/noSecrets: a shellcheck setting, not a secret.
      '.shellcheckrc': 'disable=SC2086\n',
      '.github/workflows/ci.yml': 'name: Shell CI\n',
    });
    const blockers = report.results.filter((r) => r.severity === 'blocker' && !r.passed);
    assert.equal(blockers.length, 0);
    const qaCheck = report.results.find((r) => r.name.includes('shell quality gates'));
    assert.equal(qaCheck?.passed, true);
  });

  test('Audit Robustness: polyglot project credits secondary stack test suite', () => {
    const report = auditOf({
      'AGENTS.md': '',
      'package.json': JSON.stringify({ name: 'frontend-and-backend', scripts: {} }),
      'Cargo.toml': '[package]\nname = "backend"\n',
      // *_test.rs (not tests/) so Node does not claim the suite via its tests/ marker.
      'api_test.rs': '#[test] fn api() {}\n',
    });
    const testCheck = expectCheck(report, 'automated test suite declared', { passed: true });
    assert.match(testCheck?.details || '', /Rust/iu);
  });

  test('Audit: malformed package.json triggers catch block', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-malformed-pkg-'));
    try {
      fs.writeFileSync(path.join(tmp, 'package.json'), '{ broken JSON');
      const report = runComplianceAudit(tmp, { confirm: true });
      const qaCheck = report.results.find((r) => r.name.includes('qa:starter'));
      assert.strictEqual(qaCheck?.passed, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('Audit Robustness: polyglot project credits secondary stack QA gates', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
      'package.json': '{}',
      // biome-ignore lint/security/noSecrets: a minimal pyproject.toml, not a secret.
      'pyproject.toml': '[project]\nname = "app"\n',
      'tox.ini': '[tox]\nenvlist = py312\n',
    });
    const qa = report.results.find((r) => r.category === 'quality' && r.name.includes('qa:'));
    assert.equal(qa?.passed, true);
    assert.equal(qa?.name, 'qa:starter / python quality gates declared');
    assert.match(qa?.details ?? '', /^Python quality gates declared \(.+\) alongside Node\.js/u);
  });

  test('Audit Robustness: a polyglot project passes the lockfile check only when every stack does', () => {
    const lockfileOf = (files: Record<string, string>) =>
      auditOf({ 'AGENTS.md': '# QA\n', ...files }).results.find(
        (r) => r.name === 'dependency lockfile present',
      );
    const cargo = { 'Cargo.toml': '[package]\nname = "backend"\n' };
    // Every stack locked: passes.
    const locked = lockfileOf({
      'package.json': '{}',
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      ...cargo,
      'Cargo.lock': '# lock\n',
    });
    assert.equal(locked?.passed, true);
    // The primary stack unlocked: a secondary stack's lockfile is no substitute.
    const primary = lockfileOf({ 'package.json': '{}', ...cargo, 'Cargo.lock': '# lock\n' });
    assert.equal(primary?.passed, false);
    assert.match(
      primary?.details ?? '',
      /^Node package\.json detected without committed lockfile/u,
    );
    // A secondary stack unlocked: fails and names that stack.
    const secondary = lockfileOf({
      'package.json': '{}',
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      ...cargo,
    });
    assert.equal(secondary?.passed, false);
    assert.match(
      secondary?.details ?? '',
      /^Rust, alongside Node\.js \/ TypeScript: Cargo\.lock missing/u,
    );
  });

  test('Audit Robustness: a secondary stack with nothing to lock never passes for an unlocked one', () => {
    for (const runner of ['Makefile', 'justfile', 'scripts/qa.sh']) {
      const report = auditOf({
        'AGENTS.md': '# QA\n',
        'package.json': '{}',
        [runner]: 'test:\n\techo ok\n',
      });
      const lockfile = expectCheck(report, 'dependency lockfile present', { passed: false });
      assert.match(lockfile?.details ?? '', /without committed lockfile/u, runner);
      assert.doesNotMatch(lockfile?.details ?? '', /not applicable/u, runner);
    }
  });

  test('Audit Robustness: a polyglot project gets no credit from a secondary stack that also fails', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
      'package.json': '{}',
      'requirements.txt': 'requests\n',
    });
    const quality = report.results.filter((r) => r.category === 'quality');
    const qa = quality.find((r) => r.name.includes('qa:'));
    const tests = quality.find((r) => r.name === 'automated test suite declared');
    assert.equal(qa?.passed, false);
    assert.equal(tests?.passed, false);
  });
});
