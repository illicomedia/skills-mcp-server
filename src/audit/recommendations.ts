import type { AuditCheck, CheckId } from './checks.js';
import type { AuditContext, GitForge } from './context.types.js';
import type { AuditCheckResult } from './report.types.js';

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

function qaGatesRecommendation(ctx: AuditContext): string {
  if (ctx.stack.isNode) {
    return 'Add "qa:starter" and "qa:standard" scripts to package.json, or a Makefile / scripts/qa.sh.';
  }
  if (ctx.stack.isRust) {
    return 'Add clippy/rustfmt/deny.toml, a Makefile, or scripts/qa.sh for Rust quality gates.';
  }
  if (ctx.stack.isGo) {
    return 'Add golangci-lint or staticcheck config, a Makefile, or scripts/qa.sh for Go quality gates.';
  }
  if (ctx.stack.isPython) {
    return 'Add ruff/flake8/tox/nox config, a Makefile, or scripts/qa.sh for Python quality gates.';
  }
  if (ctx.stack.isJava) {
    return 'Add checkstyle.xml, scripts/qa.sh, or a Makefile for Java quality gates.';
  }
  if (ctx.stack.isPhp) {
    return 'Add phpcs/php-cs-fixer config, scripts/qa.sh, or a Makefile for PHP quality gates.';
  }
  if (ctx.stack.isCpp) {
    return 'Add CMakeLists.txt, meson.build, a Makefile, or scripts/qa.sh for C/C++ quality gates.';
  }
  if (ctx.stack.isBash) {
    return 'Add scripts/qa.sh or a Makefile for Shell quality gates (ShellCheck, bats).';
  }
  return 'Add a canonical local QA runner (scripts/qa.sh or Makefile) for quality gates.';
}

/** The advice: a text, or how to word it for this project (null: nothing to advise). */
type AdviceText = string | ((ctx: AuditContext, check: AuditCheckResult) => string | null);

/** One piece of advice: the check it answers when that check fails, and how it is worded. */
class Advice {
  readonly #answers: CheckId;
  readonly #text: AdviceText;

  constructor(answers: CheckId, text: AdviceText) {
    this.#answers = answers;
    this.#text = text;
  }

  /** The advice for this audit, or null when its check passed, did not run, or needs none here. */
  textFor(ctx: AuditContext, checks: readonly AuditCheck[]): string | null {
    const check = checks.find(({ id }) => id === this.#answers)?.result;
    if (!check || check.passed) {
      return null;
    }
    return typeof this.#text === 'string' ? this.#text : this.#text(ctx, check);
  }
}

/** What to do about each failed check, in report order. */
const ADVICE: readonly Advice[] = [
  new Advice(
    'agents-md',
    'Create an AGENTS.md in project root enforcing Fredo QA Skills rules for AI assistants.',
  ),
  new Advice(
    'qa-exceptions',
    'Review and renew or remove expired exceptions in .qa-exceptions.yaml, and keep it a readable text file under 1 MiB with real dates.',
  ),
  new Advice(
    'license',
    'Add a LICENSE or COPYING file in project root declaring usage and distribution terms.',
  ),
  new Advice('disclosure-policy', (ctx) =>
    ctx.stack.isWebProject
      ? 'Generate public/.well-known/security.txt with RFC 9116 Contact and Expires directives.'
      : 'Add a SECURITY.md file at repository root with responsible vulnerability disclosure instructions.',
  ),
  new Advice(
    'env-ignored',
    'Add .env to .gitignore so local secrets and environment files are not committed.',
  ),
  new Advice('key-hygiene', (_ctx, check) =>
    check.severity === 'blocker'
      ? 'Remove unignored private key or certificate files from the workspace root immediately.'
      : 'Add pattern rules to .gitignore ignoring private key and credential files (*.pem, *.key, *.p12).',
  ),
  new Advice(
    'license-file-ignored',
    'Add .qa-license.json to .gitignore so the license file is not committed to the repository.',
  ),
  new Advice('qa-gates', qaGatesRecommendation),
  new Advice(
    'type-check',
    'Configure a type-check or static analysis tool for this stack (tsc, mypy, PHPStan, or equivalent).',
  ),
  new Advice(
    'test-suite',
    'Declare an automated test runner script in package manifest or provide a tests/ directory.',
  ),
  new Advice('lockfile', (ctx) =>
    ctx.stack.hasManifest
      ? 'Commit a dependency lockfile (e.g. pnpm-lock.yaml, Cargo.lock, go.sum) for reproducible dependency resolution.'
      : null,
  ),
  new Advice('ci-workflow', ciRecommendation),
];

/** What to do about each failed check, in report order. A passed or absent check adds nothing. */
export function buildRecommendations(ctx: AuditContext, checks: readonly AuditCheck[]): string[] {
  return ADVICE.map((advice) => advice.textFor(ctx, checks)).filter(
    (text): text is string => text !== null,
  );
}
