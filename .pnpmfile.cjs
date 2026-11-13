'use strict';
// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/**
 * pnpm hooks of this repository. `beforePacking` shapes the package.json that `pnpm pack` puts in
 * the published tarball: only what users and the registries read. Build scripts, dev tools and the
 * package manager pin stay in the repository (users run the `bin` entry; nothing runs at install).
 */

/** Fields the published package.json keeps, when the source has them. */
const PUBLISHED_FIELDS = [
  'name',
  'mcpName', // the MCP Registry checks it in the published package
  'version',
  'description',
  'keywords',
  'homepage',
  'bugs',
  'repository', // npm provenance checks it against the build's repository
  'license',
  'author',
  'type',
  'main',
  'types',
  'exports',
  'bin',
  'files',
  'engines',
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'peerDependenciesMeta',
  'publishConfig', // npm reads it from the tarball when publishing
];

/** Fields that stay in the repository. A field in neither list fails the package tests. */
const REPOSITORY_FIELDS = ['scripts', 'devDependencies', 'packageManager'];

/** The published package.json: the source's published fields, in the source's order. */
function publishedManifest(pkg) {
  return Object.fromEntries(Object.entries(pkg).filter(([key]) => PUBLISHED_FIELDS.includes(key)));
}

module.exports = {
  hooks: { beforePacking: publishedManifest },
  publishedManifest,
  PUBLISHED_FIELDS,
  REPOSITORY_FIELDS,
};
