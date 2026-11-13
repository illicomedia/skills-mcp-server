import type { AuditCheckResult, AuditContext } from '../types.js';

function checkAgentsMd(ctx: AuditContext): AuditCheckResult {
  const hasAgentsMd = ctx.fileExists('AGENTS.md') || ctx.parentFileExists('AGENTS.md');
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

function checkQaExceptions(ctx: AuditContext): AuditCheckResult {
  const hasExceptions = ctx.fileExists('.qa-exceptions.yaml');
  let exceptionsPassed = true;
  let exceptionsSeverity: 'blocker' | 'warning' | 'info' = hasExceptions ? 'warning' : 'info';
  let exceptionsDetails =
    'No .qa-exceptions.yaml required (clean state: 0 exceptions, or handled natively in compiler/linter config).';

  if (hasExceptions) {
    const content = ctx.readFile('.qa-exceptions.yaml') || '';
    const dateMatches = content.matchAll(
      /(?:expires_at|expires|expiry|valid_until|until):\s*["']?(?<date>[0-9]{4}-[0-9]{2}-[0-9]{2})["']?/giu,
    );
    const expiredList: string[] = [];
    const now = Date.now();
    for (const { groups } of dateMatches) {
      const date = String(groups?.date);
      const expDate = Date.parse(date);
      if (!Number.isNaN(expDate) && expDate < now) {
        expiredList.push(date);
      }
    }
    if (expiredList.length > 0) {
      exceptionsPassed = false;
      exceptionsSeverity = 'blocker';
      exceptionsDetails = `Exception register contains ${expiredList.length} expired entry(ies) (expired on ${expiredList.join(', ')}). Expired entries fail closed per qa-core.`;
    } else {
      exceptionsDetails =
        'Exception register file present (all declared expiration dates are active).';
    }
  }

  return {
    category: 'governance',
    name: '.qa-exceptions.yaml present',
    passed: exceptionsPassed,
    severity: exceptionsSeverity,
    details: exceptionsDetails,
  };
}

function checkLicense(ctx: AuditContext): AuditCheckResult {
  const hasLicense =
    ctx.fileExists('LICENSE') ||
    ctx.fileExists('LICENSE.md') ||
    ctx.fileExists('LICENSE.txt') ||
    ctx.fileExists('LICENCE') ||
    ctx.fileExists('LICENCE.md') ||
    ctx.fileExists('COPYING') ||
    ctx.fileExists('COPYING.md') ||
    ctx.fileExists('COPYING.txt') ||
    ctx.parentFileExists('LICENSE') ||
    ctx.parentFileExists('LICENSE.md') ||
    ctx.parentFileExists('COPYING');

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

export function auditGovernance(ctx: AuditContext): AuditCheckResult[] {
  return [checkAgentsMd(ctx), checkQaExceptions(ctx), checkLicense(ctx)];
}
