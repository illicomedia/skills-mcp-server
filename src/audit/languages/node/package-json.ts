/** What the audit reads in a package.json: the names of the scripts that have a command. */

/** Whether `value` is a plain JSON object (not null, not an array). */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The scripts `text` (a package.json, or null when there is none) declares with a command. Text
 * that is not JSON, or a script whose value is not a command (`true`, `""`), declares none.
 */
export function packageScripts(text: string | null): ReadonlySet<string> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(text ?? '');
  } catch {
    return new Set();
  }
  const scripts = isObject(manifest) && isObject(manifest.scripts) ? manifest.scripts : {};
  return new Set(
    Object.entries(scripts)
      .filter(([, command]) => typeof command === 'string' && command.trim() !== '')
      .map(([name]) => name),
  );
}
