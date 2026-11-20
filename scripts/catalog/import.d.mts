// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

/** The part of a SkillCatalog the import reads. */
export interface CatalogView {
  readonly all: readonly { readonly id: string; readonly versions: readonly CatalogVersion[] }[];
  find(id: string): { readonly id: string; readonly versions: readonly CatalogVersion[] } | undefined;
}

export interface CatalogVersion {
  readonly version: string;
  readonly skill: string;
  readonly license: string;
}

/** What importing a catalog changes, and what it may not change. */
export interface CatalogChange {
  added: string[];
  removed: string[];
  upgraded: string[];
  unchanged: string[];
  refused: string[];
}

export interface ImportContext {
  loadCatalog(dir: string): CatalogView;
  readonly current: CatalogView;
  copyFile(from: string, to: string): void;
  log(line: string): void;
}

/** The two files of an export: the catalog and its SHA3-512 pin. */
export const CATALOG_FILES: string[];
export function importCatalog(
  ctx: ImportContext,
  options: { exportDir: string; targetDir: string; allowRemoval?: boolean },
): CatalogChange;
