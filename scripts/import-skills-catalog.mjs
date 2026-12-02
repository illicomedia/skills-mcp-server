#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * node scripts/import-skills-catalog.mjs <export-dir> [--allow-removal]
 *
 * Imports the skills catalog the skills repository exported into src/skills/ (logic and checks in
 * scripts/catalog/import.mjs; contract in docs/operations/skills-catalog.md).
 */

import { copyFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { CATALOG_FILE, importCatalog } from './catalog/import.mjs';
import { IMPORT_CATALOG_HELP, wantsHelp } from './lib/cli-help.mjs';

const SKILLS_DIR = fileURLToPath(new URL('../src/skills', import.meta.url));

const args = process.argv.slice(2);
const exportDir = args.find((arg) => !arg.startsWith('--'));
if (wantsHelp(args)) {
  process.stdout.write(IMPORT_CATALOG_HELP);
  process.exit(0);
}
if (exportDir === undefined) {
  process.stderr.write(IMPORT_CATALOG_HELP);
  process.exit(1);
}
try {
  importCatalog(
    {
      readFile: (file) => readFileSync(file),
      current: JSON.parse(readFileSync(path.join(SKILLS_DIR, CATALOG_FILE), 'utf8')),
      copyFile: copyFileSync,
      log: (line) => process.stdout.write(`${line}\n`),
    },
    { exportDir, targetDir: SKILLS_DIR, allowRemoval: args.includes('--allow-removal') },
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
}
