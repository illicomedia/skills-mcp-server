import process from 'node:process';
import { validateLicense } from '../license/license.js';
import type { LicenseValidationResult } from '../license/license.types.js';
import { PRICING_URL } from '../links.js';
import { validateSafeProjectPath } from '../security/path-guard.js';
import type { SkillTier } from './catalog.types.js';
import { type InstallSkillResult, installSkill } from './installer.js';
import { detectProjectSkills } from './stack-detection.js';

/** Where each requested skill ended up. */
interface SyncOutcome {
  installed: InstallSkillResult[];
  skippedUnauthorized: InstallSkillResult[];
  failed: InstallSkillResult[];
}

function installAll(
  ids: string[],
  root: string,
  license: LicenseValidationResult,
  confirm: boolean,
): SyncOutcome {
  const outcome: SyncOutcome = { installed: [], skippedUnauthorized: [], failed: [] };
  for (const id of ids) {
    const result = installSkill(id, root, license, { confirm });
    if (result.success) {
      outcome.installed.push(result);
    } else if (result.requiresAuth) {
      outcome.skippedUnauthorized.push(result);
    } else {
      outcome.failed.push(result);
    }
  }
  return outcome;
}

/** The Markdown answer: what was (or would be) installed, skipped or not installed, and what next. */
function syncSummary(
  root: string,
  tier: SkillTier,
  { installed, skippedUnauthorized, failed }: SyncOutcome,
  confirmed: boolean,
): string {
  const sections = [
    confirmed
      ? '# Fredo QA Skills Workspace Sync\n\n'
      : '# [DRY-RUN PREVIEW] Fredo QA Skills Workspace Sync\n\n' +
        '> [!IMPORTANT] **0 files written to disk**. User agreement is required before modifying workspace files.\n\n',
    `Target: \`${root}\`\nActive Plan: **${tier.toUpperCase()}**\n\n`,
  ];
  if (installed.length > 0) {
    const title = confirmed ? 'Successfully Installed' : 'Skills Ready to Install';
    const mark = confirmed ? '✓' : '📋';
    const list = installed
      .map(
        (r) => `  - ${mark} **\`${r.skillId}\`** [${String(r.tier).toUpperCase()}]: ${r.skillName}`,
      )
      .join('\n');
    sections.push(`### ${title} (${installed.length}):\n${list}\n\n`);
  }
  if (skippedUnauthorized.length > 0) {
    const list = skippedUnauthorized
      .map(
        (r) =>
          `  - 🔒 **\`${r.skillId}\`** [${String(r.requiredTier).toUpperCase()}]: Authentication required (Use 'set_license_key')`,
      )
      .join('\n');
    sections.push(
      `### Requires Authentication (${skippedUnauthorized.length}):\n${list}\n\n` +
        '> [!WARNING] To unlock commercial skills, activate your license with the `set_license_key` tool.\n' +
        `> Purchase or manage licenses: ${PRICING_URL}\n\n`,
    );
  }
  if (failed.length > 0) {
    const list = failed.map((r) => `  - ✗ **\`${r.skillId}\`**: ${r.message}`).join('\n');
    sections.push(`### Not Installed (${failed.length}):\n${list}\n\n`);
  }
  sections.push(
    '### Next Steps for AI Agent:\n',
    confirmed
      ? '- Reference installed skills from `.agents/skills/<skill_id>/SKILL.md`\n' +
          '- Run relevant inner loop checks before commits\n'
      : `1. Ask the developer for explicit confirmation in the chat: "I detected the following QA skills for this repository (${installed.map((r) => r.skillId).join(', ')}). Would you like me to install them into .agents/skills/?"\n` +
          '2. Re-run `sync_workspace_skills` with `confirm: true` only after receiving user approval.\n',
  );
  return sections.join('');
}

export interface SyncWorkspaceOptions {
  confirm?: boolean;
}

export interface SyncWorkspaceResult {
  projectPath: string;
  activeTier: SkillTier;
  installed: InstallSkillResult[];
  skippedUnauthorized: InstallSkillResult[];
  /** Skills that could not be installed for another reason (e.g. no SKILL.md available). */
  failed: InstallSkillResult[];
  detectedSkills: string[];
  summaryMessage: string;
}

/**
 * Synchronizes workspace skills: either auto-detects or installs an explicit list.
 * Respects license tiers and reports auth requirements clearly.
 * Requires explicit confirm: true to perform disk writes (safe preview by default).
 */
export function syncWorkspaceSkills(
  projectPath: string = process.cwd(),
  requestedSkills?: string[],
  licenseOverride?: LicenseValidationResult,
  options?: SyncWorkspaceOptions,
): SyncWorkspaceResult {
  const root = validateSafeProjectPath(projectPath, 'sync_workspace_skills');
  const license = licenseOverride || validateLicense(undefined, { projectRoot: root });
  const confirmed = Boolean(options?.confirm);
  const skillsToInstall =
    requestedSkills && requestedSkills.length > 0 ? requestedSkills : detectProjectSkills(root);
  const outcome = installAll(skillsToInstall, root, license, confirmed);
  return {
    projectPath: root,
    activeTier: license.tier,
    ...outcome,
    detectedSkills: skillsToInstall,
    summaryMessage: syncSummary(root, license.tier, outcome, confirmed),
  };
}
