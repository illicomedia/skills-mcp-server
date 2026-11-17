// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * The plan for the repository itself: Actions permissions, security toggles and features.
 * Each planner adds to `plan.changes` (what to apply) and `plan.drift` (what a person reviews).
 */

import { allowedWords, differences, FORK_WORDS, onOff, same, sorted, yesNo } from './words.mjs';

const FEATURE_FLAGS = [
  ['hasIssues', 'has_issues', 'issues enabled'],
  ['hasProjects', 'has_projects', 'projects enabled'],
  ['hasWiki', 'has_wiki', 'wiki enabled'],
  ['hasDiscussions', 'has_discussions', 'discussions enabled'],
  ['deleteBranchOnMerge', 'delete_branch_on_merge', 'delete branch on merge'],
  ['allowUpdateBranch', 'allow_update_branch', 'suggest updating PR branch'],
  ['allowSquashMerge', 'allow_squash_merge', 'allow squash merge'],
  ['allowMergeCommit', 'allow_merge_commit', 'allow merge commit'],
  ['allowRebaseMerge', 'allow_rebase_merge', 'allow rebase merge'],
  // biome-ignore lint/security/noSecrets: a GitHub API field name, not a secret.
  ['webCommitSignoffRequired', 'web_commit_signoff_required', 'web commit signoff required'],
];

const SECURITY_TOGGLES = [
  [
    'privateVulnerabilityReporting',
    'private vulnerability reporting',
    'private-vulnerability-reporting',
  ],
  ['vulnerabilityAlerts', 'Dependabot alerts', 'vulnerability-alerts'],
  ['automatedSecurityFixes', 'Dependabot security updates', 'automated-security-fixes'],
];

/** Which actions may run, pinned to a full commit SHA, and the list of allowed ones. */
function permissionGroups(actions, state, base) {
  const selectedBody = {
    github_owned_allowed: actions.githubOwnedAllowed,
    verified_allowed: actions.verifiedAllowed,
    patterns_allowed: sorted(actions.patternsAllowed),
  };
  const allowed =
    state.actions.allowed_actions === 'selected'
      ? 'a selected list'
      : state.actions.allowed_actions;
  return [
    {
      summary: 'restrict and pin actions',
      path: base,
      body: {
        enabled: true,
        allowed_actions: 'selected',
        sha_pinning_required: actions.shaPinningRequired,
      },
      rows: differences('actions', [
        ['Actions enabled', yesNo(state.actions.enabled), 'yes'],
        ['allowed actions', allowed, 'a selected list'],
        [
          'full commit SHA required',
          yesNo(state.actions.sha_pinning_required),
          yesNo(actions.shaPinningRequired),
        ],
      ]),
    },
    {
      summary: 'list the allowed actions',
      path: `${base}/selected-actions`,
      body: selectedBody,
      rows: differences('actions', [
        ['selected list', allowedWords(state.selectedActions), allowedWords(selectedBody)],
      ]),
    },
  ];
}

/** What the workflow token may do, and which fork pull requests wait for an approval. */
function tokenGroups(actions, state, base) {
  return [
    {
      summary: 'restrict the workflow token',
      path: `${base}/workflow`,
      body: {
        default_workflow_permissions: actions.defaultWorkflowPermissions,
        can_approve_pull_request_reviews: actions.canApprovePullRequestReviews,
      },
      rows: differences('actions', [
        [
          'default token',
          state.workflow.default_workflow_permissions,
          actions.defaultWorkflowPermissions,
        ],
        [
          'Actions can approve pull requests',
          yesNo(state.workflow.can_approve_pull_request_reviews),
          yesNo(actions.canApprovePullRequestReviews),
        ],
      ]),
    },
    {
      summary: 'require approval for fork pull requests',
      path: `${base}/fork-pr-contributor-approval`,
      body: { approval_policy: actions.forkPrApproval },
      rows: differences('actions', [
        [
          'fork pull requests need approval for',
          FORK_WORDS[state.forkApproval] ?? `${state.forkApproval}`,
          FORK_WORDS[actions.forkPrApproval] ?? actions.forkPrApproval,
        ],
      ]),
    },
  ];
}

/** The PATCH body and table rows for the declared repository features. */
function featureChanges(declaredFeatures, actualFeatures) {
  const body = {};
  const fields = [];
  for (const [key, apiProp, label] of FEATURE_FLAGS.filter(([flag]) => flag in declaredFeatures)) {
    const actual = yesNo(actualFeatures?.[key]);
    const required = yesNo(declaredFeatures[key]);
    fields.push([label, actual, required]);
    if (actual !== required) {
      body[apiProp] = declaredFeatures[key];
    }
  }
  return { body, rows: differences('features', fields) };
}

export function planActions({ declared, state, repo, changes }) {
  const { actions } = declared;
  const base = `${repo}/actions/permissions`;
  const groups = [...permissionGroups(actions, state, base), ...tokenGroups(actions, state, base)];
  for (const { summary, path, body, rows } of groups.filter((group) => group.rows.length > 0)) {
    changes.push({ summary, rows, method: 'PUT', path, body });
  }
}

export function planSecurity({ declared, state, repo, changes }) {
  const { security } = declared;
  for (const [key, label, endpoint] of SECURITY_TOGGLES) {
    if (state.security[key] !== security[key]) {
      changes.push({
        summary: `turn ${onOff(security[key])} ${label}`,
        rows: [
          {
            path: `security › ${label}`,
            actual: onOff(state.security[key]),
            required: onOff(security[key]),
          },
        ],
        method: security[key] ? 'PUT' : 'DELETE',
        path: `${repo}/${endpoint}`,
      });
    }
  }
  const rows = differences('security', [
    ['secret scanning', onOff(state.security.secretScanning), onOff(security.secretScanning)],
    ['push protection', onOff(state.security.pushProtection), onOff(security.pushProtection)],
  ]);
  if (rows.length > 0) {
    const status = (on) => ({ status: on ? 'enabled' : 'disabled' });
    changes.push({
      summary: 'secret scanning and push protection',
      rows,
      method: 'PATCH',
      path: repo,
      body: {
        security_and_analysis: {
          secret_scanning: status(security.secretScanning),
          secret_scanning_push_protection: status(security.pushProtection),
        },
      },
    });
  }
}

export function planFeatures({ declared, state, repo, changes, drift }) {
  if (!declared.features) {
    return;
  }
  const { body, rows } = featureChanges(declared.features, state.features);
  if (rows.length > 0) {
    changes.push({
      summary: 'update repository features',
      rows,
      method: 'PATCH',
      path: repo,
      body,
    });
  }
  if (declared.features.topics) {
    const wantedTopics = sorted(declared.features.topics);
    const actualTopics = state.features?.topics ?? [];
    if (!same(actualTopics, wantedTopics)) {
      changes.push({
        summary: 'update repository topics',
        rows: [
          {
            path: 'features › topics',
            actual: actualTopics.join(', ') || '(none)',
            required: wantedTopics.join(', ') || '(none)',
          },
        ],
        method: 'PUT',
        path: `${repo}/topics`,
        body: { names: wantedTopics },
      });
    }
  }
  for (const key of state.deployKeys ?? []) {
    drift.push({
      path: `features › deploy key "${key.title}"`,
      actual: 'present',
      required: '(not declared: remove by hand if unwanted)',
    });
  }
}
