import { runComplianceAudit } from '../../audit/run-audit.js';
import { READS_ANY_FOLDER } from './annotations.js';
import { confirmOf, projectPathOf } from './context.js';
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

function run({ args }: Parameters<ToolHandler['run']>[0]): string {
  return JSON.stringify(
    runComplianceAudit(projectPathOf(args), { confirm: confirmOf(args) }),
    null,
    2,
  );
}

const quickCheck: ToolHandler = {
  definition,
  title: 'Preflight QA audit',
  annotations: READS_ANY_FOLDER,
  run,
};

export { quickCheck };
