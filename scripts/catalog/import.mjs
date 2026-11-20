// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * Imports the skills catalog the skills repository exported (docs/operations/skills-catalog.md)
 * into src/skills/. The export is verified as the server verifies it at start (SkillCatalog.load:
 * the pin, the schema, unique ids, versions newest first), then compared with the current catalog:
 * a version going back, the same version with other files, or (without allowRemoval) a skill
 * removed is refused. Only then are skills-catalog.json and its .sha3-512 pin copied.
 */

import path from 'node:path';

const CATALOG_FILES = ['skills-catalog.json', 'skills-catalog.json.sha3-512'];

/** Whether SemVer `a` is newer than `b` (both "x.y.z", as the catalog schema guarantees). */
function isNewer(a, b) {
  const [left, right] = [a.split('.').map(Number), b.split('.').map(Number)];
  const index = left.findIndex((part, i) => part !== right[i]);
  return index !== -1 && left[index] > right[index];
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
  const change = { added: [], removed: [], upgraded: [], unchanged: [], refused: [] };
  for (const skill of incoming.all) {
    const [bucket, line] = classify(current.find(skill.id), skill);
    change[bucket].push(line);
  }
  change.removed = current.all
    .filter((skill) => incoming.find(skill.id) === undefined)
    .map((skill) => skill.id);
  return change;
}

/**
 * Verifies the export in `exportDir` and copies it into `targetDir`. `ctx` gives `loadCatalog(dir)`
 * (SkillCatalog.load), the `current` catalog, `copyFile(from, to)` and `log(line)`. Throws, and
 * copies nothing, when the export is refused.
 */
function importCatalog(ctx, { exportDir, targetDir, allowRemoval = false }) {
  const incoming = ctx.loadCatalog(exportDir);
  const change = compareCatalogs(ctx.current, incoming);
  const refused = [
    ...change.refused,
    ...(allowRemoval ? [] : change.removed.map((id) => `${id}: removed (pass --allow-removal)`)),
  ];
  if (refused.length > 0) {
    throw new Error(`The catalog export is refused:\n  - ${refused.join('\n  - ')}`);
  }
  for (const file of CATALOG_FILES) {
    ctx.copyFile(path.join(exportDir, file), path.join(targetDir, file));
  }
  ctx.log(
    `Imported ${incoming.all.length} skills: ${change.added.length} added, ` +
      `${change.upgraded.length} upgraded, ${change.removed.length} removed, ` +
      `${change.unchanged.length} unchanged.`,
  );
  for (const line of [
    ...change.added.map((s) => `+ ${s}`),
    ...change.upgraded.map((s) => `^ ${s}`),
  ]) {
    ctx.log(`  ${line}`);
  }
  for (const id of change.removed) {
    ctx.log(`  - ${id}`);
  }
  return change;
}

export { CATALOG_FILES, importCatalog };
