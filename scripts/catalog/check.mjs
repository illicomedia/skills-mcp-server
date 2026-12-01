// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * Checks a skills catalog before it ships: its JSON Schema (schemas/skills-catalog-v1.schema.json,
 * the contract with the skills repository), then what a schema cannot say: unique ids, and each
 * skill's versions strictly newest first. The import runs it on every export, and a test runs it
 * on the catalog this repository ships, so the server only ever reads a catalog that passed.
 */

import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';

const SCHEMA = JSON.parse(
  readFileSync(new URL('../../schemas/skills-catalog-v1.schema.json', import.meta.url), 'utf8'),
);

const validateSchema = new Ajv2020({ strict: true, allErrors: true }).compile(SCHEMA);

/** Whether SemVer `a` is newer than `b` (both "x.y.z", as the schema guarantees). */
function isNewer(a, b) {
  const [left, right] = [a.split('.').map(Number), b.split('.').map(Number)];
  const index = left.findIndex((part, i) => part !== right[i]);
  return index !== -1 && left[index] > right[index];
}

/** What a schema cannot say: ids listed once, versions strictly newest first. */
function orderProblems(skills) {
  const problems = [];
  const seen = new Set();
  for (const { id, versions } of skills) {
    if (seen.has(id)) {
      problems.push(`skill "${id}" is listed twice`);
    }
    seen.add(id);
    if (
      versions.some((version, i) => i > 0 && !isNewer(versions[i - 1].version, version.version))
    ) {
      problems.push(`the versions of "${id}" are not strictly newest first`);
    }
  }
  return problems;
}

/** Every problem of `catalog` (parsed JSON), or none when it may ship. */
function catalogProblems(catalog) {
  if (!validateSchema(catalog)) {
    return validateSchema.errors.map((error) => `${error.instancePath || '/'} ${error.message}`);
  }
  return orderProblems(catalog.skills);
}

export { catalogProblems, isNewer };
