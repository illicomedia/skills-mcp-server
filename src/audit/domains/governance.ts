import type { AuditCheck } from '../checks.js';
import type { AuditContext } from '../context.types.js';
import { PROJECT_MARKERS } from '../project-markers.js';
import type { AuditCheckResult } from '../report.types.js';

function checkAgentsMd(ctx: AuditContext): AuditCheckResult {
  const hasAgentsMd = PROJECT_MARKERS.agentsMd.isFoundIn(ctx);
  if (hasAgentsMd) {
    return {
      category: 'governance',
      name: 'AGENTS.md present',
      passed: true,
      severity: 'info',
      details: 'AGENTS.md file present (content not evaluated).',
    };
  }

  if (ctx.stack.hasAgentArtifacts) {
    return {
      category: 'governance',
      name: 'AGENTS.md present',
      passed: false,
      severity: 'warning',
      details:
        'Agent configuration detected (.agents, .claude, etc.) but AGENTS.md not found. Recommended to provide repository-level QA guidelines and policy directives for AI coding agents.',
    };
  }

  return {
    category: 'governance',
    name: 'AGENTS.md present',
    passed: true,
    severity: 'info',
    details:
      'AGENTS.md not present. Optional for human-only workflows; recommended when collaborating with AI coding agents.',
  };
}

const EXCEPTIONS_FILE = '.qa-exceptions.yaml';

/** An expiration date in the register, under any of the names teams use for it. */
const EXPIRATION =
  /(?:expires_at|expires|expiry|valid_until|until):\s*["']?(?<date>[0-9]{4}-[0-9]{2}-[0-9]{2})["']?/giu;

/** Whether `date` (YYYY-MM-DD) is a real day: 2026-02-30 and 2026-13-01 are not. */
function isRealDay(date: string): boolean {
  const time = Date.parse(date);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date);
}

function exceptionsResult(
  passed: boolean,
  severity: AuditCheckResult['severity'],
  details: string,
): AuditCheckResult {
  return { category: 'governance', name: `${EXCEPTIONS_FILE} present`, passed, severity, details };
}

/**
 * The exception register: every entry must still be in force. What cannot be checked fails
 * closed: a register the audit cannot read, or a date that is no real day, counts as expired.
 */
function checkQaExceptions(ctx: AuditContext): AuditCheckResult {
  if (!ctx.fileExists(EXCEPTIONS_FILE)) {
    return exceptionsResult(
      true,
      'info',
      'No .qa-exceptions.yaml required (clean state: 0 exceptions, or handled natively in compiler/linter config).',
    );
  }
  const content = ctx.readFile(EXCEPTIONS_FILE);
  if (content === null) {
    return exceptionsResult(
      false,
      'blocker',
      '.qa-exceptions.yaml cannot be read (not a regular file, no permission, or over 1 MiB): its exceptions cannot be checked, so none is trusted.',
    );
  }
  const now = Date.now();
  const lapsed = [...content.matchAll(EXPIRATION)]
    .map((match) => String(match.groups?.date))
    .filter((date) => !isRealDay(date) || Date.parse(date) < now)
    .map((date) => (isRealDay(date) ? date : `${date}, not a real date`));
  if (lapsed.length > 0) {
    return exceptionsResult(
      false,
      'blocker',
      `Exception register contains ${lapsed.length} expired entry(ies) (expired on ${lapsed.join('; ')}). Expired entries fail closed per qa-core.`,
    );
  }
  return exceptionsResult(
    true,
    'warning',
    'Exception register file present (all declared expiration dates are active).',
  );
}

function checkLicense(ctx: AuditContext): AuditCheckResult {
  const hasLicense = PROJECT_MARKERS.licenseFiles.isFoundIn(ctx);

  return {
    category: 'governance',
    name: 'LICENSE file present',
    passed: hasLicense,
    severity: 'warning',
    details: hasLicense
      ? 'LICENSE file present in project root (license terms not evaluated).'
      : 'No LICENSE, LICENSE.md, or COPYING file found in project root.',
  };
}

/** The governance checks, each with its id. */
export function governanceChecks(ctx: AuditContext): AuditCheck[] {
  return [
    { id: 'agents-md', result: checkAgentsMd(ctx) },
    { id: 'qa-exceptions', result: checkQaExceptions(ctx) },
    { id: 'license', result: checkLicense(ctx) },
  ];
}
