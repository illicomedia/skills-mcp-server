// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** Settings in plain words, for the PATH / ACTUAL / REQUIRED table, and the comparison helpers. */

/** The refs/tags/ or refs/heads/ prefix of a git ref. */
const REF_PREFIX = /^refs\/(?:tags|heads)\//u;
/** The "@*" suffix of an allowed-actions pattern. */
const ANY_VERSION_SUFFIX = /@\*$/u;

const RULE_WORDS = {
  creation: 'create',
  update: 'move',
  deletion: 'delete',
  non_fast_forward: 'force-push',
};

function refWords(ref) {
  if (ref === '~DEFAULT_BRANCH') {
    return 'the default branch';
  }
  return ref.replace(REF_PREFIX, '');
}

function bypassWords(bypass) {
  if (bypass.length === 0) {
    return 'nobody';
  }
  return bypass.map((actor) => (actor === 'RepositoryRole:5:always' ? 'admin' : actor)).join(', ');
}

/** UTF-16 code-unit order: a stable order for comparing lists, whatever the locale. */
const byCodeUnits = (a, b) => Number(a > b) - Number(a < b);

export const sorted = (values) => [...values].sort(byCodeUnits);
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const yesNo = (value) => (value ? 'yes' : 'no');
export const onOff = (value) => (value ? 'on' : 'off');

export const FORK_WORDS = {
  first_time_contributors_new_to_github: 'first-time contributors new to GitHub',
  first_time_contributors: 'first-time contributors',
  all_external_contributors: 'all outside contributors',
};

/** A ruleset in plain words: what it covers, what it blocks, who can bypass it. */
export function rulesetWords(shape) {
  const refs = shape.include.map(refWords).join(', ') || '(none)';
  const blocks = shape.rules.map((rule) => RULE_WORDS[rule] ?? rule).join(', ') || 'nothing';
  return `${shape.target === 'tag' ? 'tags' : 'branch'} ${refs}; blocks ${blocks}; bypass ${bypassWords(shape.bypass)}`;
}

/** A row per field that differs: the setting's path, its actual value, the required one. */
export function differences(prefix, fields) {
  return fields
    .filter(([, actual, required]) => actual !== required)
    .map(([label, actual, required]) => ({
      path: `${prefix} › ${label}`,
      actual: actual ?? '(unset)',
      required,
    }));
}

export function allowedWords(selected) {
  if (!selected) {
    return 'none listed';
  }
  const parts = [];
  if (selected.github_owned_allowed) {
    parts.push('GitHub-owned');
  }
  if (selected.verified_allowed) {
    parts.push('verified creators');
  }
  parts.push(
    ...sorted(selected.patterns_allowed ?? []).map((pattern) =>
      pattern.replace(ANY_VERSION_SUFFIX, ''),
    ),
  );
  return parts.join(', ') || 'none';
}
