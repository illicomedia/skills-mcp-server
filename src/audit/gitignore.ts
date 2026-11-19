import type { AuditContext } from './context.types.js';

const GLOB_CHARS = /[*?]/u;
const BYTE_ORDER_MARK = /^\uFEFF/u;
const TRAILING_CR = /\r$/u;
/** Trailing spaces, unless the last one is escaped (gitignore rule). */
const UNESCAPED_TRAILING_SPACES = /(?<!\\) +$/u;
/** A bracket or a backslash: the pattern needs the full matcher (we stay fail-closed). */
const CLASS_OR_ESCAPE = /[[\\]/u;
const HAS_SLASH = /\//u;
const DOUBLE_STAR_PREFIX = '**/';

/**
 * Reading .gitignore the way git does, for the audit's "is this secret kept out of git" checks.
 * Pure logic over the file's text: the audit context does the reading.
 */

/** The .gitignore that applies to the project root: its own, else the nearest one above it. */
function gitignoreOf(ctx: AuditContext): { content: string; fromParent: boolean } {
  const own = ctx.readFile('.gitignore');
  return own === null
    ? { content: ctx.readParentFile('.gitignore') ?? '', fromParent: true }
    : { content: own, fromParent: false };
}

/** One rule of a .gitignore, ready to match. `matches` is null when it cannot be evaluated. */
interface GitignoreRule {
  negated: boolean;
  anchored: boolean;
  folderOnly: boolean;
  /** Name rules match a single path segment; path rules match the relative path. */
  scope: 'name' | 'path';
  matches: ((value: string) => boolean) | null;
}

/** Escape one literal character for a RegExp character class / body. */
function escapeRegexChar(char: string): string {
  return char.replace(/[.+^${}()|]/gu, '\\$&');
}

/** A glob without "/", "[" or a backslash ("*" and "?" stop at "/"); plain names skip RegExp. */
function nameMatcher(pattern: string, ignoreCase: boolean): (name: string) => boolean {
  if (!GLOB_CHARS.test(pattern)) {
    const wanted = ignoreCase ? pattern.toLowerCase() : pattern;
    return (name) => (ignoreCase ? name.toLowerCase() : name) === wanted;
  }
  const body = pattern
    .split('')
    .map((char) => {
      if (char === '*') {
        return '[^/]*';
      }
      if (char === '?') {
        return '[^/]';
      }
      return escapeRegexChar(char);
    })
    .join('');
  const glob = new RegExp(`^${body}$`, ignoreCase ? 'i' : '');
  return (name) => glob.test(name);
}

const DOUBLE_STAR = '**';
const DOUBLE_STAR_SLASH = '**/';

/** One path-glob token at `index`: the regex fragment and how far to advance. */
function pathGlobToken(pattern: string, index: number): { fragment: string; next: number } {
  if (pattern.startsWith(DOUBLE_STAR_SLASH, index)) {
    return { fragment: '(?:.*/)?', next: index + DOUBLE_STAR_SLASH.length };
  }
  if (
    pattern.startsWith(DOUBLE_STAR, index) &&
    (index + DOUBLE_STAR.length === pattern.length || pattern[index + DOUBLE_STAR.length] === '/')
  ) {
    return { fragment: '.*', next: index + DOUBLE_STAR.length };
  }
  const char = pattern[index];
  if (char === '*') {
    return { fragment: '[^/]*', next: index + 1 };
  }
  if (char === '?') {
    return { fragment: '[^/]', next: index + 1 };
  }
  return { fragment: escapeRegexChar(char), next: index + 1 };
}

/**
 * Path globs with "/" but without "[" or "\\": "*" / "?" stay within a segment, "**" crosses
 * directories. Patterns that contain a slash are relative to the .gitignore directory.
 */
function pathMatcher(pattern: string, ignoreCase: boolean): (relPath: string) => boolean {
  let i = 0;
  let body = '^';
  while (i < pattern.length) {
    const token = pathGlobToken(pattern, i);
    body += token.fragment;
    i = token.next;
  }
  const glob = new RegExp(`${body}$`, ignoreCase ? 'i' : '');
  return (relPath) => glob.test(relPath);
}

/** One rule line (not blank, not a comment): its rule, or null when it applies to nothing here. */
function parseRule(line: string, fromParent: boolean): GitignoreRule | null {
  const negated = line.startsWith('!');
  let pattern = negated ? line.slice(1) : line;
  let anchored = false;
  if (pattern.startsWith('/')) {
    anchored = true;
    pattern = pattern.slice(1);
  }
  while (pattern.startsWith(DOUBLE_STAR_PREFIX)) {
    anchored = false;
    pattern = pattern.slice(DOUBLE_STAR_PREFIX.length);
  }
  const folderOnly = pattern.endsWith('/');
  if (folderOnly) {
    pattern = pattern.slice(0, -1);
  }
  if (pattern === '' || (anchored && fromParent)) {
    return null;
  }
  if (CLASS_OR_ESCAPE.test(pattern)) {
    return { negated, anchored, folderOnly, scope: 'name', matches: null };
  }
  if (HAS_SLASH.test(pattern)) {
    // Path patterns are relative to the .gitignore directory. From a parent .gitignore the
    // audited project's relative paths do not line up, so stay fail-closed.
    return {
      negated,
      anchored,
      folderOnly,
      scope: 'path',
      matches: fromParent ? null : pathMatcher(pattern, negated),
    };
  }
  return {
    negated,
    anchored,
    folderOnly,
    scope: 'name',
    matches: nameMatcher(pattern, negated),
  };
}

/**
 * The rules of a .gitignore, read the way git reads them: leading whitespace counts, trailing
 * spaces do not (unless escaped), CR and a leading BOM are dropped, "#" starts a comment. With
 * `fromParent` (rules from a .gitignore higher up), anchored rules belong to that folder and are
 * left out. A positive rule matches case-sensitively, a negation case-insensitively (git may run
 * with core.ignorecase), so neither choice can report a committed file as ignored.
 *
 * Rules are returned last first, since the last matching rule wins. A repeated line is kept once
 * (its last copy): identical rules decide alike, and this bounds the work on a large .gitignore.
 */
function parseRules(content: string, fromParent: boolean): GitignoreRule[] {
  const rules: GitignoreRule[] = [];
  const seen = new Set<string>();
  for (const raw of content.replace(BYTE_ORDER_MARK, '').split('\n').reverse()) {
    const line = raw.replace(TRAILING_CR, '').replace(UNESCAPED_TRAILING_SPACES, '');
    if (line !== '' && !line.startsWith('#') && !seen.has(line)) {
      seen.add(line);
      const rule = parseRule(line, fromParent);
      if (rule) {
        rules.push(rule);
      }
    }
  }
  return rules;
}

const parsed = new WeakMap<AuditContext, GitignoreRule[]>();

/**
 * What one rule says about a path: ignored (true), not ignored (false), or nothing (null). A rule
 * that cannot be evaluated never ignores; as a negation it restores the path (fail closed).
 */
function ruleDecision(
  rule: GitignoreRule,
  relPath: string,
  segments: string[],
  folders: string[],
): boolean | null {
  if (rule.matches === null) {
    return rule.negated ? false : null;
  }
  if (rule.scope === 'path') {
    const candidates = rule.folderOnly
      ? folders.map((_, index) => segments.slice(0, index + 1).join('/'))
      : [relPath];
    return candidates.some(rule.matches) ? !rule.negated : null;
  }
  const names = rule.folderOnly ? folders : segments;
  const candidates = rule.anchored ? names.slice(0, 1) : names;
  return candidates.some(rule.matches) ? !rule.negated : null;
}

/** The .gitignore rules of the audited project, read and parsed once per audit. */
export function gitignoreRules(ctx: AuditContext): readonly GitignoreRule[] {
  let rules = parsed.get(ctx);
  if (!rules) {
    const { content, fromParent } = gitignoreOf(ctx);
    rules = parseRules(content, fromParent);
    parsed.set(ctx, rules);
  }
  return rules;
}

/**
 * Whether git would ignore `relPath` (a file, relative to the audited project). The last matching
 * rule wins; a rule without "/" matches the file's name or any folder above it, an anchored one
 * only the top entry, a folder rule ("name/") only folders. Path patterns with "/" (no "[" / "\\")
 * match the relative path from the .gitignore directory.
 *
 * Fail closed: a rule that cannot be evaluated ("[...]", a backslash) never counts as ignoring the
 * file, and such a negation restores it.
 */
export function isIgnored(rules: readonly GitignoreRule[], relPath: string): boolean {
  const segments = relPath.split('/');
  const folders = segments.slice(0, -1);
  // Rules come last first: the first one that decides is the one git would apply.
  for (const rule of rules) {
    const decision = ruleDecision(rule, relPath, segments, folders);
    if (decision !== null) {
      return decision;
    }
  }
  return false;
}
