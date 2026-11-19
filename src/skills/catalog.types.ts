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
