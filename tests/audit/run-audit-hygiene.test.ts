import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { runComplianceAudit } from '../../dist/audit/run-audit.js';
import { auditOf, expectCheck } from '../helpers/audit-fixture.ts';

describe('audit › run-audit-hygiene', () => {
  test('Audit: Addition 1 - missing root LICENSE flags warning recommendation', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
    });
    expectCheck(report, 'LICENSE file present', {
      passed: false,
      severity: 'warning',
    });
    assert.ok(report.recommendations.some((rec) => rec.includes('LICENSE or COPYING')));
  });

  test('Audit: Addition 2 - missing dependency lockfile on Node repo flags warning', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
      'package.json': JSON.stringify({ name: 'test-app' }),
    });
    const lockCheck = expectCheck(report, 'dependency lockfile present', {
      passed: false,
      severity: 'warning',
    });
    assert.match(lockCheck?.details || '', /lockfile/iu);
    assert.ok(report.recommendations.some((rec) => rec.includes('lockfile')));
  });

  test('Audit: Addition 3 - missing automated test suite on Node repo flags blocker', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
      'package.json': JSON.stringify({ name: 'test-app', scripts: {} }),
    });
    expectCheck(report, 'automated test suite declared', {
      passed: false,
      severity: 'blocker',
    });
    assert.ok(report.recommendations.some((rec) => rec.includes('automated test runner script')));
  });

  test('Audit: Addition 5 - raw private key file in root flags blocker', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
      '.gitignore': '.env\n',
      // biome-ignore lint/security/noSecrets: a truncated fake key: the audit must flag the file, it is not a real key.
      'server.key': '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASC\n',
    });
    const keyCheck = expectCheck(report, 'private key and secret hygiene in .gitignore', {
      passed: false,
      severity: 'blocker',
    });
    assert.match(keyCheck?.details || '', /Raw private key/iu);
  });

  test('Audit: flags expired exceptions in .qa-exceptions.yaml as blocker', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      'Cargo.toml': '[package]\nname = "app"\n',
      '.gitignore': 'target/\n',
      '.qa-exceptions.yaml':
        'exceptions:\n  - id: EXC-001\n    expires_at: "2020-01-01"\n    reason: "Old expired exception"\n',
    });
    const excCheck = expectCheck(report, '.qa-exceptions.yaml present', {
      passed: false,
      severity: 'blocker',
    });
    assert.match(excCheck?.details || '', /expired entry/iu);
    assert.ok(report.recommendations.some((rec) => rec.includes('expired exceptions')));
  });

  test('Audit: active unexpired exceptions in .qa-exceptions.yaml pass without blocker', () => {
    const futureYear = new Date().getFullYear() + 2;
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Vulnerability Disclosure\n',
      'Cargo.toml': '[package]\nname = "app"\n',
      '.gitignore': 'target/\n',
      '.qa-exceptions.yaml': `exceptions:\n  - id: EXC-002\n    expires_at: "${futureYear}-12-31"\n    reason: "Active temporary exception"\n`,
    });
    const excCheck = expectCheck(report, '.qa-exceptions.yaml present', { passed: true });
    assert.match(excCheck?.details || '', /active/iu);
  });

  test('Audit Robustness: alternative expiration syntax (valid_until / expiry) in .qa-exceptions.yaml flags blocker', () => {
    const report = auditOf({
      'AGENTS.md': '',
      'Cargo.toml': '[package]\nname = "test"\n',
      '.qa-exceptions.yaml':
        'exceptions:\n  - id: EXC-999\n    valid_until: "2021-01-01"\n    reason: "Legacy waiver"\n',
    });
    const excCheck = expectCheck(report, '.qa-exceptions.yaml present', {
      passed: false,
      severity: 'blocker',
    });
    assert.match(excCheck?.details || '', /expired entry/iu);
  });

  test('Audit: an exception register the audit cannot read fails closed (A23)', () => {
    const project = {
      'Cargo.toml': '[package]\nname = "app"\n',
      '.qa-exceptions.yaml': `# ${'x'.repeat(1_048_576)}\nexpires_at: "2020-01-01"\n`,
    };
    const check = expectCheck(auditOf(project), '.qa-exceptions.yaml present', {
      passed: false,
      severity: 'blocker',
    });
    assert.match(check.details, /cannot be read/u);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-exceptions-'));
    try {
      fs.mkdirSync(path.join(folder, '.qa-exceptions.yaml'));
      const asFolder = runComplianceAudit(folder, { confirm: true });
      expectCheck(asFolder, '.qa-exceptions.yaml present', { passed: false, severity: 'blocker' });
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  test('Audit: an expiration date that is no real day fails closed, like an expired one', () => {
    const check = expectCheck(
      auditOf({
        'Cargo.toml': '[package]\nname = "app"\n',
        '.qa-exceptions.yaml': 'exceptions:\n  - id: EXC-3\n    expires_at: "2999-13-45"\n',
      }),
      '.qa-exceptions.yaml present',
      { passed: false, severity: 'blocker' },
    );
    assert.match(check.details, /2999-13-45/u);
  });

  test('Audit Robustness: commented .gitignore line (# .env) does not pass as ignoring .env', () => {
    const report = auditOf({
      'AGENTS.md': '',
      '.gitignore': '# .env\n# *.key\n',
      '.env': 'SECRET=123',
    });
    expectCheck(report, '.gitignore mentions .env', {
      passed: false,
      severity: 'blocker',
    });
  });

  test('Audit Robustness: negated .gitignore line (!.env) does not pass as ignoring .env', () => {
    const report = auditOf({
      'AGENTS.md': '',
      '.gitignore': '.env\n!.env\n',
      '.env': 'SECRET=123',
    });
    expectCheck(report, '.gitignore mentions .env', {
      passed: false,
      severity: 'blocker',
    });
  });

  test('Audit Robustness: private key in subfolder (certs/server.key) flags blocker', () => {
    const report = auditOf({
      'AGENTS.md': '',
      '.gitignore': '.env\n',
      'certs/server.key': '-----BEGIN PRIVATE KEY-----\nMIIE...\n',
    });
    const keyCheck = expectCheck(report, 'private key and secret hygiene in .gitignore', {
      passed: false,
      severity: 'blocker',
    });
    assert.match(keyCheck?.details || '', /certs\/server\.key/u);
  });

  test('Audit: a package inside a repository takes the LICENSE, lockfile and AGENTS.md of its root', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-monorepo-'));
    try {
      fs.mkdirSync(path.join(repo, '.git'));
      for (const file of ['LICENSE', 'pnpm-lock.yaml', 'AGENTS.md']) {
        fs.writeFileSync(path.join(repo, file), 'x\n');
      }
      const app = path.join(repo, 'packages', 'app');
      fs.mkdirSync(app, { recursive: true });
      fs.writeFileSync(path.join(app, 'package.json'), '{"scripts":{"test":"node --test"}}');
      const report = runComplianceAudit(app, { confirm: true });
      for (const name of [
        'LICENSE file present',
        'dependency lockfile present',
        'AGENTS.md present',
      ]) {
        expectCheck(report, name, { passed: true });
      }
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
