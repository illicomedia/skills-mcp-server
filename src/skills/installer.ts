import path from 'node:path';
import process from 'node:process';
import { validateLicense } from '../license/license.js';
import { generateCanaryWatermark, provenanceId } from '../license/watermark.js';
import { PRICING_URL } from '../links.js';
import {
  isSymbolicLink,
  makeDirInside,
  unlinkInside,
  validateSafeProjectPath,
  validateSafeWriteTarget,
  writeTextInside,
} from '../security/path-guard.js';
import type { LicenseValidationResult, SkillMetadata, SkillTier } from '../types.js';
import { findSkill, loadSkillContent, loadSkillLicense } from './catalog.js';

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

function failure(skillId: string, error: unknown): InstallSkillResult {
  return {
    success: false,
    skillId,
    installedFiles: [],
    message: `Failed to install skill '${skillId}': ${(error as Error).message}`,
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
 * Writes SKILL.md (a paid one under its provenance watermark) and LICENSE. A symlink in place of
 * the skill folder is removed as a link first, so the files never land where it points.
 */
function writeSkill(
  root: string,
  plan: InstallPlan,
  license: LicenseValidationResult,
  sources: { skill: string; projectPath: string },
): void {
  const { meta, targetDir, skillFilePath, licenseFilePath } = plan;
  try {
    if (isSymbolicLink(targetDir)) {
      unlinkInside(root, targetDir);
    }
  } catch {
    // Not an existing file or symlink
  }
  makeDirInside(root, targetDir);
  const skillContent =
    meta.tier === 'free'
      ? sources.skill
      : `${generateCanaryWatermark(provenanceId(license), meta.id)}\n\n${sources.skill}`;
  writeTextInside(root, skillFilePath, skillContent);
  writeTextInside(root, licenseFilePath, loadSkillLicense(meta.id, license, sources.projectPath));
}

export interface InstallSkillResult {
  success: boolean;
  skillId: string;
  skillName?: string;
  tier?: SkillTier;
  installedFiles: string[];
  targetDirectory?: string;
  message: string;
  requiresAuth?: boolean;
  requiredTier?: SkillTier;
  promptRecommendation?: string;
  previewOnly?: boolean;
  requiresConfirmation?: boolean;
}

export interface InstallSkillOptions {
  confirm?: boolean;
}

/**
 * Installs a specific skill into the workspace .agents/skills/<id>/ folder.
 * Enforces authentication and active entitlement for Pro and Enterprise skills.
 * Requires explicit confirm: true to perform disk writes (safe preview by default).
 */
export function installSkill(
  skillId: string,
  projectPath: string = process.cwd(),
  licenseOverride?: LicenseValidationResult,
  options?: InstallSkillOptions,
): InstallSkillResult {
  let root: string;
  try {
    root = validateSafeProjectPath(projectPath, 'install_skill');
  } catch (err) {
    return failure(skillId, err);
  }
  const meta = findSkill(skillId);
  if (!meta) {
    return {
      success: false,
      skillId,
      installedFiles: [],
      message: `Unknown skill '${skillId}'. Use 'list_skills' to view all available skills in the catalog.`,
    };
  }
  const license = licenseOverride || validateLicense(undefined, { projectRoot: root });
  const refusal = entitlementRefusal(meta, license);
  if (refusal) {
    return refusal;
  }
  const targetDir = path.join(root, '.agents', 'skills', skillId);
  const plan: InstallPlan = {
    meta,
    targetDir,
    skillFilePath: path.join(targetDir, 'SKILL.md'),
    licenseFilePath: path.join(targetDir, 'LICENSE'),
  };
  try {
    validateSafeWriteTarget(root, targetDir);
    // The skill source is resolved before any preview or write, so a missing skill never leaves
    // an empty directory or a synthesized SKILL.md behind.
    const skill = loadSkillContent(skillId, projectPath);
    if (!options?.confirm) {
      return previewResult(plan);
    }
    writeSkill(root, plan, license, { skill, projectPath });
  } catch (err) {
    return failure(skillId, err);
  }
  return {
    success: true,
    skillId,
    skillName: meta.name,
    tier: meta.tier,
    installedFiles: [plan.skillFilePath, plan.licenseFilePath],
    targetDirectory: targetDir,
    message: `Skill '${skillId}' (${meta.name}) successfully installed under ${meta.tier.toUpperCase()} tier with valid LICENSE.`,
    promptRecommendation: `Apply the quality gates in .agents/skills/${skillId}/SKILL.md to this codebase and verify compliance.`,
  };
}
