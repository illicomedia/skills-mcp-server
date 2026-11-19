/**
 * Catalog skill metadata (static table in catalog-data.ts; APIs in catalog.ts).
 */

export type SkillTier = 'free' | 'pro' | 'enterprise';

/** @public */
export type SkillCategory = 'core' | 'language' | 'quality' | 'compliance' | 'enterprise';

export interface SkillMetadata {
  id: string;
  name: string;
  tier: SkillTier;
  category: SkillCategory;
  description: string;
  rulesSummary: string[];
}

/** A skill's published files, read together from one folder (see loadSkillFiles). */
export interface SkillFiles {
  /** The folder both files were read from. */
  folder: string;
  /** SKILL.md: the rules. */
  skill: string;
  /** LICENSE: the terms the skill was published with. */
  license: string;
}
