/**
 * The skills this build knows: skills-catalog.json, written by the skills repository from its
 * published manifests and imported with each MCP release (owner, 2026-11-20). It is loaded once and
 * verified: its SHA3-512 pin (skills-catalog.json.sha3-512), its JSON Schema
 * (skills-catalog.schema.json, defined here and shared with the skills repository), then what a
 * schema cannot say: unique ids, and each skill's versions newest first.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBundledText } from '../assets/bundle-file.js';
import { JsonSchema } from '../assets/json-schema.js';
import { readVerifiedJson } from '../assets/verified-json.js';
import type { SkillMetadata, SkillTier, SkillVersion } from './catalog.types.js';

const SKILLS_DIR = path.dirname(fileURLToPath(import.meta.url));

const CATALOG_FILE = 'skills-catalog.json';

const SCHEMA_FILE = 'skills-catalog.schema.json';

/** Largest catalog accepted (25 skills take about 20 KiB). */
const MAX_CATALOG_BYTES = 1_048_576;

/** The skill tiers each license tier unlocks. */
const UNLOCKS: Readonly<Record<SkillTier, readonly SkillTier[]>> = {
  free: ['free'],
  pro: ['free', 'pro'],
  enterprise: ['free', 'pro', 'enterprise'],
};

/** skills-catalog.json, as its schema describes it. */
interface CatalogFile {
  readonly schemaVersion: 1;
  readonly skills: readonly SkillMetadata[];
}

/** The schema of every catalog, compiled once from the package's own copy. */
const SCHEMA = JsonSchema.compile(JSON.parse(readBundledText(SKILLS_DIR, SCHEMA_FILE)));

/** Whether version `a` is newer than `b` (both "x.y.z", as the schema guarantees). */
function isNewer(a: string, b: string): boolean {
  const [left, right] = [a.split('.').map(Number), b.split('.').map(Number)];
  const index = left.findIndex((part, i) => part !== right[i]);
  return index !== -1 && left[index] > right[index];
}

/** Throws unless every id is unique and every skill's versions are strictly newest first. */
function checkCatalog(skills: readonly SkillMetadata[]): void {
  const seen = new Set<string>();
  for (const { id, versions } of skills) {
    if (seen.has(id)) {
      throw new Error(`skills catalog: skill "${id}" is listed twice`);
    }
    seen.add(id);
    const misordered = versions.find(
      (version: SkillVersion, index) =>
        index > 0 && !isNewer(versions[index - 1].version, version.version),
    );
    if (misordered !== undefined) {
      throw new Error(`skills catalog: the versions of "${id}" are not strictly newest first`);
    }
  }
}

/**
 * A verified skill catalog. Built only by `load`, so holding one proves the catalog file passed
 * every check; its data is frozen.
 */
class SkillCatalog {
  /** Every skill, in the catalog's order. */
  readonly all: readonly SkillMetadata[];

  readonly #byId: ReadonlyMap<string, SkillMetadata>;

  private constructor(skills: readonly SkillMetadata[]) {
    this.all = skills;
    this.#byId = new Map(skills.map((skill) => [skill.id, skill]));
  }

  /** Reads and verifies `dir`/skills-catalog.json (the package's own by default); throws on any problem. */
  static load(dir: string = SKILLS_DIR): SkillCatalog {
    const file = readVerifiedJson<CatalogFile>(dir, CATALOG_FILE, SCHEMA, MAX_CATALOG_BYTES);
    checkCatalog(file.skills);
    return new SkillCatalog(file.skills);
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
