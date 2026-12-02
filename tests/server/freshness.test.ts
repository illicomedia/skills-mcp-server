import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { releasedOn, startupLines, updateAdvice } from '../../dist/server/freshness.js';

const RELEASE = '2026-11-12T00:00:00Z';
const RELEASED = Date.parse(RELEASE);
const DAY_MS = 86_400_000;
const NPX = 'npx -y @illicomedia/skills-mcp-server@^';
const GLOBAL = 'npm install -g @illicomedia/skills-mcp-server@^';

/** Words log readers flag: an update notice is advice, never an error line. */
const FLAGGED = /error|warn|fatal|fail/iu;

describe('server › freshness', () => {
  test('no advice up to 90 days after the release; advice one millisecond later', () => {
    assert.equal(updateAdvice('4.0.0', RELEASE, RELEASED), undefined);
    assert.equal(updateAdvice('4.0.0', RELEASE, RELEASED + 90 * DAY_MS), undefined);
    const old = updateAdvice('4.0.0', RELEASE, RELEASED + 90 * DAY_MS + 1);
    assert.equal(
      old,
      `This build 4.0.0 was released on 2026-11-12, more than 90 days ago: a newer version is probably available. Please update now: with npx, start it through "${NPX}4" (the newest 4.x on each start); with a global install, run "${GLOBAL}4".`,
    );
    assert.doesNotMatch(old ?? '', FLAGGED);
  });

  test('a clock behind the release date gives no advice', () => {
    assert.equal(updateAdvice('4.0.0', RELEASE, RELEASED - 365 * DAY_MS), undefined);
  });

  test('a signed newer release is advised even for a fresh build, with the range to reach', () => {
    const advice = updateAdvice('4.0.0', RELEASE, RELEASED, { serverLatest: '5.1.0' });
    assert.equal(
      advice,
      `Update available: 5.1.0 (this build is 4.0.0). Please update now: with npx, start it through "${NPX}5" (the newest 5.x on each start); with a global install, run "${GLOBAL}5".`,
    );
    for (const latest of ['4.0.1', '4.1.0', '4.10.0', '10.0.0']) {
      // 4.10.0 and 10.0.0 compare as numbers, not text.
      assert.match(
        updateAdvice('4.0.0', RELEASE, RELEASED, { serverLatest: latest }) ?? 'none',
        /^Update available/u,
        latest,
      );
    }
  });

  test('a signed release equal to or older than this build says nothing', () => {
    for (const latest of ['4.0.0', '3.9.9', '3.10.0', '0.0.1']) {
      assert.equal(
        updateAdvice('4.0.0', RELEASE, RELEASED, { serverLatest: latest }),
        undefined,
        latest,
      );
    }
  });

  test('below the signed minimum: a security notice, before any other advice', () => {
    const advice = updateAdvice('4.0.0', RELEASE, RELEASED + 400 * DAY_MS, {
      serverLatest: '6.0.0',
      serverMinimum: '4.0.1',
    });
    assert.match(
      advice ?? '',
      /^This build 4\.0\.0 is below the minimum supported version 4\.0\.1/u,
    );
    assert.match(advice ?? '', /may have known security problems/u);
    assert.ok(advice?.includes(`${NPX}4"`), 'reaches the minimum, not the latest major');
    assert.equal(
      updateAdvice('4.0.1', RELEASE, RELEASED, { serverMinimum: '4.0.1' }),
      undefined,
      'at the minimum',
    );
  });

  test('a pre-release is older than its own final version, and newer than what precedes it', () => {
    const hint = (latest: string) =>
      updateAdvice('4.0.0-rc.1', RELEASE, RELEASED, { serverLatest: latest });
    assert.match(hint('4.0.0') ?? '', /^Update available: 4\.0\.0/u);
    assert.match(hint('4.0.1') ?? '', /^Update available: 4\.0\.1/u);
    assert.equal(hint('3.9.9'), undefined);
    assert.match(
      updateAdvice('4.0.0-rc.1', RELEASE, RELEASED, { serverMinimum: '4.0.0' }) ?? '',
      /below the minimum supported version 4\.0\.0/u,
    );
  });

  test('releasedOn is the release day', () => {
    assert.equal(releasedOn(RELEASE), '2026-11-12');
    assert.equal(releasedOn('2026-01-02T23:59:59Z'), '2026-01-02');
  });

  test('the startup lines: who starts and when it was released, then the advice once old', () => {
    assert.deepEqual(startupLines(42, '4.0.0', RELEASE, RELEASED), [
      '[fredo-qa-mcp-server] Starting Model Context Protocol server on stdio (PID: 42, version 4.0.0, released 2026-11-12)...',
    ]);
    const old = startupLines(42, '4.0.0', RELEASE, RELEASED + 91 * DAY_MS);
    assert.equal(old.length, 2);
    assert.match(old[1] ?? '', /^\[fredo-qa-mcp-server\] This build 4\.0\.0 was released on/u);
    for (const line of old) {
      assert.doesNotMatch(line, FLAGGED);
    }
  });
});
