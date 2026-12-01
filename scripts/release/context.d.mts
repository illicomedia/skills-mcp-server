// SPDX-FileCopyrightText: 2026 Frédéric Charles Viallet
// SPDX-License-Identifier: MIT
export interface ReleaseContext {
  pkgDir: string;
  interactive: boolean;
  fetchJson(url: string): Promise<any>;
  downloadSha1(url: string): Promise<string | null>;
  sh(
    command: string,
    args: string[],
    options?: { cwd?: string; interactive?: boolean; withStderr?: boolean; timeoutMs?: number },
  ): string;
  confirm(question: string): Promise<boolean>;
  smokeServer(installDir: string, version: string): Promise<{ tools: number }>;
  refusingServer(installDir: string): Promise<string>;
  sleep(ms: number): Promise<unknown>;
  log(message: string): void;
  ok(message: string): void;
  warn(message: string): void;
  join(...parts: string[]): string;
  resolve(path: string): string;
  readFile(path: string): string;
  writeFile(path: string, text: string): void;
  listDir(path: string): string[];
  copy(from: string, to: string): void;
  summary(markdown: string): void;
  env: Record<string, string | undefined>;
  makeTempDir(): string;
  removeDir(path: string): void;
  today(): string;
}
export interface Pkg {
  name: string;
  version: string;
  files?: string[];
  [key: string]: unknown;
}
/** The only branch releases are cut from. */
export const RELEASE_BRANCH: string;
/** Runs git with these arguments in the package folder; its trimmed output. */
export function git(ctx: ReleaseContext, ...args: string[]): string;
/** Runs npm with these arguments in the package folder; its trimmed output. */
export function npm(ctx: ReleaseContext, ...args: string[]): string;
