import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { describe } from 'node:test';
import { MCP_TOOLS } from '../../dist/server/tools/index.js';
import { REPO_ROOT } from '../helpers/paths.ts';
import { sortedText } from '../helpers/sort.ts';

// The naming rules of tests/README.md: a test file is named after what it tests.

const TESTS = path.join(REPO_ROOT, 'tests');
const TEST_SUFFIX = '.test.ts';
const TOP_LEVEL_DESCRIBE = /^describe\('(?<name>[^']*)'/gmu;
const SOURCE_EXTENSION = /\.(?:ts|mjs)$/u;

/** Folders whose tests may be named freely: repository policies and end-to-end scenarios. */
const FREE_FOLDERS = new Set(['ci', 'e2e']);

/** Repository-wide policies, named by the policy rather than by a module. */
const POLICIES = new Set([
  'scripts/declarations',
  'security/capabilities',
  'security/child-helper',
  'security/project-file-reads',
  'security/source-hygiene',
]);

/** Every test file, relative to tests/, with forward slashes, without the suffix. */
function testFiles(): string[] {
  return sortedText(
    fs
      .readdirSync(TESTS, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith(TEST_SUFFIX))
      .map((file) => file.split(path.sep).join('/').slice(0, -TEST_SUFFIX.length)),
  );
}

/** The source folder a test folder mirrors: tests/scripts/x -> scripts/x, tests/x -> src/x. */
function mirroredFolder(folder: string): string {
  return folder === 'scripts' || folder.startsWith('scripts/')
    ? path.join(REPO_ROOT, folder)
    : path.join(REPO_ROOT, 'src', folder);
}

/** The names a test file in `folder` may start with: its modules and sub-folders. */
function moduleNames(folder: string): string[] {
  const dir = mirroredFolder(folder);
  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() || SOURCE_EXTENSION.test(entry.name))
    .map((entry) => entry.name.replace(SOURCE_EXTENSION, ''));
  // src/audit/index.ts runs the audit: its tests are audit-<topic>.
  return folder === 'audit' ? [...names, 'audit'] : names;
}

const TOOL_PREFIXES = MCP_TOOLS.map((tool) => `tool-${tool.name.replaceAll('_', '-')}`);

function namedAfterWhatItTests(file: string): boolean {
  const folder = path.posix.dirname(file);
  const name = path.posix.basename(file);
  const startsWith = (prefix: string) => name === prefix || name.startsWith(`${prefix}-`);
  return (
    FREE_FOLDERS.has(folder) ||
    POLICIES.has(file) ||
    moduleNames(folder).some(startsWith) ||
    (folder === 'server' && TOOL_PREFIXES.some(startsWith))
  );
}

describe('ci › test-layout', () => {
  test('every test file holds one top-level describe, named after its path', () => {
    const wrong = testFiles().flatMap((file) => {
      const source = fs.readFileSync(path.join(TESTS, `${file}${TEST_SUFFIX}`), 'utf8');
      const names = [...source.matchAll(TOP_LEVEL_DESCRIBE)].map((match) => match.groups?.name);
      const expected = file.split('/').join(' › ');
      return names.length === 1 && names[0] === expected
        ? []
        : [`${file}: ${names.join(', ') || 'no describe'} (expected ${expected})`];
    });
    assert.deepEqual(wrong, []);
  });

  test('every test file is named after a module, an MCP tool, a policy or a scenario', () => {
    assert.deepEqual(
      testFiles().filter((file) => !namedAfterWhatItTests(file)),
      [],
    );
  });

  test('helpers and fixtures hold no test files', () => {
    assert.deepEqual(
      testFiles().filter((file) => /^(?:helpers|fixtures)\//u.test(file)),
      [],
    );
  });

  test('the rules see every kind of name: modules, the audit, tools, policies and scenarios', () => {
    const files = testFiles();
    for (const sample of [
      'skills/catalog-empty-file',
      'audit/audit-report',
      'audit/languages',
      'server/tool-get-skill-rules-path',
      'scripts/release/npm-steps-promote',
      'scripts/declarations',
      'e2e/sample-project',
    ]) {
      assert.ok(files.includes(sample), sample);
      assert.ok(namedAfterWhatItTests(sample), sample);
    }
    for (const stray of ['skills/skill-rules', 'server/list-skills', 'license/session-license']) {
      assert.equal(namedAfterWhatItTests(stray), false, stray);
    }
  });
});
