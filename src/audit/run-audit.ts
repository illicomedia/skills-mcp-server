import { validateSafeProjectPath } from '../security/path-guard.js';
import { type AuditCheck, resultsOf } from './checks.js';
import { createAuditContext } from './context.js';
import { devopsChecks } from './domains/devops.js';
import { governanceChecks } from './domains/governance.js';
import { qualityChecks } from './domains/quality.js';
import { securityChecks } from './domains/security.js';
import { supplyChainChecks } from './domains/supply-chain.js';
import { buildRecommendations } from './recommendations.js';
import type {
  AuditCheckResult,
  AuditOptions,
  AuditReport,
  AuditStackSummary,
  AuditSummary,
} from './report.types.js';

const PERCENT = 100;

const AUDIT_SCOPE =
  'Fast preflight sanity check: verifies presence of scaffolding, agent directives, and baseline hygiene. Gates are not executed and compilers are not run. The report lists both passing (summary.ok) and failing (summary.attention) checks, plus the detected stack.';

const EMPTY_STACK: AuditStackSummary = {
  languages: [],
  isWebProject: false,
  isOfflineCliProject: false,
  hasLocalQaRunner: false,
  hasManifest: false,
  detectedForge: 'unknown',
};

function summarizeStack(ctx: ReturnType<typeof createAuditContext>): AuditStackSummary {
  const languageFlags: [boolean, string][] = [
    [ctx.stack.isNode, 'node'],
    [ctx.stack.isPython, 'python'],
    [ctx.stack.isRust, 'rust'],
    [ctx.stack.isGo, 'go'],
    [ctx.stack.isJava, 'java'],
    [ctx.stack.isCpp, 'c-cpp'],
    [ctx.stack.isPhp, 'php'],
    [ctx.stack.isBash, 'bash'],
  ];
  return {
    languages: languageFlags.filter(([on]) => on).map(([, id]) => id),
    isWebProject: ctx.stack.isWebProject,
    isOfflineCliProject: ctx.stack.isOfflineCliProject,
    hasLocalQaRunner: ctx.stack.hasLocalQaRunner,
    hasManifest: ctx.stack.hasManifest,
    detectedForge: ctx.detectedForge,
  };
}

function summarizeResults(results: AuditCheckResult[]): AuditSummary {
  const ok: string[] = [];
  const attention: string[] = [];
  for (const result of results) {
    const line = `[${result.category}] ${result.name}: ${result.details}`;
    if (result.passed) {
      ok.push(line);
    } else {
      attention.push(`[${result.severity}] ${line}`);
    }
  }
  return { ok, attention };
}

/** The answer before the user confirms: nothing is read beyond the project path check. */
function previewReport(safePath: string): AuditReport {
  return {
    projectPath: safePath,
    timestamp: new Date().toISOString(),
    status: 'needs_attention',
    prerequisites: 'Confirmation required',
    score: 0,
    scope: AUDIT_SCOPE,
    totalChecks: 0,
    passedChecks: 0,
    failedChecks: 0,
    stack: EMPTY_STACK,
    summary: { ok: [], attention: [] },
    results: [],
    recommendations: [
      `Directory traversal inspection on "${safePath}" requires user confirmation. Re-run quick_check with confirm: true to scan project files.`,
    ],
    previewOnly: true,
    requiresConfirmation: true,
    message: `Preview: preflight audit is ready to inspect "${safePath}". Directory traversal requires explicit user confirmation. Set confirm: true to proceed.`,
  };
}

/** The share of checks passed, in percent. An advisory ('info') check that fails does not count. */
function scoreOf(results: AuditCheckResult[]): number {
  const eligible = results.filter((r) => r.severity !== 'info' || r.passed);
  return Math.round((eligible.filter((r) => r.passed).length / eligible.length) * PERCENT);
}

/** Ready when every blocker and warning check passes; advisory checks never block. */
function statusOf(results: AuditCheckResult[]): AuditReport['status'] {
  const blocking = results.some(
    (r) => !r.passed && (r.severity === 'blocker' || r.severity === 'warning'),
  );
  return blocking ? 'needs_attention' : 'ready';
}

export function runComplianceAudit(projectPath: string, options?: AuditOptions): AuditReport {
  const safePath = validateSafeProjectPath(projectPath, 'quick_check');
  if (!options?.confirm) {
    return previewReport(safePath);
  }
  const ctx = createAuditContext(safePath);
  const checks: AuditCheck[] = [
    ...governanceChecks(ctx),
    ...securityChecks(ctx),
    ...qualityChecks(ctx),
    ...supplyChainChecks(ctx),
    ...devopsChecks(ctx),
  ];
  const results = resultsOf(checks);
  const passedChecks = results.filter((r) => r.passed).length;
  return {
    projectPath: ctx.resolvedPath,
    timestamp: new Date().toISOString(),
    status: statusOf(results),
    prerequisites: `${passedChecks}/${results.length} met`,
    score: scoreOf(results),
    scope: AUDIT_SCOPE,
    totalChecks: results.length,
    passedChecks,
    failedChecks: results.length - passedChecks,
    stack: summarizeStack(ctx),
    summary: summarizeResults(results),
    results,
    recommendations: buildRecommendations(ctx, checks),
  };
}

export { previewReport };
