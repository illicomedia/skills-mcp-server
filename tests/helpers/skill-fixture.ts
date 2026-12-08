import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { publishedLicenseOf } from '../../dist/license/templates.js';
import { ProvenanceWatermark } from '../../dist/license/watermark.js';
import { SKILL_CATALOG, SkillCatalog } from '../../dist/skills/skill-catalog.js';
import { REPO_ROOT } from './paths.ts';

/** One skill of skills-catalog.json, as the import and its checks read it. */
interface CatalogSkill {
  id: string;
  tier: string;
  versions: { version: string; skill: string; license: string }[];
}

/** The file of the catalog this repository ships. */
const SHIPPED_CATALOG_FILE = path.join(REPO_ROOT, 'src', 'skills', 'skills-catalog.json');

/** The catalog this repository ships, parsed: a fresh copy each call, free to edit. */
function shippedCatalog(): { schemaVersion: number; skills: CatalogSkill[] } {
  return JSON.parse(fs.readFileSync(SHIPPED_CATALOG_FILE, 'utf8'));
}

/** The LICENSE text the fixtures publish with each skill. */
const PUBLISHED_TERMS = 'Published terms of the skill (test fixture)\n';

/** The SKILL.md text writeSkillSources publishes for `id`. */
function fixtureSkill(id: string): string {
  return `# ${id} (test fixture)\n`;
}

/**
 * The package ships no skill files, so installs need a real source on disk.
 * Writes `skills/<id>/SKILL.md` and its LICENSE under projectDir (a folder loadSkillFiles searches):
 * every published skill has both. FIXTURE_CATALOG pins exactly these texts.
 */
function writeSkillSources(
  projectDir: string,
  skillIds: string[] = SKILL_CATALOG.all.map((s) => s.id),
): void {
  for (const id of skillIds) {
    const dir = path.join(projectDir, 'skills', id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), fixtureSkill(id), 'utf-8');
    fs.writeFileSync(path.join(dir, 'LICENSE'), PUBLISHED_TERMS, 'utf-8');
  }
}

/** One published version a test pins: its texts, and its SemVer (1.0.0 by default). */
interface PinnedTexts {
  skill: string;
  license: string;
  version?: string;
}

const fingerprint = (text: string): string =>
  `sha3-512:${crypto.createHash('sha3-512').update(text, 'utf8').digest('hex')}`;

/**
 * The file of a catalog (skills-catalog.json): the shipped skills, each pinned to
 * the texts the tests publish. By default a skill has one version, 1.0.0, of fixtureSkill(id) and
 * PUBLISHED_TERMS; `pins` gives other texts, or several versions (newest first), per skill id.
 */
function catalogFiles(pins: Record<string, PinnedTexts[]> = {}): Record<string, string> {
  const skills = SKILL_CATALOG.all.map((skill) => {
    const texts = pins[skill.id] ?? [{ skill: fixtureSkill(skill.id), license: PUBLISHED_TERMS }];
    return {
      ...skill,
      versions: texts.map((pinned) => ({
        version: pinned.version ?? '1.0.0',
        skill: fingerprint(pinned.skill),
        license: fingerprint(pinned.license),
      })),
    };
  });
  const json = `${JSON.stringify({ schemaVersion: 1, skills }, null, 2)}\n`;
  return { 'skills-catalog.json': json };
}

/** A catalog of catalogFiles(pins), loaded the way the server loads its own. */
function fixtureCatalog(pins: Record<string, PinnedTexts[]> = {}): SkillCatalog {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-catalog-'));
  try {
    for (const [name, text] of Object.entries(catalogFiles(pins))) {
      fs.writeFileSync(path.join(dir, name), text);
    }
    return SkillCatalog.load(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The catalog that pins what writeSkillSources writes. */
const FIXTURE_CATALOG = fixtureCatalog();

/** The folders the server reads a skill from, under a project. */
function copyFolders(projectDir: string, id: string): string[] {
  return [
    ...['free', 'pro', 'enterprise'].map((tier) => path.join(projectDir, 'skills', tier, id)),
    path.join(projectDir, 'skills', id),
    path.join(projectDir, '.agents', 'skills', id),
  ];
}

function readFile(file: string): string | undefined {
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file, 'utf8') : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The pins that make every complete skill copy in `projectDir` (a readable SKILL.md and LICENSE)
 * a published version, newest first in folder order, compared as the server compares them (an
 * installed copy without its mark and activation lines). Skills with no copy keep the default pin.
 */
function pinsOf(projectDir: string): Record<string, PinnedTexts[]> {
  const pins: Record<string, PinnedTexts[]> = {};
  for (const { id } of SKILL_CATALOG.all) {
    const copies = copyFolders(projectDir, id)
      .map((folder) => ({
        skill: readFile(path.join(folder, 'SKILL.md')),
        license: readFile(path.join(folder, 'LICENSE')),
      }))
      .filter((copy): copy is PinnedTexts => copy.skill !== undefined && copy.license !== undefined)
      .map((copy) => ({
        skill: ProvenanceWatermark.removeFrom(copy.skill),
        license: publishedLicenseOf(copy.license),
      }));
    if (copies.length > 0) {
      pins[id] = copies.slice(0, 3).map((copy, index, kept) => ({
        ...copy,
        version: `1.0.${kept.length - 1 - index}`,
      }));
    }
  }
  return pins;
}

/**
 * A catalog that pins the skill copies `projectDir` holds now, so a test about something else
 * (empty files, paths, watermarks) runs with the fingerprint check on.
 */
function catalogTrusting(projectDir: string): SkillCatalog {
  return fixtureCatalog(pinsOf(projectDir));
}

/**
 * A private copy of the built package (dist/, package.json, LICENSE) whose catalog pins `pins`,
 * for end-to-end runs of a release built with that catalog. Returns its CLI; the caller removes
 * `root` when done.
 */
function copiedServer(pins: Record<string, PinnedTexts[]>): { root: string; cli: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fqa-package-'));
  fs.cpSync(path.join(REPO_ROOT, 'dist'), path.join(root, 'dist'), { recursive: true });
  for (const file of ['package.json', 'LICENSE']) {
    fs.copyFileSync(path.join(REPO_ROOT, file), path.join(root, file));
  }
  for (const [name, text] of Object.entries(catalogFiles(pins))) {
    fs.writeFileSync(path.join(root, 'dist', 'skills', name), text);
  }
  return { root, cli: path.join(root, 'dist', 'index.js') };
}

/** How many shipped skills each plan opens: free, pro (free and pro), enterprise (every one). */
function planCounts(): { free: number; pro: number; enterprise: number } {
  const { skills } = shippedCatalog();
  const free = skills.filter(({ tier }) => tier === 'free').length;
  return {
    free,
    pro: free + skills.filter(({ tier }) => tier === 'pro').length,
    enterprise: skills.length,
  };
}

export type { CatalogSkill };
export {
  catalogFiles,
  catalogTrusting,
  copiedServer,
  FIXTURE_CATALOG,
  fixtureCatalog,
  PUBLISHED_TERMS,
  pinsOf,
  planCounts,
  SHIPPED_CATALOG_FILE,
  shippedCatalog,
  writeSkillSources,
};
