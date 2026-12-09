import { previewReport, runComplianceAudit } from '../../audit/run-audit.js';
import type { ToolArguments } from '../executor.types.js';
import { READS_ANY_FOLDER } from './annotations.js';
import { confirmOf, givenText, projectPathOf, quoted } from './context.js';
import { BOOLEAN, INTEGER, objectOf, oneOf, STRING, STRINGS } from './output-schema.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'quick_check',
  description:
    'Fast static preflight check for AI agents to discover repository stack, governance policies, and baseline scaffolding before modifying code. Returns detected stack, summary.ok (passing checks), summary.attention (failing checks), full results, and remediation recommendations. Verifies AGENTS.md, licensing, secret hygiene (.gitignore), dependency lockfile, and test runner declaration. Requires user agreement: set confirm: true to traverse project files; when false (default), returns a preview without scanning.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      project_path: {
        type: 'string',
        description: 'Path to the root directory of the project to check',
      },
      confirm: {
        type: 'boolean',
        description:
          'Explicit user confirmation to inspect repository and traverse directory tree. When false (default), returns a preview describing the audit scope without scanning the filesystem.',
      },
    },
    required: ['project_path'],
    additionalProperties: false as const,
  },
};

const CHECK = objectOf({
  category: STRING,
  name: STRING,
  passed: BOOLEAN,
  severity: oneOf('blocker', 'warning', 'info'),
  details: STRING,
});

/** The audit report (AuditReport): a preview before the user confirms, the full report after. */
const outputSchema = objectOf(
  {
    projectPath: STRING,
    timestamp: STRING,
    status: oneOf('ready', 'needs_attention'),
    prerequisites: STRING,
    score: INTEGER,
    scope: STRING,
    totalChecks: INTEGER,
    passedChecks: INTEGER,
    failedChecks: INTEGER,
    stack: objectOf({
      languages: STRINGS,
      isWebProject: BOOLEAN,
      isOfflineCliProject: BOOLEAN,
      hasLocalQaRunner: BOOLEAN,
      hasManifest: BOOLEAN,
      detectedForge: STRING,
    }),
    summary: objectOf({ ok: STRINGS, attention: STRINGS }),
    results: Object.freeze({ type: 'array', items: CHECK }),
    recommendations: STRINGS,
  },
  { previewOnly: BOOLEAN, requiresConfirmation: BOOLEAN, message: STRING },
);

function run({ args }: Parameters<ToolHandler['run']>[0]) {
  return runComplianceAudit(projectPathOf(args), { confirm: confirmOf(args) });
}

/** What the user is asked before the project is read (modern clients that can show a form). */
function question(project: string): string {
  return `Allow "quick_check" to read the files of ${quoted(project)} for its checks? Nothing is written.`;
}

/**
 * The answer of a call that failed or was refused: the preview report, nothing read, saying why.
 * Its path is the argument as given: it may be the one refused.
 */
function failure(args: ToolArguments, message: string) {
  const project = givenText(args, 'project_path');
  return { ...previewReport(project), requiresConfirmation: false, recommendations: [], message };
}

const quickCheck: ToolHandler = {
  question,
  failure,
  definition,
  title: 'Preflight QA audit',
  annotations: READS_ANY_FOLDER,
  outputSchema,
  run,
};

export { quickCheck };
