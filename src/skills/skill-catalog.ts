/**
 * The skills this build knows: skills-catalog.json, written by the skills repository and imported
 * with each release by scripts/import-skills-catalog.mjs, which checks it against
 * schemas/skills-catalog-v1.schema.json, unique ids and versions newest first (a test checks the
 * shipped copy the same way). The server reads it once, with a size cap, and freezes it.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTextBounded } from '../security/path-guard.js';
import type { SkillMetadata, SkillTier } from './catalog.types.js';

const SKILLS_DIR = path.dirname(fileURLToPath(import.meta.url));

const CATALOG_FILE = 'skills-catalog.json';

/** Largest catalog accepted (25 skills take about 20 KiB). */
const MAX_CATALOG_BYTES = 1_048_576;

/** The skill tiers each license tier unlocks. */
const UNLOCKS: Readonly<Record<SkillTier, readonly SkillTier[]>> = {
  free: ['free'],
  pro: ['free', 'pro'],
  enterprise: ['free', 'pro', 'enterprise'],
};

/** skills-catalog.json, as schemas/skills-catalog-v1.schema.json describes it. */
interface CatalogFile {
  readonly skills: readonly SkillMetadata[];
}

/** Freezes `value` and everything inside it. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const inner of Object.values(value)) {
      deepFreeze(inner);
    }
    Object.freeze(value);
  }
  return value;
}

/** The skill catalog: the skills by id, and what each license tier unlocks. Its data is frozen. */
class SkillCatalog {
  /** Every skill, in the catalog's order. */
  readonly all: readonly SkillMetadata[];

  readonly #byId: ReadonlyMap<string, SkillMetadata>;

  private constructor(skills: readonly SkillMetadata[]) {
    this.all = skills;
    this.#byId = new Map(skills.map((skill) => [skill.id, skill]));
  }

  /** Reads `dir`/skills-catalog.json (the package's own by default); throws when it cannot. */
  static load(dir: string = SKILLS_DIR): SkillCatalog {
    const text = readTextBounded(path.join(dir, CATALOG_FILE), MAX_CATALOG_BYTES);
    return new SkillCatalog(deepFreeze(JSON.parse(text) as CatalogFile).skills);
  }

  /** The skill `id`, or undefined. */
  find(id: string): SkillMetadata | undefined {
    return this.#byId.get(id);
  }

  /** Whether the catalog lists the skill `id`. */
  has(id: string): boolean {
    return this.#byId.has(id);
  }

  /** The skills a license of `tier` unlocks, in the catalog's order. */
  availableTo(tier: SkillTier): SkillMetadata[] {
    return this.all.filter((skill) => UNLOCKS[tier].includes(skill.tier));
  }
}

/** The catalog this build ships. */
const SKILL_CATALOG = SkillCatalog.load();

export { SKILL_CATALOG, SkillCatalog };
