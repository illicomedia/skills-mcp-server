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

/** The check an advice answers: its name, one of several names, or a test on the check. */
type CheckMatch = string | readonly string[] | ((check: AuditCheckResult) => boolean);

/** The advice: a text, or how to word it for this project (null: nothing to advise). */
type AdviceText = string | ((ctx: AuditContext, check: AuditCheckResult) => string | null);

/** One piece of advice: the failed check it answers, and how it is worded. */
class Advice {
  readonly #answers: (check: AuditCheckResult) => boolean;
  readonly #text: AdviceText;

  constructor(match: CheckMatch, text: AdviceText) {
    this.#answers = Advice.#matcher(match);
    this.#text = text;
  }

  /** The advice for this audit, or null when its check passed, did not run, or needs none here. */
  textFor(ctx: AuditContext, results: readonly AuditCheckResult[]): string | null {
    // The first check this advice answers, when it ran and failed.
    const check = results.find(this.#answers);
    if (!check || check.passed) {
      return null;
    }
    return typeof this.#text === 'string' ? this.#text : this.#text(ctx, check);
  }

  static #matcher(match: CheckMatch): (check: AuditCheckResult) => boolean {
    if (typeof match === 'function') {
      return match;
    }
    const names: readonly string[] = typeof match === 'string' ? [match] : match;
    return (check) => names.includes(check.name);
  }
}

/** What to do about each failed check, in report order. */
const ADVICE: readonly Advice[] = [
  new Advice(
    'AGENTS.md present',
    'Create an AGENTS.md in project root enforcing Fredo QA Skills rules for AI assistants.',
  ),
  new Advice(
    '.qa-exceptions.yaml present',
    'Review and renew or remove expired exceptions in .qa-exceptions.yaml.',
  ),
  new Advice(
    'LICENSE file present',
    'Add a LICENSE or COPYING file in project root declaring usage and distribution terms.',
  ),
  new Advice(['security.txt present', 'SECURITY.md present'], (ctx) =>
    ctx.stack.isWebProject
      ? 'Generate public/.well-known/security.txt with RFC 9116 Contact and Expires directives.'
      : 'Add a SECURITY.md file at repository root with responsible vulnerability disclosure instructions.',
  ),
  new Advice('private key and secret hygiene in .gitignore', (_ctx, check) =>
    check.severity === 'blocker'
      ? 'Remove unignored private key or certificate files from the workspace root immediately.'
      : 'Add pattern rules to .gitignore ignoring private key and credential files (*.pem, *.key, *.p12).',
  ),
  new Advice(
    (check) => check.category === 'quality' && check.name.includes('qa:'),
    (ctx) =>
      ctx.stack.isNode
        ? 'Add "qa:starter" and "qa:standard" scripts to package.json for local and CI parity.'
        : null,
  ),
  new Advice(
    'automated test suite declared',
    'Declare an automated test runner script in package manifest or provide a tests/ directory.',
  ),
  new Advice('dependency lockfile present', (ctx) =>
    ctx.stack.hasManifest
      ? 'Commit a dependency lockfile (e.g. pnpm-lock.yaml, Cargo.lock, go.sum) for reproducible dependency resolution.'
      : null,
  ),
  new Advice('CI workflow definition present', ciRecommendation),
];

/** What to do about each failed check, in report order. A passed or absent check adds nothing. */
export function buildRecommendations(ctx: AuditContext, results: AuditCheckResult[]): string[] {
  return ADVICE.map((advice) => advice.textFor(ctx, results)).filter(
    (text): text is string => text !== null,
  );
}
