#!/usr/bin/env node

/**
 * Rewrites src/audit/markers/integrity.json with SHA3-512 digests of every markers catalog.
 * Run after editing any markers.json catalog under src/audit/.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const AUDIT = path.join(ROOT, 'src', 'audit');

function compareText(a, b) {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function sorted(list) {
  return [...list].sort(compareText);
}

function listCatalogs() {
  const languages = path.join(AUDIT, 'languages');
  const languageCatalogs = fs
    .readdirSync(languages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `languages/${entry.name}/markers.json`)
    .filter((rel) => fs.existsSync(path.join(AUDIT, rel)));
  return sorted(['markers/project-markers.json', ...languageCatalogs]);
}

const files = {};
for (const rel of listCatalogs()) {
  const bytes = fs.readFileSync(path.join(AUDIT, rel));
  files[rel] = crypto.createHash('sha3-512').update(bytes).digest('hex');
}

const out = path.join(AUDIT, 'markers', 'integrity.json');
fs.writeFileSync(out, `${JSON.stringify({ algorithm: 'sha3-512', files }, null, 2)}\n`);
process.stdout.write(`Wrote ${path.relative(ROOT, out)} (${Object.keys(files).length} catalogs)\n`);
