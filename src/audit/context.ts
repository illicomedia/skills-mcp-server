import path from 'node:path';
import {
  type DirEntry,
  exists,
  isDirectory,
  listDir,
  listDirEntries,
  readProjectText,
} from '../security/path-guard.js';
import { DEFAULT_IGNORED_SCAN_DIRS } from './constants.js';
import type { AuditContext, GitForge, LanguageFlags, StackTraits } from './context.types.js';
import { CPP_MARKERS } from './languages/cpp/markers.js';
import { GO_MARKERS } from './languages/go/markers.js';
import { JAVA_MARKERS } from './languages/java/markers.js';
import { MAKEFILE_MARKERS } from './languages/makefile/markers.js';
import { declaresTarget, makefileTargets } from './languages/makefile/targets.js';
import { NODE_MARKERS } from './languages/node/markers.js';
import { PHP_MARKERS, PHP_SOURCES } from './languages/php/markers.js';
import { PYTHON_MARKERS } from './languages/python/markers.js';
import { RUST_MARKERS } from './languages/rust/markers.js';
import { SHELL_MARKERS, SHELL_SOURCES } from './languages/shell/markers.js';
import { PROJECT_MARKERS } from './project-markers.js';
import { detectGitForge, detectWebProject } from './stack-signals.js';

function readEntries(directory: string): DirEntry[] {
  try {
    return listDirEntries(directory);
  } catch {
    return [];
  }
}

/** A file's text, or null when it is missing or unreadable. */
function readText(file: string): string | null {
  try {
    return readProjectText(file);
  } catch {
    return null;
  }
}

/** A folder's entry names, or none when it is missing or unreadable. */
function readDirAt(dir: string): string[] {
  try {
    return listDir(dir);
  } catch {
    return [];
  }
}

/**
 * The top of the upward search from `project`: the nearest folder holding `.git` (a folder, or a
 * file in a worktree), or the project itself when no repository holds it. Loose files above a
 * project (a home folder, /tmp) belong to someone else.
 */
function searchTop(project: string): string {
  let dir = project;
  while (!exists(path.join(dir, '.git'))) {
    const parent = path.dirname(dir);
    if (parent === dir) {
      return project;
    }
    dir = parent;
  }
  return dir;
}

/**
 * One audited project: its root, detected stack, forge, and fail-soft filesystem probes.
 * Callers keep using the AuditContext shape; this class owns the root path as identity.
 */
class ProjectAuditContext implements AuditContext {
  readonly resolvedPath: string;
  readonly #searchTop: string;
  /** What each parser made of each file, for `parsed`. */
  readonly #parsed = new Map<(text: string | null) => unknown, Map<string, unknown>>();
  readonly stack: LanguageFlags & StackTraits;
  readonly detectedForge: GitForge;

  constructor(projectPath: string) {
    this.resolvedPath = path.resolve(projectPath);
    this.#searchTop = searchTop(this.resolvedPath);
    const languages = this.#detectLanguages();
    this.stack = { ...languages, ...this.#detectTraits(languages) };
    this.detectedForge = this.#gitForge();
  }

  fileExists(rel: string): boolean {
    return exists(path.join(this.resolvedPath, rel));
  }

  findUp(rel: string): string | null {
    let dir = this.resolvedPath;
    while (!exists(path.join(dir, rel))) {
      if (dir === this.#searchTop) {
        return null;
      }
      dir = path.dirname(dir);
    }
    return path.join(dir, rel);
  }

  parentFileExists(rel: string): boolean {
    return this.#inParent(rel) !== null;
  }

  readParentFile(rel: string): string | null {
    const found = this.#inParent(rel);
    return found === null ? null : readText(found);
  }

  hasDir(rel: string): boolean {
    const dir = path.join(this.resolvedPath, rel);
    return isDirectory(dir);
  }

  parsed<T>(rel: string, parse: (text: string | null) => T): T {
    const values = this.#parsed.get(parse) ?? new Map<string, unknown>();
    this.#parsed.set(parse, values);
    if (!values.has(rel)) {
      values.set(rel, parse(this.readFile(rel)));
    }
    return values.get(rel) as T;
  }

  readFile(rel: string): string | null {
    return readText(path.join(this.resolvedPath, rel));
  }

  readDir(rel: string): string[] {
    return readDirAt(path.join(this.resolvedPath, rel));
  }

  readFindUpDir(rel: string): string[] {
    const found = this.findUp(rel);
    return found === null ? [] : readDirAt(found);
  }

  findFiles(maxDepth: number, predicate: (relPath: string, fileName: string) => boolean): string[] {
    const matches: string[] = [];
    const walk = (currentDir: string, currentRel: string, depth: number): void => {
      if (depth > maxDepth) {
        return;
      }
      for (const entry of readEntries(currentDir)) {
        const relPath = currentRel ? `${currentRel}/${entry.name}` : entry.name;
        if (entry.isDirectory() && !DEFAULT_IGNORED_SCAN_DIRS.has(entry.name)) {
          walk(path.join(currentDir, entry.name), relPath, depth + 1);
        } else if (entry.isFile() && predicate(relPath, entry.name)) {
          matches.push(relPath);
        }
      }
    };
    walk(this.resolvedPath, '', 1);
    return matches;
  }

  /** A file found above the project (same repository), or null. */
  #inParent(rel: string): string | null {
    const found = this.findUp(rel);
    return found !== null && path.dirname(found) !== this.resolvedPath ? found : null;
  }

  #hasSources({ dirs, extension }: { dirs: readonly string[]; extension: string }): boolean {
    return dirs.some((dir) => this.readDir(dir).some((name) => name.endsWith(extension)));
  }

  #detectLanguages(): LanguageFlags {
    const isRust = RUST_MARKERS.manifest.isFoundIn(this);
    const isGo = GO_MARKERS.manifest.isFoundIn(this);
    const isNode = NODE_MARKERS.manifest.isFoundIn(this);
    const isPython = PYTHON_MARKERS.project.isFoundIn(this);
    const isJava = JAVA_MARKERS.project.isFoundIn(this);
    const isCpp = CPP_MARKERS.project.isFoundIn(this);
    const isPhp = PHP_MARKERS.manifest.isFoundIn(this) || this.#hasSources(PHP_SOURCES);
    const isBash =
      !(isNode || isRust || isGo || isPython || isJava || isCpp || isPhp) &&
      (this.#hasSources(SHELL_SOURCES) || SHELL_MARKERS.tooling.isFoundIn(this));
    return { isRust, isGo, isNode, isPython, isJava, isCpp, isPhp, isBash };
  }

  #detectTraits(languages: LanguageFlags): StackTraits {
    const { isRust, isGo, isNode, isPython, isJava, isCpp, isBash } = languages;
    const hasLocalQaRunner =
      PROJECT_MARKERS.localQaRunners.isFoundIn(this) ||
      declaresTarget(this.parsed('Makefile', makefileTargets), ['qa', 'test']);
    const isWebProject = detectWebProject(this.fileExists.bind(this), this.hasDir.bind(this));
    return {
      hasMakefile: MAKEFILE_MARKERS.buildRunners.isFoundIn(this),
      hasLocalQaRunner,
      hasAgentArtifacts: PROJECT_MARKERS.agentArtifacts.isFoundIn(this),
      isOfflineCliProject: !isWebProject && (isRust || isGo || isCpp || isBash || hasLocalQaRunner),
      isWebProject,
      hasEnvFiles: PROJECT_MARKERS.envFiles.isFoundIn(this),
      hasManifest:
        isNode ||
        isRust ||
        isGo ||
        isPython ||
        isJava ||
        isCpp ||
        PHP_MARKERS.manifest.isFoundIn(this),
    };
  }

  #gitForge(): GitForge {
    const gitConfig = this.findUp('.git/config');
    return detectGitForge(gitConfig === null ? '' : (readText(gitConfig) ?? ''));
  }
}

export function createAuditContext(projectPath: string): AuditContext {
  return new ProjectAuditContext(projectPath);
}
