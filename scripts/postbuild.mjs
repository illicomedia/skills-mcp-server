#!/usr/bin/env node

/**
 * Runs after `tsc`. Copies audit marker JSON catalogs into dist (tsc does not emit them), makes the
 * build owner-writable (some mounted file systems hand out read-only files, which breaks the next
 * build) and the CLI entry executable. No-op chmod on Windows, where npm creates .cmd shims instead.
 */

import { chmodSync, copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const OWNER_RWX = 0o700;
const OWNER_RW = 0o600;
/** rwxr-xr-x: the CLI entry. */
const EXECUTABLE = 0o755;

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      out.push(...listFiles(path));
    } else {
      out.push(path);
    }
  }
  return out;
}

/** Ships non-TS assets next to compiled modules (audit and skill JSON, license keys and trust.json). */
function copyRuntimeAssets() {
  const patterns = [
    { dir: join(SRC, 'audit'), match: (name) => name.endsWith('.json') },
    {
      dir: join(SRC, 'skills'),
      match: (name) => name.endsWith('.json') || name.endsWith('.sha3-512'),
    },
    {
      dir: join(SRC, 'license'),
      match: (name) => name.endsWith('.json') || name.endsWith('.pem'),
    },
  ];
  for (const { dir, match } of patterns) {
    for (const file of listFiles(dir).filter((path) => match(path))) {
      const rel = relative(SRC, file);
      const dest = join(DIST, rel);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(file, dest);
    }
  }
}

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

copyRuntimeAssets();

if (process.platform !== 'win32') {
  makeWritable(DIST);
  chmodSync(join(DIST, 'index.js'), EXECUTABLE);
}
