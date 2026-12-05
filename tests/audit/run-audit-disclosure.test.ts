import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { auditOf, expectCheck } from '../helpers/audit-fixture.ts';

describe('audit › run-audit-disclosure', () => {
  test('Audit: Vite website without security.txt fails web disclosure check', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      LICENSE: 'MIT\n',
      'index.html': '<!doctype html><title>app</title>\n',
      'vite.config.ts': 'export default {};\n',
      'public/favicon.ico': '',
      'package.json': JSON.stringify({
        scripts: { 'qa:starter': 'true', 'type-check': 'true', test: 'true' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      '.gitignore': '.env\n*.pem\n',
      '.github/workflows/ci.yml': 'name: CI\n',
    });
    expectCheck(report, 'security.txt present', { passed: false, severity: 'blocker' });
    assert.ok(report.recommendations.some((rec) => rec.includes('security.txt')));
  });

  test('Audit: website with SECURITY.md still requires security.txt', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      'SECURITY.md': '# Disclosure\n',
      LICENSE: 'MIT\n',
      'index.html': '<!doctype html><title>app</title>\n',
      'vite.config.ts': 'export default {};\n',
      'public/favicon.ico': '',
      'package.json': JSON.stringify({
        scripts: { 'qa:starter': 'true', 'type-check': 'true', test: 'true' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      '.gitignore': '.env\n*.pem\n*.key\n',
      '.github/workflows/ci.yml': 'name: CI\n',
    });
    const sec = expectCheck(report, 'security.txt present', { passed: false, severity: 'blocker' });
    assert.match(sec.details, /web projects should also publish/iu);
  });

  test('Audit: non-web project without SECURITY.md warns for missing disclosure', () => {
    const report = auditOf({
      'AGENTS.md': '# QA Policy\n',
      LICENSE: 'MIT\n',
      'Cargo.toml': '[package]\nname = "cli"\nversion = "0.1.0"\n',
      'Cargo.lock': '# lock\n',
      '.gitignore': 'target/\n',
    });
    const sec = expectCheck(report, 'SECURITY.md present', { passed: false, severity: 'warning' });
    assert.match(sec.details, /No SECURITY\.md found/iu);
  });

  test('Audit: audits project with valid security.txt and gitignore', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fredo-qa-sec-audit-'));
    try {
      fs.mkdirSync(path.join(tmp, '.well-known'), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, '.well-known', 'security.txt'),
        'Contact: security@example.com\n',
      );
      fs.writeFileSync(path.join(tmp, '.gitignore'), '# no secret ignored here\n');

      const server = new FredoQaMcpServer();
      const res = await server.handleRequest({
        jsonrpc: '2.0',
        id: 200,
        method: 'tools/call',
        params: {
          name: 'quick_check',
          arguments: { project_path: tmp, confirm: true },
        },
      });
      assert.strictEqual(res.id, 200);
      const content = (res.result as { content: Array<{ text: string }> }).content[0].text;
      const report = JSON.parse(content);
      const secCheck = report.results.find(
        (r: { name: string }) => r.name === 'security.txt present',
      );
      assert.strictEqual(secCheck.passed, true);
      assert.match(secCheck.details, /security\.txt file present/u);

      const envCheck = report.results.find(
        (r: { name: string }) => r.name === '.gitignore mentions .env',
      );
      assert.strictEqual(envCheck.passed, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
