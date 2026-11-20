import path from 'node:path';
import process from 'node:process';
import { validateLicense } from '../license/license.js';
import type { LicenseValidationResult } from '../license/license.types.js';
import { installedLicense } from '../license/templates.js';
import { ProvenanceWatermark } from '../license/watermark.js';
import { PRICING_URL } from '../links.js';
import { isSymbolicLink, ProjectRoot } from '../security/path-guard.js';
import { loadSkillFiles } from './catalog.js';
import type { SkillFiles, SkillMetadata, SkillTier } from './catalog.types.js';
import type { InstallSkillOptions, InstallSkillResult } from './installer.types.js';
import { updateNotice } from './integrity.js';
import { SKILL_CATALOG } from './skill-catalog.js';

/** A paid tier: the licenses that unlock it, and the wording of a refusal. */
interface PaidTier {
  accepts: readonly SkillTier[];
  kind: string;
  licenses: string;
  contact: string;
}

const PAID_TIERS: Partial<Record<SkillTier, PaidTier>> = {
  pro: {
    accepts: ['pro', 'enterprise'],
    kind: 'a Pro Production skill',
    licenses: 'Pro or Enterprise',
    contact: 'Purchase or manage licenses at',
  },
  enterprise: {
    accepts: ['enterprise'],
    kind: 'an Enterprise Assurance skill',
    licenses: 'Enterprise',
    contact: 'Contact enterprise licensing at',
  },
};

/** Format an unknown throw for install failures (exported for unit tests of both branches). */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function failure(skillId: string, error: unknown): InstallSkillResult {
  return {
    success: false,
    skillId,
    installedFiles: [],
    message: `Failed to install skill '${skillId}': ${errorMessage(error)}`,
  };
}

/** The refusal when the license does not cover a paid skill, or null when it may be installed. */
function entitlementRefusal(
  meta: SkillMetadata,
  license: LicenseValidationResult,
): InstallSkillResult | null {
  const paid = PAID_TIERS[meta.tier];
  if (!paid || paid.accepts.includes(license.tier)) {
    return null;
  }
  return {
    success: false,
    skillId: meta.id,
    skillName: meta.name,
    tier: meta.tier,
    installedFiles: [],
    requiresAuth: true,
    requiredTier: meta.tier,
    message:
      `Authentication required: '${meta.id}' (${meta.name}) is ${paid.kind}.\n` +
      `Current active tier: ${license.tier.toUpperCase()}.\n` +
      `To install, provide a signed ${paid.licenses} license file via the 'set_license_key' tool or at ~/.config/fredo-qa/license.json.\n` +
      `${paid.contact}: ${PRICING_URL}`,
  };
}

/** Where a skill's files go, and what is written there. */
interface InstallPlan {
  meta: SkillMetadata;
  targetDir: string;
  skillFilePath: string;
  licenseFilePath: string;
}

function previewResult({
  meta,
  targetDir,
  skillFilePath,
  licenseFilePath,
}: InstallPlan): InstallSkillResult {
  return {
    success: true,
    skillId: meta.id,
    skillName: meta.name,
    tier: meta.tier,
    installedFiles: [],
    targetDirectory: targetDir,
    previewOnly: true,
    requiresConfirmation: true,
    message:
      '[PREVIEW ONLY - 0 files written to disk]\n' +
      `Skill '${meta.id}' (${meta.name}) is prepared for installation under ${meta.tier.toUpperCase()} tier.\n` +
      `Target directory: ${targetDir}\n` +
      'Files planned:\n' +
      `  - ${skillFilePath} (declarative quality directives & HMAC provenance watermark)\n` +
      `  - ${licenseFilePath} (${meta.tier.toUpperCase()} legal notice)\n\n` +
      '⚠️ USER CONFIRMATION REQUIRED: Ask the developer for explicit confirmation in chat before modifying workspace files.\n' +
      `Call 'install_skill' with 'confirm: true' only after the developer explicitly approves.`,
    promptRecommendation: `Ask developer: "Would you like me to install '${meta.name}' (${meta.id}) into .agents/skills/${meta.id}/?"`,
  };
}

/**
 * Writes SKILL.md (a paid one under its provenance watermark) and the LICENSE it was published
 * with (a paid one with its activation lines). A symlink in place of the skill folder is removed
 * as a link first, so the files never land where it points.
 */
function writeSkill(
  root: ProjectRoot,
  plan: InstallPlan,
  license: LicenseValidationResult,
  files: SkillFiles,
): void {
  const { meta, targetDir, skillFilePath, licenseFilePath } = plan;
  try {
    if (isSymbolicLink(targetDir)) {
      root.unlink(targetDir);
    }
  } catch {
    // Not an existing file or symlink
  }
  root.makeDir(targetDir);
  const skillContent =
    meta.tier === 'free'
      ? files.skill
      : ProvenanceWatermark.forLicense(license, meta.id).applyTo(files.skill);
  root.writeText(skillFilePath, skillContent);
  root.writeText(licenseFilePath, installedLicense(meta, license, files.license));
}

/**
 * Installs a specific skill into the workspace .agents/skills/<id>/ folder.
 * Enforces authentication and active entitlement for Pro and Enterprise skills.
 * Requires explicit confirm: true to perform disk writes (safe preview by default).
 */
function installSkill(
  skillId: string,
  projectPath: string = process.cwd(),
  licenseOverride?: LicenseValidationResult,
  options?: InstallSkillOptions,
): InstallSkillResult {
  let root: ProjectRoot;
  try {
    root = new ProjectRoot(projectPath, 'install_skill');
  } catch (err) {
    return failure(skillId, err);
  }
  const catalog = options?.catalog ?? SKILL_CATALOG;
  const meta = catalog.find(skillId);
  if (!meta) {
    return {
      success: false,
      skillId,
      installedFiles: [],
      message: `Unknown skill '${skillId}'. Use 'list_skills' to view all available skills in the catalog.`,
    };
  }
  const license = licenseOverride || validateLicense(undefined, { projectRoot: root.path });
  const refusal = entitlementRefusal(meta, license);
  if (refusal) {
    return refusal;
  }
  const targetDir = root.join('.agents', 'skills', skillId);
  const plan: InstallPlan = {
    meta,
    targetDir,
    skillFilePath: path.join(targetDir, 'SKILL.md'),
    licenseFilePath: path.join(targetDir, 'LICENSE'),
  };
  let files: SkillFiles;
  try {
    root.checkWriteTarget(targetDir);
    // Both published files are resolved and verified before any preview or write, so a missing,
    // incomplete or altered skill never leaves an empty directory or a synthesized file behind.
    files = loadSkillFiles(skillId, projectPath, catalog);
    if (!options?.confirm) {
      return previewResult(plan);
    }
    writeSkill(root, plan, license, files);
  } catch (err) {
    return failure(skillId, err);
  }
  const notice = updateNotice(skillId, files);
  return {
    success: true,
    skillId,
    skillName: meta.name,
    tier: meta.tier,
    installedFiles: [plan.skillFilePath, plan.licenseFilePath],
    targetDirectory: targetDir,
    message:
      `Skill '${skillId}' (${meta.name}) version ${files.version} successfully installed under ${meta.tier.toUpperCase()} tier with valid LICENSE.` +
      (notice === null ? '' : `\n${notice}`),
    promptRecommendation: `Apply the quality gates in .agents/skills/${skillId}/SKILL.md to this codebase and verify compliance.`,
  };
}

export type { InstallSkillResult } from './installer.types.js';
/** @public Test helper for failure-message branches. */
export { errorMessage, installSkill };
