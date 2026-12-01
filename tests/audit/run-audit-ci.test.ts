import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { auditOf, expectCheck } from '../helpers/audit-fixture.ts';

describe('audit › run-audit-ci', () => {
  /** Audits a project with AGENTS.md and `files`, and asserts its CI check passes. */
  function passingCiCheck(files: Record<string, string>) {
    const report = auditOf({ 'AGENTS.md': '', ...files });
    return expectCheck(report, 'CI workflow definition present', {
      passed: true,
      context: JSON.stringify(files),
    });
  }

  test('Audit: Addition 4 - missing CI workflow definition flags advisory info without blocking', () => {
    const report = auditOf({
      'AGENTS.md': '# QA\n',
    });
    expectCheck(report, 'CI workflow definition present', {
      passed: false,
      severity: 'info',
    });
    assert.ok(report.recommendations.some((rec) => rec.includes('CI workflow configuration')));
  });

  test('Audit: Multi-Forge CI detection recognizes diverse providers', () => {
    const providers: Record<string, string>[] = [
      { '.gitlab-ci.yml': 'stages:\n  - test\n' },
      { '.gitlab/ci/test.yml': 'test:\n  script: echo 1\n' },
      { '.forgejo/workflows/ci.yml': 'name: Forgejo CI\n' },
      { '.gitea/workflows/ci.yaml': 'name: Gitea CI\n' },
      { '.woodpecker.yml': 'pipeline:\n  test:\n    image: node\n' },
      { '.woodpecker/ci.yaml': 'pipeline:\n  test:\n    image: node\n' },
      { '.cirrus.yml': 'test_task:\n  script: echo 1\n' },
    ];

    for (const files of providers) {
      assert.equal(passingCiCheck(files).severity, 'info', JSON.stringify(files));
    }
  });

  test('Audit: Local QA runners satisfy CI requirement without cloud CI', () => {
    const runners: Record<string, string>[] = [
      { 'scripts/qa': '#!/usr/bin/env bash\necho qa\n' },
      { justfile: 'test:\n\tcargo test\n' },
      { 'Taskfile.yml': 'version: "3"\n' },
      { 'Taskfile.yaml': 'version: "3"\n' },
      { Taskfile: 'version: "3"\n' },
      { '.githooks/pre-push': '#!/bin/sh\nexit 0\n' },
      { '.git/hooks/pre-push': '#!/bin/sh\nexit 0\n' },
      { '.git/hooks/pre-commit': '#!/bin/sh\nexit 0\n' },
      { Makefile: 'qa:\n\t./scripts/qa.sh\n' },
      { Makefile: 'test:\n\tpytest\n' },
    ];

    for (const files of runners) {
      assert.match(passingCiCheck(files).details || '', /Local QA automation detected/iu);
    }
  });

  test('Audit: Context-aware recommendations for forge and offline CLI projects', () => {
    // 1. GitLab remote
    const gitlabReport = auditOf({
      '.git/config': '[remote "origin"]\n  url = git@gitlab.com:org/repo.git\n',
    });
    assert.ok(gitlabReport.recommendations.some((r) => r.includes('GitLab CI')));

    // 2. Forgejo remote
    const forgejoReport = auditOf({
      '.git/config': '[remote "origin"]\n  url = https://codeberg.org/org/repo.git\n',
    });
    assert.ok(forgejoReport.recommendations.some((r) => r.includes('Forgejo/Gitea')));

    // 3. Bitbucket remote
    const bitbucketReport = auditOf({
      '.git/config': '[remote "origin"]\n  url = https://bitbucket.org/org/repo.git\n',
    });
    assert.ok(bitbucketReport.recommendations.some((r) => r.includes('Bitbucket Pipelines')));

    // 4. Azure DevOps remote
    const azureReport = auditOf({
      '.git/config': '[remote "origin"]\n  url = https://dev.azure.com/org/proj/_git/repo\n',
    });
    assert.ok(azureReport.recommendations.some((r) => r.includes('Azure Pipelines')));

    // 5. Offline CLI project (no remote, CLI stack)
    const cliReport = auditOf({
      'Cargo.toml': '[package]\nname = "mycli"\n',
    });
    assert.ok(cliReport.recommendations.some((r) => r.includes('canonical local QA runner')));

    // 6. Web project with GitHub remote
    const githubWebReport = auditOf({
      'index.html': '<html></html>\n',
      '.git/config': '[remote "origin"]\n  url = https://github.com/org/repo.git\n',
    });
    assert.ok(githubWebReport.recommendations.some((r) => r.includes('.github/workflows/ci.yml')));
  });

  test('Audit: Unreadable or directory .git/config handled safely', () => {
    const report = auditOf({
      '.git/config/dummy': 'nested',
    });
    assert.ok(report.totalChecks > 0);
  });
});
