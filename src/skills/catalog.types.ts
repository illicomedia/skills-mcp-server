/**
 * Catalog skill metadata (skills-catalog.json, read by skill-catalog.ts; APIs in catalog.ts).
 */

export type SkillTier = 'free' | 'pro' | 'enterprise';

/** @public */
export type SkillCategory = 'core' | 'language' | 'quality' | 'compliance' | 'enterprise';

/** One published version of a skill: its SemVer and the SHA3-512 of its SKILL.md and LICENSE. */
export interface SkillVersion {
  readonly version: string;
  /** "sha3-512:<hex>" of the published SKILL.md. */
  readonly skill: string;
  /** "sha3-512:<hex>" of the published LICENSE. */
  readonly license: string;
}

export interface SkillMetadata {
  readonly id: string;
  readonly name: string;
  readonly tier: SkillTier;
  readonly category: SkillCategory;
  readonly description: string;
  readonly rulesSummary: readonly string[];
  /** The published versions this build accepts, newest first (at most 3). */
  readonly versions: readonly SkillVersion[];
}

/** A skill's two files, read together from one folder (a download or an installed copy). */
export interface SkillCopy {
  /** The folder both files were read from. */
  readonly folder: string;
  /** SKILL.md: the rules (an installed paid copy carries its provenance mark on top). */
  readonly skill: string;
  /** LICENSE: the published terms (an installed paid copy carries its activation lines below). */
  readonly license: string;
}

/** A copy whose files match a published version of the catalog (see loadSkillFiles). */
export interface SkillFiles extends SkillCopy {
  /** The published version this copy is. */
  readonly version: string;
  /** The newest published version in the catalog. */
  readonly latest: string;
}
