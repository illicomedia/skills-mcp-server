import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import { LANGUAGE_RULES } from '../../dist/audit/languages/rules.js';
import { runComplianceAudit } from '../../dist/audit/run-audit.js';

type AuditReport = ReturnType<typeof runComplianceAudit>;

/**
 * A throwaway project under `root`: names ending in / are directories, other names are files
 * with the content `contentOf(name)` (empty by default).
 */
export function makeProject(
  root: string,
  names: string[],
  contentOf: (name: string) => string = () => '',
): string {
  const dir = fs.mkdtempSync(path.join(root, 'p-'));
  for (const name of names) {
    const full = path.join(dir, name);
    if (name.endsWith('/')) {
      fs.mkdirSync(full, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, contentOf(name));
    }
  }
  return dir;
}

/** A language rule by id; fails the test when it does not exist. */
export function rule(id: string) {
  const found = LANGUAGE_RULES.find((candidate) => candidate.id === id);
  assert.ok(found, id);
  return found;
}

/** Finds an audit check by name and asserts its outcome; returns it for further assertions. */
export function expectCheck(
  report: AuditReport,
  name: string,
  expected: { passed: boolean; severity?: string; context?: string },
): AuditReport['results'][number] {
  const label = expected.context ? `${name} (${expected.context})` : name;
  const check = report.results.find((result) => result.name === name);
  assert.ok(check, `no check named ${label}`);
  assert.equal(check.passed, expected.passed, label);
  if (expected.severity !== undefined) {
    assert.equal(check.severity, expected.severity, label);
  }
  return check;
}

/**
 * A suite's throwaway projects: a temporary root, removed after the suite, and `project(...names)`,
 * which makes one project in it (see makeProject).
 */
export function suiteProjects(prefix: string): {
  root: string;
  project: (...names: string[]) => string;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, project: (...names) => makeProject(root, names) };
}

/** Audits, with confirmation, a throwaway project holding `files` (path to content). */
export function auditOf(files: Record<string, string>): ReturnType<typeof runComplianceAudit> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-audit-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), content);
    }
    return runComplianceAudit(dir, { confirm: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
