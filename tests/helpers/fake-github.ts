import fs from 'node:fs';
import path from 'node:path';
import { applySettings } from '../../scripts/github-settings/flow.mjs';
import { REPO_ROOT } from './paths.ts';
import { settled } from './settled.ts';

export const DECLARED = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, '.github', 'settings.json'), 'utf8'),
);

export const REPO = '/repos/illicomedia/skills-mcp-server';

export const ENV = `${REPO}/environments/npm-publish`;

export const USER_ID = 4242;

export interface Ruleset {
  id: number;
  name: string;
  target: string;
  enforcement: string;
  conditions?: { ref_name?: { include?: string[]; exclude?: string[] } };
  rules?: { type: string }[];
  bypass_actors?: { actor_id: number; actor_type: string; bypass_mode: string }[];
}

export const LEGACY_RULESET: Ruleset = {
  id: 99,
  name: 'legacy',
  target: 'branch',
  enforcement: 'active',
  conditions: { ref_name: { include: ['refs/heads/release'] } },
  rules: [{ type: 'required_signatures' }],
  bypass_actors: [{ actor_id: 7, actor_type: 'User', bypass_mode: 'always' }],
};

/** A fake GitHub API holding a repository's settings; writes change what later reads return. */
export function fakeGitHub(start: { configured?: boolean } = {}) {
  const gh = {
    rulesets: [] as Ruleset[],
    environment: null as null | Record<string, unknown>,
    policies: [] as { name: string; type: string }[],
    actions: { enabled: true, allowed_actions: 'all', sha_pinning_required: false },
    selected: {
      github_owned_allowed: false,
      verified_allowed: false,
      patterns_allowed: [] as string[],
    },
    workflow: { default_workflow_permissions: 'write', can_approve_pull_request_reviews: true },
    fork: 'first_time_contributors',
    pvr: false,
    alerts: false as boolean,
    fixes: null as null | boolean,
    analysis: {
      secret_scanning: { status: 'disabled' },
      secret_scanning_push_protection: { status: 'disabled' },
    },
    features: {
      has_issues: false,
      has_projects: true,
      has_wiki: true,
      has_discussions: true,
      delete_branch_on_merge: false,
      allow_update_branch: false,
      allow_squash_merge: false,
      allow_merge_commit: false,
      allow_rebase_merge: false,
      web_commit_signoff_required: true,
    },
    topics: [] as string[],
    keys: [] as { id: number; title: string }[],
    failOn: null as null | string,
    getStatus: {} as Record<string, number>,
    requests: [] as string[],
    nextId: 1,
  };
  const writes = (): string[] => gh.requests.filter((request) => !request.startsWith('GET'));

  const handlers: Record<string, (body: Record<string, unknown>, match: string[]) => unknown> = {
    [`GET ${REPO}/rulesets?includes_parents=false`]: () => gh.rulesets.map(({ id }) => ({ id })),
    [`GET ${REPO}/rulesets/(\\d+)`]: (_body, [id]) => gh.rulesets.find((r) => r.id === Number(id)),
    [`POST ${REPO}/rulesets`]: (body) => {
      gh.rulesets.push({ ...(body as unknown as Ruleset), id: gh.nextId });
      gh.nextId += 1;
      return {};
    },
    [`PUT ${REPO}/rulesets/(\\d+)`]: (body, [id]) => {
      gh.rulesets = gh.rulesets.map((r) =>
        r.id === Number(id) ? { ...(body as unknown as Ruleset), id: r.id } : r,
      );
      return {};
    },
    'GET /users/illicomedia': () => ({ id: USER_ID, login: 'illicomedia' }),
    [`GET ${ENV}`]: () => gh.environment,
    [`PUT ${ENV}`]: (body) => {
      const reviewers = (body.reviewers as { id: number }[]).map(({ id }) => ({
        type: 'User',
        reviewer: { id, login: id === USER_ID ? 'illicomedia' : 'someone' },
      }));
      gh.environment = {
        can_admins_bypass: body.can_admins_bypass,
        deployment_branch_policy: body.deployment_branch_policy,
        protection_rules: [
          {
            type: 'required_reviewers',
            prevent_self_review: body.prevent_self_review,
            reviewers,
          },
          { type: 'branch_policy' },
        ],
      };
      return {};
    },
    [`GET ${ENV}/deployment-branch-policies`]: () => ({ branch_policies: gh.policies }),
    [`POST ${ENV}/deployment-branch-policies`]: (body) => {
      gh.policies.push(body as { name: string; type: string });
      return {};
    },
    [`GET ${REPO}/actions/permissions`]: () => gh.actions,
    [`PUT ${REPO}/actions/permissions`]: (body) => Object.assign(gh.actions, body),
    [`GET ${REPO}/actions/permissions/selected-actions`]: () => gh.selected,
    [`PUT ${REPO}/actions/permissions/selected-actions`]: (body) =>
      Object.assign(gh.selected, body),
    [`GET ${REPO}/actions/permissions/workflow`]: () => gh.workflow,
    [`PUT ${REPO}/actions/permissions/workflow`]: (body) => Object.assign(gh.workflow, body),
    [`GET ${REPO}/actions/permissions/fork-pr-contributor-approval`]: () => ({
      approval_policy: gh.fork,
    }),
    [`PUT ${REPO}/actions/permissions/fork-pr-contributor-approval`]: (body) => {
      gh.fork = body.approval_policy as string;
      return {};
    },
    [`GET ${REPO}/private-vulnerability-reporting`]: () => ({ enabled: gh.pvr }),
    [`PUT ${REPO}/private-vulnerability-reporting`]: () => {
      gh.pvr = true;
    },
    [`DELETE ${REPO}/private-vulnerability-reporting`]: () => {
      gh.pvr = false;
    },
    [`PUT ${REPO}/vulnerability-alerts`]: () => {
      gh.alerts = true;
    },
    [`PUT ${REPO}/automated-security-fixes`]: () => {
      gh.fixes = true;
    },
    [`GET ${REPO}/topics`]: () => ({ names: gh.topics }),
    [`PUT ${REPO}/topics`]: (body) => {
      gh.topics = [...(body.names as string[])];
      return { names: gh.topics };
    },
    [`GET ${REPO}/keys`]: () => gh.keys,
    [`GET ${REPO}`]: () => ({
      ...gh.features,
      security_and_analysis: gh.analysis,
    }),
    [`PATCH ${REPO}`]: (body) => {
      if ('security_and_analysis' in body) {
        gh.analysis = (body as { security_and_analysis: typeof gh.analysis }).security_and_analysis;
      }
      Object.assign(gh.features, body);
      return {};
    },
  };

  const specials: Record<string, () => { status: number; data: unknown }> = {
    [`GET ${REPO}/vulnerability-alerts`]: () => ({ status: gh.alerts ? 204 : 404, data: null }),
    [`GET ${REPO}/automated-security-fixes`]: () =>
      gh.fixes === null
        ? { status: 404, data: null }
        : { status: 200, data: { enabled: gh.fixes } },
  };

  /** null: not found; undefined: no content; anything else: the answer. */
  const respond = (method: string, data: unknown) => {
    if (data === null || data === undefined) {
      return { status: data === null ? 404 : 204, data: null };
    }
    return { status: method === 'POST' ? 201 : 200, data };
  };

  function route(request: string) {
    for (const [pattern, handler] of Object.entries(handlers)) {
      const match = new RegExp(`^${pattern.replace(/[?]/gu, '\\?')}$`, 'u').exec(request);
      if (match) {
        return { handler, args: match.slice(1) };
      }
    }
    return null;
  }

  /** The fake API: an answer as fetch gives one, or a rejection (see settled). */
  function api(method: string, url: string, body?: Record<string, unknown>) {
    return settled(() => {
      const request = `${method} ${url}`;
      gh.requests.push(request);
      if (gh.failOn === request) {
        return { status: 422, data: { message: 'Validation Failed' } };
      }
      if (gh.getStatus[url]) {
        return { status: gh.getStatus[url], data: { message: 'Forbidden' } };
      }
      const special = specials[request];
      if (special) {
        return special();
      }
      const found = route(request);
      return found
        ? respond(method, found.handler(body ?? {}, found.args))
        : { status: 404, data: { message: 'Not Found' } };
    });
  }

  const logs: string[] = [];
  const questions: string[] = [];
  const ctx = {
    api,
    interactive: true,
    answer: true,
    confirm(question: string) {
      questions.push(question);
      return Promise.resolve(ctx.answer);
    },
    color: false,
    print: (message: string) => logs.push(message),
    log: (message: string) => logs.push(message),
    ok: (message: string) => logs.push(message),
    warn: (message: string) => logs.push(message),
  };
  if (start.configured) {
    return {
      gh,
      ctx,
      logs,
      questions,
      writes,
      ready: applySettings(ctx, DECLARED, { yes: true }),
    };
  }
  return { gh, ctx, logs, questions, writes, ready: Promise.resolve(true) };
}
