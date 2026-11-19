import type { AuditCheck } from '../checks.js';
import type { AuditContext } from '../context.types.js';
import { CI_WORKFLOWS, PROJECT_MARKERS } from '../markers/project-markers.js';
import type { AuditCheckResult } from '../report.types.js';

/** A CI folder (at the project or a parent) that holds at least one workflow file. */
function hasWorkflowFiles(ctx: AuditContext, dir: string): boolean {
  return ctx
    .readFindUpDir(dir)
    .some((name) => CI_WORKFLOWS.extensions.some((extension) => name.endsWith(extension)));
}

function hasCiWorkflow(ctx: AuditContext): boolean {
  return (
    CI_WORKFLOWS.dirs.some((dir) => hasWorkflowFiles(ctx, dir)) ||
    PROJECT_MARKERS.ciConfig.isFoundIn(ctx)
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

/** The DevOps checks, each with its id. */
export function devopsChecks(ctx: AuditContext): AuditCheck[] {
  return [{ id: 'ci-workflow', result: checkCiWorkflows(ctx) }];
}
