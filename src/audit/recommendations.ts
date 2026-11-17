import type { AuditCheckResult, AuditContext, GitForge } from './types.js';

/** CI advice for a forge with its own pipeline format (GitHub and unknown forges get the default). */
const FORGE_CI: Partial<Record<GitForge, string>> = {
  gitlab:
    'Add a GitLab CI workflow configuration (.gitlab-ci.yml) or local QA runner (scripts/qa.sh / Makefile).',
  forgejo:
    'Add a Forgejo/Gitea Actions workflow configuration (.forgejo/workflows/ci.yml) or local QA runner.',
  bitbucket:
    'Add a Bitbucket Pipelines configuration (bitbucket-pipelines.yml) or local QA runner.',
  azure: 'Add an Azure Pipelines configuration (azure-pipelines.yml) or local QA runner.',
};

function ciRecommendation(ctx: AuditContext): string {
  const forge = FORGE_CI[ctx.detectedForge];
  if (forge) {
    return forge;
  }
  if (ctx.stack.isOfflineCliProject) {
    return 'Add a canonical local QA runner (scripts/qa.sh or Makefile with qa: target) or CI workflow for automated validation.';
  }
  return 'Add a CI workflow configuration (e.g. .github/workflows/ci.yml) or local QA runner (scripts/qa.sh) for automated PR validation.';
}

/** What to do about each failed check, in report order. A passed or absent check adds nothing. */
export function buildRecommendations(ctx: AuditContext, results: AuditCheckResult[]): string[] {
  // The first check that `matches`, when it ran and failed.
  const failed = (matches: (r: AuditCheckResult) => boolean): AuditCheckResult | undefined => {
    const check = results.find(matches);
    return check && !check.passed ? check : undefined;
  };
  const named = (name: string) => failed((r) => r.name === name);
  const keys = named('private key and secret hygiene in .gitignore');
  const advice = [
    named('AGENTS.md present') &&
      'Create an AGENTS.md in project root enforcing Fredo QA Skills rules for AI assistants.',
    named('.qa-exceptions.yaml present') &&
      'Review and renew or remove expired exceptions in .qa-exceptions.yaml.',
    named('LICENSE file present') &&
      'Add a LICENSE or COPYING file in project root declaring usage and distribution terms.',
    failed((r) => r.name === 'security.txt present' || r.name === 'SECURITY.md present') &&
      (ctx.stack.isWebProject
        ? 'Generate public/.well-known/security.txt with RFC 9116 Contact and Expires directives.'
        : 'Add a SECURITY.md file at repository root with responsible vulnerability disclosure instructions.'),
    keys &&
      (keys.severity === 'blocker'
        ? 'Remove unignored private key or certificate files from the workspace root immediately.'
        : 'Add pattern rules to .gitignore ignoring private key and credential files (*.pem, *.key, *.p12).'),
    failed((r) => r.category === 'quality' && r.name.includes('qa:')) &&
      ctx.stack.isNode &&
      'Add "qa:starter" and "qa:standard" scripts to package.json for local and CI parity.',
    named('automated test suite declared') &&
      'Declare an automated test runner script in package manifest or provide a tests/ directory.',
    named('dependency lockfile present') &&
      ctx.stack.hasManifest &&
      'Commit a dependency lockfile (e.g. pnpm-lock.yaml, Cargo.lock, go.sum) for reproducible dependency resolution.',
    named('CI workflow definition present') && ciRecommendation(ctx),
  ];
  return advice.filter((text): text is string => typeof text === 'string');
}
