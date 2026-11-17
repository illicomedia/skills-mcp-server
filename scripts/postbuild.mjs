#!/usr/bin/env node

/**
 * Runs after `tsc`. Makes the build owner-writable (some mounted file systems hand out read-only
 * files, which breaks the next build) and the CLI entry executable. No-op on Windows, where
 * npm creates .cmd shims instead.
 */

import { chmodSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const OWNER_RWX = 0o700;
const OWNER_RW = 0o600;
/** rwxr-xr-x: the CLI entry. */
const EXECUTABLE = 0o755;

function makeWritable(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stats = statSync(path);
    const { mode } = stats;
    if (stats.isDirectory()) {
      // biome-ignore lint/suspicious/noBitwiseOperators: adds owner rwx to the mode's bit set.
      chmodSync(path, mode | OWNER_RWX);
      makeWritable(path);
    } else {
      // biome-ignore lint/suspicious/noBitwiseOperators: adds owner rw to the mode's bit set.
      chmodSync(path, mode | OWNER_RW);
    }
  }
}

if (process.platform !== 'win32') {
  makeWritable(DIST);
  chmodSync(join(DIST, 'index.js'), EXECUTABLE);
}
