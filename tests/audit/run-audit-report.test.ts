import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { describe } from 'node:test';
import { resultsOf } from '../../dist/audit/checks.js';
import { createAuditContext } from '../../dist/audit/context.js';
import { devopsChecks } from '../../dist/audit/domains/devops.js';
import { governanceChecks } from '../../dist/audit/domains/governance.js';
import { qualityChecks } from '../../dist/audit/domains/quality.js';
import { securityChecks } from '../../dist/audit/domains/security.js';
import { supplyChainChecks } from '../../dist/audit/domains/supply-chain.js';
import { runComplianceAudit } from '../../dist/audit/run-audit.js';
import { FredoQaMcpServer } from '../../dist/server/server.js';
import { auditOf, expectCheck } from '../helpers/audit-fixture.ts';
import { TEST_LICENSE_OPTIONS } from '../helpers/license-fixture.ts';
import { callToolText } from '../helpers/mcp-fixture.ts';
import { REPO_ROOT } from '../helpers/paths.ts';

describe('audit › run-audit-report', () => {
  const OVERCLAIMS = /\b(?:valid|correctly|compliant|ensures?|verified|soundness)\b/iu;

  test('Audit: requires confirmation when confirm is false or omitted', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-preview-'));
    try {
      const preview = runComplianceAudit(dir);
      assert.strictEqual(preview.previewOnly, true);
      assert.strictEqual(preview.requiresConfirmation, true);
      assert.strictEqual(preview.score, 0);
      assert.strictEqual(preview.totalChecks, 0);
      assert.match(preview.message || '', /requires explicit user confirmation/iu);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('domain checks aggregate to the report results, without exposing check ids', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-domains-'));
    try {
      fs.writeFileSync(path.join(dir, 'package.json'), '{}');
      fs.writeFileSync(path.join(dir, '.qa-license.json'), '{}');
      const ctx = createAuditContext(dir);
      const results = resultsOf([
        ...governanceChecks(ctx),
        ...securityChecks(ctx),
        ...qualityChecks(ctx),
        ...supplyChainChecks(ctx),
        ...devopsChecks(ctx),
      ]);
      assert.deepEqual(results, runComplianceAudit(dir, { confirm: true }).results);
      assert.equal(results.length, 12, 'every check ran, the license file one included');
      assert.deepEqual(
        results.filter((result) => 'id' in result),
        [],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('Audit: passing checks only claim file presence, never validity', () => {
    const report = auditOf({
      'AGENTS.md': '',
      '.qa-exceptions.yaml': 'not: [valid yaml',
      LICENSE: 'MIT',
      'public/.well-known/security.txt': '',
      '.gitignore': '.env\n*.pem\n*.key\n',
      'package.json': JSON.stringify({
        scripts: {
          'qa:starter': 'true',
          'type-check': 'true',
          test: 'true',
        },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      '.github/workflows/ci.yml': 'name: CI',
    });
    assert.equal(report.failedChecks, 0);
    assert.equal(report.passedChecks, 11);
    assert.equal(report.totalChecks, 11);
    for (const result of report.results) {
      assert.doesNotMatch(`${result.name} ${result.details}`, OVERCLAIMS, result.name);
    }
  });

  test('Audit: the report states its scope', () => {
    const report = auditOf({});
    assert.match(report.scope, /presence/iu);
    assert.match(report.scope, /not (?:executed|run)/iu);
  });

  test('Audit: report lists stack, summary.ok, and summary.attention', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
      'SECURITY.md': '# Disclosure\n',
      LICENSE: 'MIT\n',
      'package.json': JSON.stringify({
        name: 'cli',
        mcpName: 'io.github.demo/cli',
        scripts: { 'qa:starter': 'true', 'type-check': 'true', test: 'true' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: "9.0"',
      'dist/index.js': 'export {};\n',
      '.gitignore': '.env\n',
      '.github/workflows/ci.yml': 'name: CI\n',
      '.git/config': '[remote "origin"]\n  url = https://github.com/org/repo.git\n',
    });
    assert.deepEqual(report.stack.languages, ['node']);
    assert.equal(report.stack.isWebProject, false);
    assert.equal(report.stack.detectedForge, 'github');
    assert.ok(report.summary.ok.length >= 8, 'most checks should be listed as ok');
    assert.ok(
      report.summary.ok.some((line) => line.includes('SECURITY.md present')),
      'passing disclosure check appears under summary.ok',
    );
    assert.ok(
      report.summary.attention.some((line) => line.includes('private key')),
      'failing key hygiene appears under summary.attention',
    );
    assert.equal(report.summary.ok.length + report.summary.attention.length, report.totalChecks);
  });

  test('Audit: missing AGENTS.md in agent-configured repository flags warning and requires attention', () => {
    const report = auditOf({
      LICENSE: 'MIT\n',
      'SECURITY.md': '# Disclosure\n',
      '.gitignore': '.env\n',
      '.cursor/rules/qa.md': '# Cursor QA rules\n',
    });
    const agentsCheck = expectCheck(report, 'AGENTS.md present', {
      passed: false,
      severity: 'warning',
    });
    assert.match(
      agentsCheck?.details || '',
      /Recommended to provide repository-level QA guidelines/iu,
    );
    assert.equal(report.status, 'needs_attention');
    assert.match(report.prerequisites, /\d+\/\d+ met/u);
  });

  test('Audit: missing AGENTS.md in human-only repository passes with advisory info and status ready', () => {
    const report = auditOf({
      LICENSE: 'MIT\n',
      'SECURITY.md': '# Disclosure\n',
      '.gitignore': '.env\n',
      'scripts/qa.sh': '#!/usr/bin/env bash\nexit 0\n',
      'Cargo.toml': '[package]\nname = "cli"\nversion = "0.1.0"\n',
      'Cargo.lock': '# lock\n',
      'deny.toml': '[licenses]\n',
      'tests/smoke.rs': '#[test] fn smoke() {}\n',
    });
    const agentsCheck = expectCheck(report, 'AGENTS.md present', {
      passed: true,
      severity: 'info',
    });
    assert.match(agentsCheck?.details || '', /Optional for human-only workflows/iu);
    assert.equal(report.status, 'ready');
    assert.equal(report.score, 100);
  });

  test('Audit: Agent configuration folders without AGENTS.md', () => {
    for (const folder of ['.agents/config.json', '.claude/config.json', '.windsurf/rules.md']) {
      const report = auditOf({
        [folder]: '{}',
      });
      expectCheck(report, 'AGENTS.md present', {
        passed: false,
        severity: 'warning',
      });
      assert.ok(report.recommendations.some((r) => r.includes('Create an AGENTS.md')));
    }
  });

  test('MCP Server: quick_check without confirm returns preview and requires confirmation', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const text = await callToolText(server, 'quick_check', { project_path: REPO_ROOT });
    const preview = JSON.parse(text);
    assert.strictEqual(preview.previewOnly, true);
    assert.strictEqual(preview.requiresConfirmation, true);
    assert.strictEqual(preview.score, 0);
    assert.match(preview.message, /requires explicit user confirmation/iu);
  });

  test('MCP Server: quick_check with confirm: true returns structured preflight report', async () => {
    const server = new FredoQaMcpServer(undefined, TEST_LICENSE_OPTIONS);
    const text = await callToolText(server, 'quick_check', {
      project_path: REPO_ROOT,
      confirm: true,
    });
    const report = JSON.parse(text);
    assert.ok(report.status === 'ready' || report.status === 'needs_attention');
    assert.match(report.prerequisites, /^\d+\/\d+ met$/u);
    assert.ok(typeof report.score === 'number');
    assert.ok(report.totalChecks > 0);
    assert.ok(Array.isArray(report.results));
  });

  test('Audit: PHP sources under website/public/api or tests/php make a PHP project', () => {
    for (const source of ['website/public/api/index.php', 'tests/php/ExampleTest.php']) {
      const report = auditOf({ 'AGENTS.md': '# Agents\n', [source]: '<?php echo 1;\n' });
      assert.deepEqual(report.stack.languages, ['php'], source);
    }
    // Contrast: the same folder without a .php file is no PHP project.
    const report = auditOf({ 'AGENTS.md': '# Agents\n', 'tests/php/README.md': '# Notes\n' });
    assert.equal(report.stack.languages.includes('php'), false);
  });

  test('Audit: a PHP project without composer.json gets no lockfile advice (nothing to lock)', () => {
    const report = auditOf({ 'AGENTS.md': '# Agents\n', 'index.php': '<?php echo 1;\n' });
    assert.deepEqual(report.stack.languages, ['php']);
    assert.equal(report.stack.hasManifest, false);
    const lockfile = report.results.find((r) => r.name === 'dependency lockfile present');
    assert.equal(lockfile?.passed, true);
    assert.equal(lockfile?.severity, 'info');
    assert.ok(
      !report.recommendations.some((text) => text.startsWith('Commit a dependency lockfile')),
    );
  });
});
