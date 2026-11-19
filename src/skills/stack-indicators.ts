/**
 * Skills routing catalog: which qa-* IDs map to stack presence.
 * Path presence for languages/web comes from audit markers; skills-only path groups live here.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBytesBounded } from '../security/path-guard.js';

const BYTES_PER_KIB = 1024;
const MAX_STACK_SKILLS_KIB = 64;
const MAX_STACK_SKILLS_BYTES = MAX_STACK_SKILLS_KIB * BYTES_PER_KIB;
const STACK_ID = /^[a-z][a-z0-9-]*$/u;
const MARKER_ID = /^[a-z][a-zA-Z0-9]*$/u;
const SKILL_ID = /^[a-z][a-z0-9-]*$/u;

const STACK_SKILLS_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'stack-skills.json',
);

interface LanguageRoute {
  readonly marker: string;
  readonly skills: readonly string[];
}

interface PathGroup {
  readonly skills: readonly string[];
  readonly files: readonly string[];
  readonly dirs: readonly string[];
}

interface ProceduralSkills {
  readonly bash: string;
  readonly mcp: string;
  readonly php: string;
}

interface StackSkillsCatalog {
  readonly core: readonly string[];
  readonly languages: Readonly<Record<string, LanguageRoute>>;
  readonly auditSignals: { readonly web: readonly string[] };
  readonly pathGroups: Readonly<Record<string, PathGroup>>;
  readonly procedural: ProceduralSkills;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function parseSkillList(value: unknown, label: string): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isNonEmptyString)) {
    throw new Error(`${label} must be a non-empty string array`);
  }
  for (const id of value) {
    if (!SKILL_ID.test(id)) {
      throw new Error(`${label} has an invalid skill id: ${JSON.stringify(id)}`);
    }
  }
  return Object.freeze([...value]);
}

function parsePathList(value: unknown, label: string): readonly string[] {
  if (!(Array.isArray(value) && value.every(isNonEmptyString))) {
    throw new Error(`${label} must be a string array`);
  }
  return Object.freeze([...value]);
}

function parseLanguageRoute(value: unknown, stack: string): LanguageRoute {
  if (!isPlainObject(value)) {
    throw new Error(`languages.${stack} must be an object`);
  }
  if (!(isNonEmptyString(value.marker) && MARKER_ID.test(value.marker))) {
    throw new Error(`languages.${stack}.marker must be a camelCase marker id`);
  }
  return Object.freeze({
    marker: value.marker,
    skills: parseSkillList(value.skills, `languages.${stack}.skills`),
  });
}

function parsePathGroup(value: unknown, id: string): PathGroup {
  if (!isPlainObject(value)) {
    throw new Error(`pathGroups.${id} must be an object`);
  }
  const files = parsePathList(value.files, `pathGroups.${id}.files`);
  const dirs = parsePathList(value.dirs, `pathGroups.${id}.dirs`);
  if (files.length === 0 && dirs.length === 0) {
    throw new Error(`pathGroups.${id} must list at least one file or directory`);
  }
  return Object.freeze({
    skills: parseSkillList(value.skills, `pathGroups.${id}.skills`),
    files,
    dirs,
  });
}

function parseLanguages(value: unknown): Readonly<Record<string, LanguageRoute>> {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    throw new Error('languages must be a non-empty object');
  }
  const languages: Record<string, LanguageRoute> = {};
  for (const [stack, route] of Object.entries(value)) {
    if (!STACK_ID.test(stack)) {
      throw new Error(`languages has an invalid stack id: ${JSON.stringify(stack)}`);
    }
    languages[stack] = parseLanguageRoute(route, stack);
  }
  return Object.freeze(languages);
}

function parsePathGroups(value: unknown): Readonly<Record<string, PathGroup>> {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    throw new Error('pathGroups must be a non-empty object');
  }
  const pathGroups: Record<string, PathGroup> = {};
  for (const [id, group] of Object.entries(value)) {
    if (!STACK_ID.test(id)) {
      throw new Error(`pathGroups has an invalid id: ${JSON.stringify(id)}`);
    }
    pathGroups[id] = parsePathGroup(group, id);
  }
  return Object.freeze(pathGroups);
}

function parseProcedural(value: unknown): ProceduralSkills {
  if (!isPlainObject(value)) {
    throw new Error('procedural must be an object');
  }
  for (const key of ['bash', 'mcp', 'php'] as const) {
    if (!(isNonEmptyString(value[key]) && SKILL_ID.test(value[key]))) {
      throw new Error(`procedural.${key} must be a skill id`);
    }
  }
  return Object.freeze({
    bash: value.bash as string,
    mcp: value.mcp as string,
    php: value.php as string,
  });
}

/** Parse stack-skills.json (exported so invalid shapes are unit-testable). */
function parseStackSkills(raw: string): StackSkillsCatalog {
  if (raw.length === 0) {
    throw new Error('skills/stack-skills.json is missing or exceeds the size limit');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error('skills/stack-skills.json is not valid JSON', { cause: error });
  }
  if (!isPlainObject(parsed)) {
    throw new Error('skills/stack-skills.json root must be an object');
  }
  if (!isPlainObject(parsed.auditSignals)) {
    throw new Error('auditSignals must be an object');
  }
  return Object.freeze({
    core: parseSkillList(parsed.core, 'core'),
    languages: parseLanguages(parsed.languages),
    auditSignals: Object.freeze({
      web: parseSkillList(parsed.auditSignals.web, 'auditSignals.web'),
    }),
    pathGroups: parsePathGroups(parsed.pathGroups),
    procedural: parseProcedural(parsed.procedural),
  });
}

/** Load and parse a stack-skills file (exported so missing-file paths are unit-testable). */
function loadStackSkillsFrom(absolute: string): StackSkillsCatalog {
  let bytes: Buffer;
  try {
    bytes = readBytesBounded(absolute, MAX_STACK_SKILLS_BYTES);
  } catch (error) {
    throw new Error('skills/stack-skills.json is missing or exceeds the size limit', {
      cause: error,
    });
  }
  return parseStackSkills(bytes.toString('utf8'));
}

const STACK_SKILLS = loadStackSkillsFrom(STACK_SKILLS_PATH);

/** Skills every project keeps (also used by prune). */
const CORE_SKILL_IDS: readonly string[] = STACK_SKILLS.core;

export type { PathGroup };
/** @public Test helpers for catalog shape and load failure paths. */
export { CORE_SKILL_IDS, loadStackSkillsFrom, parseStackSkills, STACK_SKILLS };
