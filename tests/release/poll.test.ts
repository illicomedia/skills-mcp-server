import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import type { ReleaseContext } from '../../scripts/release/shared.mjs';
import { poll } from '../../scripts/release/shared.mjs';

// poll: the release steps' one way to wait on something outside (CI, the registry).
function context() {
  const sleeps: number[] = [];
  const ctx = { sleep: async (ms: number) => void sleeps.push(ms) } as unknown as ReleaseContext;
  return { ctx, sleeps };
}

describe('release › poll', () => {
  test('returns the first defined answer, passing the attempt number, waiting between attempts', async () => {
    const { ctx, sleeps } = context();
    const seen: number[] = [];
    const value = await poll(ctx, { attempts: 5, waitMs: 7 }, (n) => {
      seen.push(n);
      return n === 3 ? 'staged' : undefined;
    });
    assert.equal(value, 'staged');
    assert.deepEqual(seen, [1, 2, 3]);
    assert.deepEqual(sleeps, [7, 7], 'two waits: after attempts 1 and 2');
  });

  test('gives up after the last attempt, without a final wait', async () => {
    const { ctx, sleeps } = context();
    let calls = 0;
    const value = await poll(ctx, { attempts: 3, waitMs: 1 }, async () => {
      calls += 1;
      return undefined;
    });
    assert.equal(value, undefined);
    assert.equal(calls, 3);
    assert.equal(sleeps.length, 2);
  });

  test('a falsy answer other than undefined counts (0 tools, an empty string)', async () => {
    const { ctx } = context();
    assert.equal(await poll(ctx, { attempts: 2, waitMs: 1 }, () => 0), 0);
  });

  test('an attempt that throws stops the polling', async () => {
    const { ctx } = context();
    await assert.rejects(
      poll(ctx, { attempts: 3, waitMs: 1 }, () => {
        throw new Error('the workflow failed');
      }),
      /the workflow failed/u,
    );
  });
});
