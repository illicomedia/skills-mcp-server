import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { REPO_ROOT } from './paths.ts';
import { sortedText } from './sort.ts';

/** The repository's GitHub workflows, read and parsed once, for the policy tests in tests/ci/. */

export const read = (file: string): string => fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

export interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface Job {
  uses?: string;
  needs?: string | string[];
  steps?: Step[];
  permissions?: Record<string, string>;
  environment?: string;
  strategy?: { matrix?: Record<string, unknown> };
  [key: string]: unknown;
}

export interface Workflow {
  on: Record<string, unknown>;
  permissions?: unknown;
  jobs: Record<string, Job>;
}

export const FILES = {
  ci: '.github/workflows/ci.yml',
  release: '.github/workflows/release.yml',
  scorecard: '.github/workflows/scorecard.yml',
};

/** Every workflow file, so a new one is checked by the general rules without being listed. */
export const WORKFLOW_FILES = sortedText(
  fs
    .readdirSync(path.join(REPO_ROOT, '.github', 'workflows'))
    .filter((name) => /\.ya?ml$/u.test(name))
    .map((name) => `.github/workflows/${name}`),
);

export const ci = parse(read(FILES.ci)) as Workflow;

export const release = parse(read(FILES.release)) as Workflow;

export const workflows: [string, Workflow][] = WORKFLOW_FILES.map((file) => [
  file,
  parse(read(file)) as Workflow,
]);

export function allJobs(): [string, string, Job][] {
  return workflows.flatMap(([file, wf]) =>
    Object.entries(wf.jobs).map(([name, job]): [string, string, Job] => [file, name, job]),
  );
}

export function allSteps(): [string, string, Step][] {
  return allJobs().flatMap(([file, name, job]) =>
    (job.steps ?? []).map((step): [string, string, Step] => [file, name, step]),
  );
}

export const needs = (job: Job): string[] => [job.needs ?? []].flat();

/** The major lines of package.json "engines", e.g. ^22.0.0 || ^24.0.0 || >=26.0.0 -> 22, 24, 26. */
export function engineLines(): number[] {
  const range = JSON.parse(read('package.json')).engines.node as string;
  return range.split('||').map((part) => Number(/(?<major>\d+)\./u.exec(part)?.groups?.major));
}
