import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { auditOf, expectCheck } from '../helpers/audit-fixture.ts';

describe('audit › audit-hygiene', () => {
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
});
