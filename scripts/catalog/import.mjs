// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * Imports the skills catalog the skills repository exported (docs/operations/skills-catalog.md)
 * into src/skills/. The export's bytes must match the SHA3-512 pin it comes with, and the catalog
 * must pass catalogProblems (check.mjs). Then it is compared with the current catalog: a version
 * going back, the same version with other files, or (without allowRemoval) a removed skill is
 * refused. Only then is skills-catalog.json copied.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import { catalogProblems, isNewer } from './check.mjs';

const CATALOG_FILE = 'skills-catalog.json';

const PIN_FILE = `${CATALOG_FILE}.sha3-512`;

/** Throws, naming every reason, when `reasons` is not empty. */
function refuseIf(reasons) {
  if (reasons.length > 0) {
    throw new Error(`The catalog export is refused:\n  - ${reasons.join('\n  - ')}`);
  }
}

/** The export's catalog, parsed, once its bytes match their pin and it passes every check. */
function readExport(ctx, exportDir) {
  const bytes = ctx.readFile(path.join(exportDir, CATALOG_FILE));
  const pin = ctx.readFile(path.join(exportDir, PIN_FILE)).toString('utf8');
  const fingerprint = `sha3-512:${crypto.createHash('sha3-512').update(bytes).digest('hex')}`;
  refuseIf(pin === `${fingerprint}\n` ? [] : [`${CATALOG_FILE} does not match ${PIN_FILE}`]);
  let catalog;
  try {
    catalog = JSON.parse(bytes.toString('utf8'));
  } catch {
    refuseIf([`${CATALOG_FILE} is not valid JSON`]);
  }
  refuseIf(catalogProblems(catalog));
  return catalog;
}

/** Where one incoming skill goes: [bucket, line], compared with its current entry (if any). */
function classify(before, skill) {
  const [now] = skill.versions;
  if (before === undefined) {
    return ['added', `${skill.id} ${now.version}`];
  }
  const [was] = before.versions;
  if (isNewer(now.version, was.version)) {
    return ['upgraded', `${skill.id} ${was.version} -> ${now.version}`];
  }
  if (now.version !== was.version) {
    return ['refused', `${skill.id}: ${now.version} is older than ${was.version}`];
  }
  if (now.skill !== was.skill || now.license !== was.license) {
    return ['refused', `${skill.id}: ${now.version} is published again with other files`];
  }
  return ['unchanged', skill.id];
}

/** What importing `incoming` over `current` changes, and what it may not change. */
function compareCatalogs(current, incoming) {
  const byId = new Map(current.skills.map((skill) => [skill.id, skill]));
  const incomingIds = new Set(incoming.skills.map((skill) => skill.id));
  const change = { added: [], removed: [], upgraded: [], unchanged: [], refused: [] };
  for (const skill of incoming.skills) {
    const [bucket, line] = classify(byId.get(skill.id), skill);
    change[bucket].push(line);
  }
  change.removed = current.skills.map((skill) => skill.id).filter((id) => !incomingIds.has(id));
  return change;
}

/**
 * Verifies the export in `exportDir` and copies its catalog into `targetDir`. `ctx` gives
 * `readFile(file)` (bytes), the `current` catalog (parsed), `copyFile(from, to)` and `log(line)`.
 * Throws, and copies nothing, when the export is refused.
 */
function importCatalog(ctx, { exportDir, targetDir, allowRemoval = false }) {
  const incoming = readExport(ctx, exportDir);
  const change = compareCatalogs(ctx.current, incoming);
  refuseIf([
    ...change.refused,
    ...(allowRemoval ? [] : change.removed.map((id) => `${id}: removed (pass --allow-removal)`)),
  ]);
  ctx.copyFile(path.join(exportDir, CATALOG_FILE), path.join(targetDir, CATALOG_FILE));
  ctx.log(
    `Imported ${incoming.skills.length} skills: ${change.added.length} added, ` +
      `${change.upgraded.length} upgraded, ${change.removed.length} removed, ` +
      `${change.unchanged.length} unchanged.`,
  );
  for (const line of [
    ...change.added.map((s) => `+ ${s}`),
    ...change.upgraded.map((s) => `^ ${s}`),
    ...change.removed.map((s) => `- ${s}`),
  ]) {
    ctx.log(`  ${line}`);
  }
  return change;
}

export { CATALOG_FILE, importCatalog };
