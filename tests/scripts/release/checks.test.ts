import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  ciProblem,
  deprecationProblems,
  githubRepoSlug,
  parseRegistryState,
  parseStageList,
} from '../../../scripts/release/checks.mjs';

describe('scripts › release › checks', () => {
  test('parseRegistryState: reads npm 11 objects and npm 12 arrays', () => {
    const state = { versions: ['1.0.0', '1.1.0'], 'dist-tags': { latest: '1.1.0' } };
    const expected = { versions: ['1.0.0', '1.1.0'], distTags: { latest: '1.1.0' } };
    assert.deepStrictEqual(parseRegistryState(JSON.stringify(state)), expected);
    assert.deepStrictEqual(parseRegistryState(JSON.stringify([state])), expected);
    assert.deepStrictEqual(parseRegistryState('{"versions":"1.0.0"}'), {
      versions: ['1.0.0'],
      distTags: {},
    });
  });

  test('githubRepoSlug: reads owner/repo from the usual repository forms', () => {
    const slug = 'illicomedia/skills-mcp-server';
    assert.strictEqual(githubRepoSlug({ url: `git+https://github.com/${slug}.git` }), slug);
    assert.strictEqual(githubRepoSlug(`https://github.com/${slug}`), slug);
    assert.strictEqual(githubRepoSlug(`git@github.com:${slug}.git`), slug);
    assert.strictEqual(githubRepoSlug({ url: 'https://gitlab.com/a/b.git' }), null);
    assert.strictEqual(githubRepoSlug({}), null);
    assert.strictEqual(githubRepoSlug(undefined), null);
  });

  test('ciProblem: a release needs at least one check, all finished, all green', () => {
    const run = (name: string, status: string, conclusion: string | null) => ({
      name,
      status,
      conclusion,
    });
    assert.strictEqual(
      ciProblem({
        check_runs: [
          run('quality', 'completed', 'success'),
          run('docs', 'completed', 'skipped'),
          run('info', 'completed', 'neutral'),
        ],
      }),
      null,
    );
    assert.match(String(ciProblem({ check_runs: [] })), /no CI checks/u);
    assert.match(String(ciProblem(undefined)), /no CI checks/u);
    assert.match(
      String(ciProblem({ check_runs: [run('runtime', 'in_progress', null)] })),
      /still running: runtime/u,
    );
    assert.match(
      String(
        ciProblem({
          check_runs: [run('quality', 'completed', 'failure'), run('w', 'completed', 'cancelled')],
        }),
      ),
      /not green: quality \(failure\), w \(cancelled\)/u,
    );
  });

  test('parseStageList: reads npm stage list blocks; "no staged versions" is empty', () => {
    const text =
      'id: s1\npackage name: @x/y\nversion: 1.0.0\nstatus: validating\nshasum: aa\n\nid: s2\nversion: 1.0.1\nstatus: staged';
    assert.deepStrictEqual(parseStageList(text), [
      { id: 's1', packageName: '@x/y', version: '1.0.0', status: 'validating', shasum: 'aa' },
      { id: 's2', version: '1.0.1', status: 'staged' },
    ]);
    assert.deepStrictEqual(parseStageList('No staged versions of package name "@x/y".'), []);
    assert.deepStrictEqual(parseStageList('status: orphan\nid: s3'), [{ id: 's3' }]);
  });

  test('Deprecation messages follow D21: cause, range to use, prerequisites; short; no command', () => {
    const name = '@illicomedia/skills-mcp-server';
    const valid = `End of life: 1.x no longer receives fixes. Upgrade to ${name}@^3.0.0 (requires Node.js 22+).`;
    assert.deepEqual(deprecationProblems(valid, name), []);
    assert.deepEqual(deprecationProblems(`Broken. Upgrade to ${name}@1.5.1 (none).`, name), []);
    assert.match(deprecationProblems('Broken. Use 1.5.1.', name).join(), /<Cause>\. Upgrade to/u);
    assert.match(
      deprecationProblems('Broken. Upgrade to other-pkg@^3.0.0 (none).', name).join(),
      /<Cause>/u,
    );
    assert.match(
      deprecationProblems(`Broken. Upgrade to ${name}@^3.0.0.`, name).join(),
      /<prerequisites>/u,
    );
    const long = `${'Long cause '.repeat(22)}. Upgrade to ${name}@^3.0.0 (none).`;
    assert.match(deprecationProblems(long, name).join(), /256 at most/u);
    const command = `Broken. Upgrade to ${name}@^3.0.0 (run npm install -g ${name}).`;
    assert.match(deprecationProblems(command, name).join(), /shell command/u);
    assert.match(
      deprecationProblems(`Broken. Upgrade to ${name}@^3.0.0 (curl it).`, name).join(),
      /shell/u,
    );
  });
});
