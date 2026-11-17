import { isDirectory, listDir } from '../../security/path-guard.js';
import type { AuditCheckResult, AuditContext } from '../types.js';

/** CI folders that hold YAML workflow files, searched from the project up to its repository root. */
const CI_WORKFLOW_DIRS = [
  '.github/workflows',
  '.gitlab/ci',
  '.forgejo/workflows',
  '.gitea/workflows',
  '.woodpecker',
];

/** CI configuration files, at the project root or in a parent folder of the same repository. */
const CI_FILES = [
  '.gitlab-ci.yml',
  '.woodpecker.yml',
  '.circleci/config.yml',
  'azure-pipelines.yml',
  'bitbucket-pipelines.yml',
  'Jenkinsfile',
];

/** CI configuration files recognised at the project root only. */
const ROOT_CI_FILES = ['.travis.yml', '.drone.yml', '.cirrus.yml'];

function hasYamlFiles(dir: string | null): boolean {
  return (
    dir !== null &&
    isDirectory(dir) &&
    listDir(dir).some((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
  );
}

function hasCiWorkflow(ctx: AuditContext): boolean {
  return (
    CI_WORKFLOW_DIRS.some((dir) => hasYamlFiles(ctx.findUp(dir))) ||
    CI_FILES.some((file) => ctx.fileExists(file) || ctx.parentFileExists(file)) ||
    ROOT_CI_FILES.some((file) => ctx.fileExists(file))
  );
}

function ciCheck(passed: boolean, details: string): AuditCheckResult {
  return {
    category: 'devops',
    name: 'CI workflow definition present',
    passed,
    severity: 'info',
    details,
  };
}

function checkCiWorkflows(ctx: AuditContext): AuditCheckResult {
  if (hasCiWorkflow(ctx)) {
    return ciCheck(true, 'CI workflow definition file present (workflow execution not evaluated).');
  }
  if (ctx.stack.hasLocalQaRunner) {
    return ciCheck(
      true,
      'Local QA automation detected (scripts/qa.sh / Makefile). Cloud CI workflow is optional and depends on team deployment choices.',
    );
  }
  return ciCheck(
    false,
    'No CI workflow configuration or local QA runner found (.github/workflows, .gitlab-ci.yml, scripts/qa.sh, Makefile).',
  );
}

export function auditDevops(ctx: AuditContext): AuditCheckResult[] {
  return [checkCiWorkflows(ctx)];
}
