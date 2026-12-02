// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT

export interface CatalogVersion {
  readonly version: string;
  readonly skill: string;
  readonly license: string;
}

/** The part of a parsed catalog the import reads. */
export interface CatalogView {
  readonly skills: readonly { readonly id: string; readonly versions: readonly CatalogVersion[] }[];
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
  readFile(file: string): Buffer;
  readonly current: CatalogView;
  copyFile(from: string, to: string): void;
  log(line: string): void;
}

/** The file an export holds and the import copies; its pin is `<file>.sha3-512`. */
export const CATALOG_FILE: string;
export function importCatalog(
  ctx: ImportContext,
  options: { exportDir: string; targetDir: string; allowRemoval?: boolean },
): CatalogChange;
