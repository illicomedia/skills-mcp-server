/**
 * `run()` as a promise, run at once: a value resolves it and a throw rejects it, as with an async
 * function. For fakes of asynchronous APIs that have nothing to await.
 */
export function settled<T>(run: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(run());
  });
}
