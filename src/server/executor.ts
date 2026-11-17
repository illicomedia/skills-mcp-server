import process from 'node:process';
import { runComplianceAudit } from '../audit/index.js';
import { type LicenseOptions, PROJECT_LICENSE_FILE, validateLicense } from '../license/license.js';
import { generateCanaryWatermark, provenanceId, withoutWatermark } from '../license/watermark.js';
import { HELP_URL, PRICING_URL } from '../links.js';
import { validateSafeProjectPath } from '../security/path-guard.js';
import { findSkill, getAvailableSkills, loadSkillContent } from '../skills/catalog.js';
import { SKILLS_CATALOG } from '../skills/catalog-data.js';
import { installSkill } from '../skills/installer.js';
import { pruneSkills } from '../skills/prune.js';
import { syncWorkspaceSkills } from '../skills/sync.js';
import type { LicenseValidationResult } from '../types.js';
import { SERVER_VERSION } from '../version.js';
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from './protocol.js';

type ToolArguments = Record<string, unknown>;

function projectPathOf(args: ToolArguments): string {
  return (args.project_path as string) || process.cwd();
}

function setLicenseKey(
  providedKey: string,
  license: LicenseValidationResult,
  sessionUpdated: boolean,
): string {
  if (providedKey === '') {
    throw new Error('license_key is empty: pass a signed license file path or its JSON content.');
  }
  return JSON.stringify(
    {
      status: license.valid ? 'AUTHENTICATED' : 'FREE_TIER_FALLBACK',
      tier: license.tier.toUpperCase(),
      customer: license.customerName || 'Community User',
      licenseId: license.licenseId ?? null,
      updatesUntil: license.updatesUntil ?? null,
      valid: license.valid,
      sessionUpdated,
      message: sessionUpdated
        ? license.message
        : `${license.message} The session license is unchanged.`,
    },
    null,
    2,
  );
}

/** What verify_license reports: the license works, its updates ended, or the free tier. */
function licenseStatus(license: LicenseValidationResult): 'ACTIVE' | 'UPDATES_ENDED' | 'FREE_TIER' {
  if (license.valid) {
    return 'ACTIVE';
  }
  return license.isExpired ? 'UPDATES_ENDED' : 'FREE_TIER';
}

function verifyLicense(targetLicense: LicenseValidationResult): string {
  return JSON.stringify(
    {
      status: licenseStatus(targetLicense),
      tier: targetLicense.tier.toUpperCase(),
      customer: targetLicense.customerName || 'Community User',
      licenseId: targetLicense.licenseId ?? null,
      updatesUntil: targetLicense.updatesUntil ?? null,
      fallbackMode: targetLicense.fallbackMode,
      message: targetLicense.message,
      portal: PRICING_URL,
    },
    null,
    2,
  );
}

function listSkills(args: ToolArguments, license: LicenseValidationResult): string {
  const accessibleIds = new Set(getAvailableSkills(license.tier).map((s) => s.id));
  const categoryFilter = args.category as string | undefined;
  const listed = categoryFilter
    ? SKILLS_CATALOG.filter((s) => s.category === categoryFilter)
    : SKILLS_CATALOG;
  const accessibleCount = listed.filter((s) => accessibleIds.has(s.id)).length;

  const advisory =
    accessibleCount < listed.length
      ? `\n> [!NOTE] ${license.message}\n> Skills marked 🔒 require a signed Pro or Enterprise license file (${PROJECT_LICENSE_FILE}). Plans: ${PRICING_URL}\n`
      : '';

  const cell = (value: string): string => value.replace(/\|/gu, '\\|').replace(/\s+/gu, ' ');
  const rows = listed.map((s) => {
    const access = accessibleIds.has(s.id)
      ? '✅ Available'
      : `🔒 Requires ${s.tier === 'enterprise' ? 'Enterprise' : 'Pro'} license`;
    return `| \`${s.id}\` | ${s.tier.toUpperCase()} | ${access} | ${s.category} | ${cell(s.name)}: ${cell(s.description)} |`;
  });
  const table = [
    '| Skill | Tier | Access | Category | Description |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');

  return `# Fredo QA Skills catalog (${accessibleCount} accessible under ${license.tier.toUpperCase()} plan, ${listed.length} listed)\n${advisory}\n${table}`;
}

function getSkillRules(args: ToolArguments, license: LicenseValidationResult): string {
  const skillId = args.skill_id as string;
  if (!findSkill(skillId)) {
    throw new Error(
      `Unknown skill '${skillId}'. Use 'list_skills' to view all available skills in the catalog.`,
    );
  }
  const skills = getAvailableSkills(license.tier);
  const skill = skills.find((s) => s.id === skillId);

  if (!skill) {
    return `# Access Restricted: ${skillId}\nThis skill is a commercial package requiring an active Pro or Enterprise license.\nCurrent tier: **${license.tier.toUpperCase()}**\n\n${license.message}\n\nTo unlock this skill, provide a signed license file with 'set_license_key' or visit:\n${PRICING_URL}`;
  }

  const content = loadSkillContent(
    skillId,
    args.project_path
      ? validateSafeProjectPath(args.project_path as string, 'get_skill_rules')
      : undefined,
  );
  const watermark = generateCanaryWatermark(provenanceId(license), skillId);

  return `${watermark}\n\n${withoutWatermark(content)}`;
}

function getVersion(license: LicenseValidationResult): string {
  return JSON.stringify(
    {
      version: SERVER_VERSION,
      package: '@illicomedia/skills-mcp-server',
      protocolVersion: LATEST_PROTOCOL_VERSION,
      supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
      nodeVersion: process.version,
      skillsCount: SKILLS_CATALOG.length,
      licenseTier: license.tier.toUpperCase(),
      helpUrl: HELP_URL,
    },
    null,
    2,
  );
}

/** What a tool call runs against: the session's license, how to replace it, its options. */
export interface ToolSession {
  licenseKey: string | undefined;
  setLicenseKey: (key: string) => void;
  licenseOptions?: LicenseOptions;
}

export const ToolExecutor = {
  execute(name: string, args: ToolArguments, session: ToolSession): string {
    const providedKey = typeof args.license_key === 'string' ? args.license_key.trim() : '';
    const license = validateLicense(providedKey || session.licenseKey, session.licenseOptions);
    // A license passed with a call is used for that call. It becomes the session license only when
    // it verifies, and never through verify_license, which only inspects.
    const sessionUpdated = providedKey !== '' && license.valid && name !== 'verify_license';
    if (sessionUpdated) {
      session.setLicenseKey(providedKey);
    }
    const confirm = args.confirm === true;

    switch (name) {
      case 'set_license_key':
        return setLicenseKey(providedKey, license, sessionUpdated);
      case 'verify_license':
        return verifyLicense(license);
      case 'list_skills':
        return listSkills(args, license);
      case 'get_skill_rules':
        return getSkillRules(args, license);
      case 'install_skill':
        return JSON.stringify(
          installSkill(args.skill_id as string, projectPathOf(args), license, { confirm }),
          null,
          2,
        );
      case 'sync_workspace_skills':
        return syncWorkspaceSkills(
          projectPathOf(args),
          args.skills as string[] | undefined,
          license,
          {
            confirm,
          },
        ).summaryMessage;
      case 'prune_skills':
        return pruneSkills(projectPathOf(args), {
          confirm,
          keepSkills: args.keep_skills as string[] | undefined,
        }).summaryMessage;
      case 'quick_check':
        return JSON.stringify(runComplianceAudit(projectPathOf(args), { confirm }), null, 2);
      case 'get_version':
        return getVersion(license);
      default:
        throw new Error(`Unsupported tool: ${name}`);
    }
  },
};
