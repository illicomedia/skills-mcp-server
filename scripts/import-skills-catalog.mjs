#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * node scripts/import-skills-catalog.mjs <export-dir> [--allow-removal]
 *
 * Imports the skills catalog the skills repository exported into src/skills/ (logic and checks in
 * scripts/catalog/import.mjs; contract in docs/operations/skills-catalog.md). Needs a build
 * (`pnpm run build`): the export is verified with the server's own SkillCatalog.
 */

import { copyFileSync, existsSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { importCatalog } from './catalog/import.mjs';
import { IMPORT_CATALOG_HELP, wantsHelp } from './lib/cli-help.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST_CATALOG = new URL('../dist/skills/skill-catalog.js', import.meta.url);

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
if (!existsSync(fileURLToPath(DIST_CATALOG))) {
  process.stderr.write('Build first (pnpm run build): the export is verified with dist/.\n');
  process.exit(1);
}
const { SKILL_CATALOG, SkillCatalog } = await import(DIST_CATALOG.href);
try {
  importCatalog(
    {
      loadCatalog: (dir) => SkillCatalog.load(dir),
      current: SKILL_CATALOG,
      copyFile: copyFileSync,
      log: (line) => process.stdout.write(`${line}\n`),
    },
    {
      exportDir,
      targetDir: `${ROOT}src/skills`,
      allowRemoval: args.includes('--allow-removal'),
    },
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
}
