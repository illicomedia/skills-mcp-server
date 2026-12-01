/**
 * The targets a Makefile declares: the names before the colon of each rule line. Recipe lines
 * (indented by a tab), comments and variable assignments (`=`, `:=`, `::=`, `?=`, `+=`) are no
 * rules. The targets are only read, never run.
 */

/** A rule line: one or more target names, then `:` or `::`, but not `:=` or `::=`. */
const RULE_LINE = /^(?<names>[^\s:=#][^:=#]*?)\s*:(?!:?=)/u;

const LINE_END = /\r?\n/u;

const BLANKS = /\s+/u;

export function makefileTargets(text: string): ReadonlySet<string> {
  const targets = new Set<string>();
  for (const line of text.split(LINE_END)) {
    const names = RULE_LINE.exec(line)?.groups?.names;
    for (const name of names?.split(BLANKS) ?? []) {
      targets.add(name);
    }
  }
  return targets;
}
