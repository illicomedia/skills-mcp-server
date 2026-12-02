/** Where a project keeps its installed skills, and where prune archives the ones it no longer needs. */

/** `.agents/skills`, as path parts: installed skills, one folder each. */
export const SKILLS_DIR = Object.freeze(['.agents', 'skills'] as const);

/** `.agents/.archive`, as path parts: skill folders prune moved away. */
export const ARCHIVE_DIR = Object.freeze(['.agents', '.archive'] as const);
