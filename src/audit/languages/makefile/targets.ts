/**
 * The targets a Makefile declares: the names before the colon of each rule line. Recipe lines
 * (indented by a tab), comments and variable assignments (`=`, `:=`, `::=`, `?=`, `+=`) are no
 * rules. The targets are only read, never run.
 */

/** A rule line: one or more target names, then `:` or `::`, but not `:=` or `::=`. */
const RULE_LINE = /^(?<names>[^\s:=#][^:=#]*?)\s*:(?!:?=)/u;

const LINE_END = /\r?\n/u;

const BLANKS = /\s+/u;

/** The targets of a Makefile's `text` (none without a Makefile: null). */
export function makefileTargets(text: string | null): ReadonlySet<string> {
  const targets = new Set<string>();
  for (const line of (text ?? '').split(LINE_END)) {
    const names = RULE_LINE.exec(line)?.groups?.names;
    for (const name of names?.split(BLANKS) ?? []) {
      targets.add(name);
    }
  }
  return targets;
}

/** Whether a target's name starts with one of `prefixes` (`test` holds test-unit and tests). */
export function declaresTarget(targets: ReadonlySet<string>, prefixes: readonly string[]): boolean {
  return [...targets].some((name) => prefixes.some((prefix) => name.startsWith(prefix)));
}
