// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** The live GitHub settings, read through `ctx.api` and normalized like the declaration. */

import { NO_CONTENT, NOT_FOUND, OK } from '../lib/http-status.mjs';
import { sorted } from './words.mjs';

async function get(ctx, path) {
  const { status, data } = await ctx.api('GET', path);
  if (status !== OK) {
    throw new Error(`GET ${path} answered ${status}: ${data?.message ?? 'no details'}`);
  }
  return data;
}

function normalizeRuleset(ruleset) {
  return {
    id: ruleset.id,
    name: ruleset.name,
    shape: {
      target: ruleset.target,
      enforcement: ruleset.enforcement,
      include: sorted(ruleset.conditions?.ref_name?.include ?? []),
      exclude: sorted(ruleset.conditions?.ref_name?.exclude ?? []),
      rules: sorted(new Set((ruleset.rules ?? []).map((rule) => rule.type))),
      bypass: sorted(
        (ruleset.bypass_actors ?? []).map(
          (actor) => `${actor.actor_type}:${actor.actor_id}:${actor.bypass_mode}`,
        ),
      ),
    },
  };
}

async function readEnvironment(ctx, repo, declared) {
  const path = `${repo}/environments/${encodeURIComponent(declared.name)}`;
  const { status, data } = await ctx.api('GET', path);
  if (status === NOT_FOUND) {
    return null;
  }
  if (status !== OK) {
    throw new Error(`GET ${path} answered ${status}: ${data?.message ?? 'no details'}`);
  }
  const reviewers = (data.protection_rules ?? []).find(
    (rule) => rule.type === 'required_reviewers',
  );
  const policies = await get(ctx, `${path}/deployment-branch-policies`);
  return {
    reviewers: sorted((reviewers?.reviewers ?? []).map((entry) => entry.reviewer?.login)),
    preventSelfReview: reviewers?.prevent_self_review ?? false,
    adminsBypass: data.can_admins_bypass,
    customPolicies: data.deployment_branch_policy?.custom_branch_policies === true,
    policies: sorted((policies.branch_policies ?? []).map((p) => `${p.type}:${p.name}`)),
  };
}

async function readSecurity(ctx, repo, base) {
  const alerts = await ctx.api('GET', `${repo}/vulnerability-alerts`);
  const fixes = await ctx.api('GET', `${repo}/automated-security-fixes`);
  const analysis = base.security_and_analysis ?? {};
  return {
    privateVulnerabilityReporting: (await get(ctx, `${repo}/private-vulnerability-reporting`))
      .enabled,
    vulnerabilityAlerts: alerts.status === NO_CONTENT,
    automatedSecurityFixes: fixes.status === OK && fixes.data.enabled === true,
    secretScanning: analysis.secret_scanning?.status === 'enabled',
    pushProtection: analysis.secret_scanning_push_protection?.status === 'enabled',
  };
}

function readFeatures(base, topics) {
  return {
    hasIssues: base.has_issues === true,
    hasProjects: base.has_projects === true,
    hasWiki: base.has_wiki === true,
    hasDiscussions: base.has_discussions === true,
    deleteBranchOnMerge: base.delete_branch_on_merge === true,
    allowUpdateBranch: base.allow_update_branch === true,
    allowSquashMerge: base.allow_squash_merge === true,
    allowMergeCommit: base.allow_merge_commit === true,
    allowRebaseMerge: base.allow_rebase_merge === true,
    webCommitSignoffRequired: base.web_commit_signoff_required === true,
    topics: sorted(topics.names ?? []),
  };
}

/** Each declared reviewer's GitHub user id (the environment API takes ids, not logins). */
async function reviewerIds(ctx, logins) {
  const users = await Promise.all(
    logins.map((login) => get(ctx, `/users/${encodeURIComponent(login)}`)),
  );
  return Object.fromEntries(logins.map((login, i) => [login, users[i].id]));
}

/** The live settings, in the same normalized shape the declaration is compared with. */
export async function readState(ctx, declared) {
  const repo = `/repos/${declared.repository}`;
  const base = await get(ctx, repo);
  const topics = declared.features?.topics ? await get(ctx, `${repo}/topics`) : { names: [] };
  const keys = declared.features ? await get(ctx, `${repo}/keys`) : [];
  const listed = await get(ctx, `${repo}/rulesets?includes_parents=false`);
  const rulesets = await Promise.all(
    listed.map(async ({ id }) => normalizeRuleset(await get(ctx, `${repo}/rulesets/${id}`))),
  );
  const actions = await get(ctx, `${repo}/actions/permissions`);
  return {
    rulesets,
    reviewerIds: await reviewerIds(ctx, declared.environment.reviewers),
    environment: await readEnvironment(ctx, repo, declared.environment),
    actions: {
      enabled: actions.enabled,
      allowed_actions: actions.allowed_actions,
      sha_pinning_required: actions.sha_pinning_required === true,
    },
    selectedActions:
      actions.allowed_actions === 'selected'
        ? await get(ctx, `${repo}/actions/permissions/selected-actions`)
        : null,
    workflow: await get(ctx, `${repo}/actions/permissions/workflow`),
    forkApproval: (await get(ctx, `${repo}/actions/permissions/fork-pr-contributor-approval`))
      .approval_policy,
    security: await readSecurity(ctx, repo, base),
    features: readFeatures(base, topics),
    deployKeys: keys,
  };
}
