// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * The plan for who may change refs and deploy: the rulesets, and the deployment environment.
 * Each planner adds to `plan.changes` (what to apply) and `plan.drift` (what a person reviews).
 */

import { differences, rulesetWords, same, sorted, yesNo } from './words.mjs';

/** Splits "tag:v*" into its type and its name. */
const POLICY_SEPARATOR = /:(?<name>.*)/u;

/** GitHub's built-in "Repository admin" role, as a ruleset bypass actor. */
const ADMIN_ROLE_ID = 5;
const ADMIN_BYPASS = {
  actor_id: ADMIN_ROLE_ID,
  actor_type: 'RepositoryRole',
  bypass_mode: 'always',
};

function desiredRulesetShape(declared) {
  return {
    target: declared.target,
    enforcement: 'active',
    include: sorted(declared.include),
    exclude: [],
    rules: sorted(declared.rules),
    bypass: declared.bypassAdmins ? ['RepositoryRole:5:always'] : [],
  };
}

function rulesetBody(declared) {
  return {
    name: declared.name,
    target: declared.target,
    enforcement: 'active',
    conditions: { ref_name: { include: declared.include, exclude: [] } },
    rules: declared.rules.map((type) => ({ type })),
    bypass_actors: declared.bypassAdmins ? [ADMIN_BYPASS] : [],
  };
}

/** The environment rows that differ, or the whole environment when it does not exist. */
function environmentRows(env, actual, prefix) {
  if (!actual) {
    return [
      { path: prefix, actual: '(missing)', required: `reviewers ${env.reviewers.join(', ')}` },
    ];
  }
  return differences(prefix, [
    ['required reviewers', actual.reviewers.join(', ') || 'none', sorted(env.reviewers).join(', ')],
    [
      'reviewers may approve their own runs',
      yesNo(!actual.preventSelfReview),
      yesNo(!env.preventSelfReview),
    ],
    ['administrators can bypass', yesNo(actual.adminsBypass), yesNo(env.adminsBypass)],
    ['only listed tags may deploy', yesNo(actual.customPolicies), 'yes'],
  ]);
}

export function planRulesets({ declared, state, repo, changes, drift }) {
  for (const ruleset of declared.rulesets) {
    const actual = state.rulesets.find((entry) => entry.name === ruleset.name);
    const wanted = desiredRulesetShape(ruleset);
    if (!actual) {
      changes.push({
        summary: `create ruleset "${ruleset.name}"`,
        rows: [
          {
            path: `rulesets › ${ruleset.name}`,
            actual: '(missing)',
            required: rulesetWords(wanted),
          },
        ],
        method: 'POST',
        path: `${repo}/rulesets`,
        body: rulesetBody(ruleset),
      });
    } else if (!same(actual.shape, wanted)) {
      changes.push({
        summary: `update ruleset "${ruleset.name}"`,
        rows: [
          {
            path: `rulesets › ${ruleset.name}`,
            actual: rulesetWords(actual.shape),
            required: rulesetWords(wanted),
          },
        ],
        method: 'PUT',
        path: `${repo}/rulesets/${actual.id}`,
        body: rulesetBody(ruleset),
      });
    }
  }
  const names = declared.rulesets.map((ruleset) => ruleset.name);
  for (const actual of state.rulesets.filter((entry) => !names.includes(entry.name))) {
    drift.push({
      path: `rulesets › ${actual.name}`,
      actual: rulesetWords(actual.shape),
      required: '(not declared: remove by hand if unwanted)',
    });
  }
}

export function planEnvironment({ declared, state, repo, changes, drift }) {
  const env = declared.environment;
  const path = `${repo}/environments/${encodeURIComponent(env.name)}`;
  const prefix = `environments › ${env.name}`;
  const actual = state.environment;
  const rows = environmentRows(env, actual, prefix);
  if (rows.length > 0) {
    changes.push({
      summary: `configure environment "${env.name}"`,
      rows,
      method: 'PUT',
      path,
      body: {
        wait_timer: 0,
        prevent_self_review: env.preventSelfReview,
        reviewers: env.reviewers.map((login) => ({ type: 'User', id: state.reviewerIds[login] })),
        can_admins_bypass: env.adminsBypass,
        deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
      },
    });
  }
  const policies = actual?.policies ?? [];
  for (const name of env.tagPolicies.filter((tag) => !policies.includes(`tag:${tag}`))) {
    changes.push({
      summary: `allow tags ${name} to deploy to "${env.name}"`,
      rows: [{ path: `${prefix} › tags allowed to deploy`, actual: '(missing)', required: name }],
      method: 'POST',
      path: `${path}/deployment-branch-policies`,
      body: { name, type: 'tag' },
    });
  }
  const declaredPolicies = env.tagPolicies.map((tag) => `tag:${tag}`);
  for (const policy of policies.filter((entry) => !declaredPolicies.includes(entry))) {
    const [type, name] = policy.split(POLICY_SEPARATOR);
    drift.push({
      path: `${prefix} › ${type === 'tag' ? 'tags' : 'branches'} allowed to deploy`,
      actual: name,
      required: '(not declared: only the declared tags may publish)',
    });
  }
}
