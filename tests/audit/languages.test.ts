// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { createAuditContext } from '../../dist/audit/context.js';
import { resolveLanguageRule } from '../../dist/audit/languages/rules.js';
import { runComplianceAudit } from '../../dist/audit/run-audit.js';
import { auditOf, expectCheck, makeProject, rule } from '../helpers/audit-fixture.ts';

describe('audit › languages', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-rules-'));
  after(() => fs.rmSync(root, { recursive: true, force: true }));

  const project = (...names: string[]): string =>
    makeProject(root, names, (name) => (name === 'Makefile' ? 'test:\n\ttrue\n' : ''));

  const passing: [
    string,
    'getQaScript' | 'getTypeCheck' | 'getTestSuite' | 'getLockfile',
    string[],
  ][] = [
    ['php', 'getQaScript', ['Makefile', 'scripts/qa.sh', 'phpcs.xml', '.php-cs-fixer.php']],
    [
      'php',
      'getTypeCheck',
      ['phpstan.neon', 'phpstan.neon.dist', 'phpstan.dist.neon', 'psalm.xml'],
    ],
    ['php', 'getTestSuite', ['phpunit.xml', 'phpunit.xml.dist', 'pest.php', 'tests/', 'test/']],
    [
      'python',
      'getQaScript',
      ['.flake8', '.ruff.toml', 'Makefile', 'noxfile.py', 'ruff.toml', 'tox.ini', 'scripts/qa.sh'],
    ],
    ['python', 'getTypeCheck', ['.mypy.ini', 'mypy.ini', 'pyrightconfig.json']],
    [
      'python',
      'getTestSuite',
      ['conftest.py', 'pytest.ini', 'tox.ini', 'setup.cfg', 'tests/', 'test/'],
    ],
    [
      'python',
      'getLockfile',
      ['poetry.lock', 'Pipfile.lock', 'uv.lock', 'pdm.lock', 'requirements.lock'],
    ],
    ['bash', 'getQaScript', ['Makefile', 'scripts/qa.sh']],
    ['bash', 'getTypeCheck', ['.shellcheckrc', 'Makefile']],
    ['bash', 'getTestSuite', ['Makefile', 'scripts/test.sh', 'tests/', 'tests/bats/']],
    ['cpp', 'getQaScript', ['Makefile', 'CMakeLists.txt', 'meson.build', 'scripts/qa.sh']],
    ['cpp', 'getTestSuite', ['CTestTestfile.cmake', 'tests/', 'test/', 'Makefile']],
    ['java', 'getQaScript', ['Makefile', 'scripts/qa.sh', 'checkstyle.xml']],
    ['java', 'getTestSuite', ['src/test/', 'tests/']],
    ['go', 'getQaScript', ['.golangci.yml', 'staticcheck.conf', 'Makefile', 'scripts/qa.sh']],
    ['go', 'getTestSuite', ['tests/', 'foo_test.go']],
    ['go', 'getLockfile', ['go.sum']],
    [
      'rust',
      'getQaScript',
      ['.rustfmt.toml', 'clippy.toml', 'Makefile', 'deny.toml', 'scripts/qa.sh'],
    ],
    ['rust', 'getTestSuite', ['tests/', 'foo_test.rs']],
    ['rust', 'getLockfile', ['Cargo.lock']],
    ['makefile', 'getTestSuite', ['tests/', 'test/', 'scripts/test.sh', 'Makefile']],
    ['node', 'getQaScript', ['Makefile', 'scripts/qa.sh']],
    ['node', 'getTypeCheck', ['tsconfig.json', 'jsconfig.json']],
    ['node', 'getLockfile', ['pnpm-lock.yaml', 'package-lock.json', 'bun.lock', 'yarn.lock']],
  ];

  for (const [id, method, markers] of passing) {
    test(`${id} ${method}: any one marker passes, none fails`, () => {
      for (const marker of markers) {
        const result = rule(id)[method](createAuditContext(project(marker)));
        assert.equal(result.passed, true, marker);
        assert.ok(result.details.length > 0);
      }
      const empty = rule(id)[method](createAuditContext(project()));
      assert.equal(empty.passed, false);
      assert.ok(empty.details.length > 0);
    });
  }

  test('php lockfile: only required when composer.json is present', () => {
    const php = rule('php');
    assert.equal(php.getLockfile(createAuditContext(project())).passed, true);
    assert.equal(php.getLockfile(createAuditContext(project())).severity, 'info');
    assert.equal(php.getLockfile(createAuditContext(project('composer.json'))).passed, false);
    assert.equal(
      php.getLockfile(createAuditContext(project('composer.json', 'composer.lock'))).passed,
      true,
    );
  });

  test('java lockfile: only required for Gradle projects', () => {
    const java = rule('java');
    assert.equal(java.getLockfile(createAuditContext(project('pom.xml'))).passed, true);
    assert.equal(java.getLockfile(createAuditContext(project('pom.xml'))).severity, 'info');
    assert.equal(java.getLockfile(createAuditContext(project('build.gradle'))).passed, false);
    assert.equal(
      java.getLockfile(createAuditContext(project('build.gradle', 'gradle.lockfile'))).passed,
      true,
    );
  });

  test('cpp lockfile: only a conanfile without a lock fails', () => {
    const cpp = rule('cpp');
    assert.equal(cpp.getLockfile(createAuditContext(project())).passed, true);
    assert.equal(cpp.getLockfile(createAuditContext(project('conanfile.txt'))).passed, false);
    for (const marker of ['conan.lock', 'vcpkg.json', 'CPM.cmake']) {
      assert.equal(
        cpp.getLockfile(createAuditContext(project('conanfile.txt', marker))).passed,
        true,
        marker,
      );
    }
  });

  test('python and fallback rules: names, makefile type-check honesty, lockfile N/A', () => {
    const ctx = createAuditContext(project());
    assert.equal(
      rule('python').getQaScript(ctx).name,
      'qa:starter / python quality gates declared',
    );
    assert.equal(rule('makefile').getQaScript(ctx).passed, true);
    assert.equal(rule('makefile').getTypeCheck(ctx).passed, false);
    assert.equal(rule('default').getTypeCheck(ctx).passed, false);
    assert.equal(rule('makefile').getLockfile(ctx).passed, true);
    assert.equal(rule('makefile').getLockfile(ctx).severity, 'info');
    assert.equal(rule('makefile').getTestSuite(createAuditContext(project('src/'))).passed, false);
    const noTarget = project('Makefile');
    fs.writeFileSync(path.join(noTarget, 'Makefile'), 'build:\n\ttrue\n');
    assert.equal(rule('makefile').getTestSuite(createAuditContext(noTarget)).passed, false);
  });

  test('resolveLanguageRule: the most specific match, else the default rule', () => {
    assert.equal(resolveLanguageRule(createAuditContext(project('go.mod'))).id, 'go');
    assert.equal(resolveLanguageRule(createAuditContext(project())).id, 'default');
  });

  test('context: reads tolerate directories, missing paths and unreadable folders', () => {
    const dir = project('a/b.txt', 'file.txt', 'locked/inner.txt');
    const ctx = createAuditContext(dir);
    assert.equal(ctx.readFile('a'), null);
    assert.deepEqual(ctx.readDir('file.txt'), []);
    assert.deepEqual(ctx.readDir('missing'), []);
    assert.deepEqual(ctx.readDir('a'), ['b.txt']);

    fs.mkdirSync(path.join(dir, '.git'));
    const child = path.join(dir, 'child');
    fs.mkdirSync(child);
    fs.mkdirSync(path.join(dir, 'parent-dir.txt'));
    const nested = createAuditContext(child);
    assert.equal(nested.readParentFile('parent-dir.txt'), null, 'a folder cannot be read');
    assert.equal(nested.parentFileExists('file.txt'), true);
    assert.equal(nested.parentFileExists('no-such-file-anywhere.txt'), false);

    fs.chmodSync(path.join(dir, 'locked'), 0o000);
    try {
      assert.deepEqual(
        ctx.findFiles(3, (rel) => rel.endsWith('inner.txt')),
        [],
      );
    } finally {
      fs.chmodSync(path.join(dir, 'locked'), 0o755);
    }
  });

  test('context: outside a repository, nothing above the project counts (A21)', () => {
    // A folder of loose files under a home or /tmp: their AGENTS.md, LICENSE or CI files are
    // someone else's, and the audit must not read or credit them.
    const outside = project('AGENTS.md', 'LICENSE', '.gitignore', '.github/workflows/ci.yml');
    const inner = path.join(outside, 'project');
    fs.mkdirSync(inner);
    const ctx = createAuditContext(inner);
    assert.equal(ctx.parentFileExists('AGENTS.md'), false);
    assert.equal(ctx.readParentFile('.gitignore'), null);
    assert.equal(ctx.findUp('LICENSE'), null);
    assert.deepEqual(ctx.readFindUpDir('.github/workflows'), []);
    fs.writeFileSync(path.join(inner, 'LICENSE'), 'MIT');
    assert.equal(ctx.findUp('LICENSE'), path.join(inner, 'LICENSE'), 'the project itself counts');
  });

  test('context: a repository may hold the project in a sub-folder; its .git can be a file', () => {
    const repo = project('.git', 'AGENTS.md');
    const inner = path.join(repo, 'packages', 'app');
    fs.mkdirSync(inner, { recursive: true });
    assert.equal(createAuditContext(inner).parentFileExists('AGENTS.md'), true, 'a worktree');
    const above = path.dirname(repo);
    assert.equal(createAuditContext(inner).findUp(path.basename(repo)), null, 'never past it');
    assert.ok(fs.existsSync(path.join(above, path.basename(repo))));
  });

  test('context: stops at the repository root, and tolerates a project that is not there', () => {
    const repo = project('.git/', 'shared.txt');
    const inner = path.join(repo, 'pkg');
    fs.mkdirSync(inner);
    assert.equal(createAuditContext(inner).parentFileExists('shared.txt'), true);
    assert.equal(createAuditContext(path.join(repo, 'pkg')).findUp('not-found-file'), null);

    const asFile = project('src');
    assert.equal(createAuditContext(asFile).stack.isPhp, false, 'src is a file here');
    const missing = createAuditContext(path.join(root, 'no-such-project'));
    assert.equal(missing.stack.isBash, false);
  });

  test('audit: a workflow path that is a file, and an exception file that is a folder', () => {
    const file = project('.github/workflows');
    const report = runComplianceAudit(file, { confirm: true });
    assert.ok(report.totalChecks > 0);

    const folder = project('.qa-exceptions.yaml/');
    const withFolder = runComplianceAudit(folder, { confirm: true });
    assert.ok(withFolder.totalChecks > 0);
  });

  test('context and rules: shell at the root, YAML workflows, default tests, no package.json', () => {
    assert.equal(createAuditContext(project('run.sh')).stack.isBash, true);
    assert.ok(
      runComplianceAudit(project('.github/workflows/ci.yaml'), { confirm: true }).totalChecks > 0,
    );
    assert.equal(rule('default').getTestSuite(createAuditContext(project('tests/'))).passed, true);
    assert.equal(rule('node').getQaScript(createAuditContext(project())).passed, false);
  });

  test('node QA gates: the details name what was found, never a script that is not there (A25)', () => {
    const onlyTest = auditOf({
      'package.json': JSON.stringify({ scripts: { test: 'node --test' } }),
    });
    const check = expectCheck(onlyTest, 'qa:starter or qa:standard script declared', {
      passed: true,
    });
    assert.equal(check.details, 'Declared: package.json script test (not executed).');
    const withRunner = auditOf({
      'package.json': JSON.stringify({ scripts: { 'qa:standard': 'x', test: 'y' } }),
      'scripts/qa.sh': '',
    });
    assert.match(
      expectCheck(withRunner, 'qa:starter or qa:standard script declared', { passed: true })
        .details,
      /^Declared: package\.json script qa:standard, test; a local QA runner/u,
    );
  });

  test('context: parsed reads and parses a file once per parser, and null when it is missing', () => {
    const dir = project('notes.txt');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'a\nb\n');
    const ctx = createAuditContext(dir);
    const seen: (string | null)[] = [];
    const lines = (text: string | null): string[] => {
      seen.push(text);
      return text === null ? [] : text.trim().split('\n');
    };
    assert.deepEqual(ctx.parsed('notes.txt', lines), ['a', 'b']);
    assert.equal(ctx.parsed('notes.txt', lines), ctx.parsed('notes.txt', lines), 'the same value');
    assert.deepEqual(ctx.parsed('missing.txt', lines), []);
    assert.deepEqual(seen, ['a\nb\n', null]);
    const count = (text: string | null): number => (text ?? '').length;
    assert.equal(ctx.parsed('notes.txt', count), 4, 'another parser reads its own value');
  });
});
