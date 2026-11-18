import { validateSafeProjectPath } from '../security/path-guard.js';
import { createAuditContext } from './context.js';
import { auditDevops } from './domains/devops.js';
import { auditGovernance } from './domains/governance.js';
import { auditQuality } from './domains/quality.js';
import { auditSecurity } from './domains/security.js';
import { auditSupplyChain } from './domains/supply-chain.js';
import { buildRecommendations } from './recommendations.js';
import type {
  AuditCheckResult,
  AuditContext,
  AuditOptions,
  AuditReport,
  AuditStackSummary,
  AuditSummary,
} from './types.js';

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

function summarizeStack(ctx: AuditContext): AuditStackSummary {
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
  // The domains run in the canonical check order (checks 1-11).
  const results: AuditCheckResult[] = [
    ...auditGovernance(ctx),
    ...auditSecurity(ctx),
    ...auditQuality(ctx),
    ...auditSupplyChain(ctx),
    ...auditDevops(ctx),
  ];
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
    recommendations: buildRecommendations(ctx, results),
  };
}

// 3.x compatibility: 3.2.1 exported these names from this module, and the package declares no
// "exports", so they stay importable here (tests/ci/dist-surface.test.ts). 4.0.0 removes them.
/** @public */
// biome-ignore lint/performance/noBarrelFile: 3.x compatibility re-exports of 3.2.1's import paths, not a barrel.
export { DEFAULT_IGNORED_SCAN_DIRS } from './constants.js';
/** @public */
export { createAuditContext } from './context.js';
/** @public */
export { auditDevops } from './domains/devops.js';
/** @public */
export { auditGovernance } from './domains/governance.js';
/** @public */
export { auditQuality } from './domains/quality.js';
/** @public */
export { auditSecurity } from './domains/security.js';
/** @public */
export { auditSupplyChain } from './domains/supply-chain.js';
/** @public */
export { LANGUAGE_RULES, resolveAllMatchingRules, resolveLanguageRule } from './languages/index.js';
