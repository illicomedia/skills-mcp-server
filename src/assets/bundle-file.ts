/**
 * Read a data file shipped next to a compiled module (license keys, trust.json, catalogs).
 * Rejects names that would escape the bundle directory. Disk I/O goes through path-guard.
 */

import path from 'node:path';
import { readTextBounded } from '../security/path-guard.js';

/** Largest bundled text asset read by readBundledText (a PEM key, trust.json). */
const MAX_BUNDLED_BYTES = 65_536; // 64 KiB

/** Absolute path of `fileName` under `bundleDir`, or throw when it escapes the directory. */
export function bundledPath(bundleDir: string, fileName: string): string {
  const file = path.join(bundleDir, fileName);
  if (path.dirname(path.resolve(file)) !== path.resolve(bundleDir)) {
    throw new Error(`bundled path escapes ${path.basename(bundleDir)}/: ${fileName}`);
  }
  return file;
}

/** UTF-8 text of a bundled file (LF newlines, trailing newline kept if present after trimEnd). */
export function readBundledText(bundleDir: string, fileName: string): string {
  const text = readTextBounded(bundledPath(bundleDir, fileName), MAX_BUNDLED_BYTES).replace(
    /\r\n/gu,
    '\n',
  );
  return text;
}
