import fs from 'node:fs';
import path from 'node:path';
import { SKILL_CATALOG } from '../../dist/skills/skill-catalog.js';

/** The LICENSE text the fixtures publish with each skill. */
export const PUBLISHED_TERMS = 'Published terms of the skill (test fixture)\n';

/**
 * The package ships no skill files, so installs need a real source on disk.
 * Writes `skills/<id>/SKILL.md` and its LICENSE under projectDir (a folder loadSkillFiles searches):
 * every published skill has both.
 */
export function writeSkillSources(
  projectDir: string,
  skillIds: string[] = SKILL_CATALOG.all.map((s) => s.id),
): void {
  for (const id of skillIds) {
    const dir = path.join(projectDir, 'skills', id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `# ${id} (test fixture)\n`, 'utf-8');
    fs.writeFileSync(path.join(dir, 'LICENSE'), PUBLISHED_TERMS, 'utf-8');
  }
}
