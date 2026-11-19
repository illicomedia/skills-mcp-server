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
import { CPP_MARKERS } from './languages/cpp/markers.js';
import { GO_MARKERS } from './languages/go/markers.js';
import { JAVA_MARKERS } from './languages/java/markers.js';
import { MAKEFILE_MARKERS } from './languages/makefile/markers.js';
import { NODE_MARKERS } from './languages/node/markers.js';
import { PHP_MARKERS, PHP_SOURCES } from './languages/php/markers.js';
import { PYTHON_MARKERS } from './languages/python/markers.js';
import { RUST_MARKERS } from './languages/rust/markers.js';
import { SHELL_MARKERS, SHELL_SOURCES } from './languages/shell/markers.js';
import { PROJECT_MARKERS } from './project-markers.js';
import { detectGitForge, detectWebProject } from './stack-signals.js';
import type { AuditContext, GitForge, LanguageFlags, ProjectFiles, StackTraits } from './types.js';

/** A Makefile target named qa* or test*. */
const MAKEFILE_QA_TARGET = /(?:^|\n)\s*(?:qa[a-z0-9_-]*|test[a-z0-9_-]*)\s*:/mu;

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
    return exists(file) ? readProjectText(file) : null;
  } catch {
    return null;
  }
}

/** A folder's entry names, or none when it is missing or unreadable. */
function readDirAt(dir: string): string[] {
  try {
    return exists(dir) ? listDir(dir) : [];
  } catch {
    return [];
  }
}

/** Whether a folder holds a file with this suffix (false when it is missing or unreadable). */
function hasFilesEndingWith(dir: string, suffix: string): boolean {
  try {
    return exists(dir) && listDir(dir).some((name) => name.endsWith(suffix));
  } catch {
    return false;
  }
}

/** The nearest `rel` from `root` upward; the search stops at the repository root (`.git`). */
function findUp(root: string, rel: string): string | null {
  let dir: string | null = root;
  while (dir !== null) {
    const candidate = path.join(dir, rel);
    if (exists(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    dir = parent === dir || exists(path.join(dir, '.git')) ? null : parent;
  }
  return null;
}

/** Files under `root` matching `predicate`, at most `maxDepth` folders deep, skipping ignored ones. */
function findFilesUnder(
  root: string,
  maxDepth: number,
  predicate: (relPath: string, fileName: string) => boolean,
): string[] {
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
  walk(root, '', 1);
  return matches;
}

function projectFiles(root: string): ProjectFiles {
  const nearest = (rel: string): string | null => findUp(root, rel);
  // A file found above the project (in a parent folder of the same repository), or null.
  const inParent = (rel: string): string | null => {
    const found = nearest(rel);
    return found !== null && path.dirname(found) !== root ? found : null;
  };
  return {
    fileExists: (rel) => exists(path.join(root, rel)),
    findUp: nearest,
    parentFileExists: (rel) => inParent(rel) !== null,
    readParentFile: (rel) => {
      const found = inParent(rel);
      return found === null ? null : readText(found);
    },
    hasDir: (rel) => {
      const dir = path.join(root, rel);
      return exists(dir) && isDirectory(dir);
    },
    readFile: (rel) => readText(path.join(root, rel)),
    readDir: (rel) => readDirAt(path.join(root, rel)),
    findFiles: (maxDepth, predicate) => findFilesUnder(root, maxDepth, predicate),
  };
}

/** Stack detection across the 8 Fredo QA language skills, from each stack's marker files. */
function detectLanguages(files: ProjectFiles, root: string): LanguageFlags {
  const hasSources = ({ dirs, extension }: { dirs: readonly string[]; extension: string }) =>
    dirs.some((dir) => hasFilesEndingWith(path.join(root, dir), extension));
  const isRust = RUST_MARKERS.manifest.isFoundIn(files);
  const isGo = GO_MARKERS.manifest.isFoundIn(files);
  const isNode = NODE_MARKERS.manifest.isFoundIn(files);
  const isPython = PYTHON_MARKERS.project.isFoundIn(files);
  const isJava = JAVA_MARKERS.project.isFoundIn(files);
  const isCpp = CPP_MARKERS.project.isFoundIn(files);
  const isPhp = PHP_MARKERS.manifest.isFoundIn(files) || hasSources(PHP_SOURCES);
  const isBash =
    !(isNode || isRust || isGo || isPython || isJava || isCpp || isPhp) &&
    (hasSources(SHELL_SOURCES) || SHELL_MARKERS.tooling.isFoundIn(files));
  return { isRust, isGo, isNode, isPython, isJava, isCpp, isPhp, isBash };
}

/** What the project has beyond its languages: QA runners, agent files, web origin, manifests. */
function detectTraits(files: ProjectFiles, languages: LanguageFlags): StackTraits {
  const { fileExists, hasDir, readFile } = files;
  const { isRust, isGo, isNode, isPython, isJava, isCpp, isBash } = languages;
  const makefile = fileExists('Makefile') ? (readFile('Makefile') ?? '') : '';
  const hasLocalQaRunner =
    PROJECT_MARKERS.localQaRunners.isFoundIn(files) || MAKEFILE_QA_TARGET.test(makefile);
  // Aligns with qa-core / qa-well-known: security.txt applies to HTTP origins, not CLI/libs/MCP.
  const isWebProject = detectWebProject(fileExists, hasDir);
  return {
    hasMakefile: MAKEFILE_MARKERS.buildRunners.isFoundIn(files),
    hasLocalQaRunner,
    hasAgentArtifacts: PROJECT_MARKERS.agentArtifacts.isFoundIn(files),
    isOfflineCliProject: !isWebProject && (isRust || isGo || isCpp || isBash || hasLocalQaRunner),
    isWebProject,
    hasEnvFiles: PROJECT_MARKERS.envFiles.isFoundIn(files),
    hasManifest:
      isNode ||
      isRust ||
      isGo ||
      isPython ||
      isJava ||
      isCpp ||
      PHP_MARKERS.manifest.isFoundIn(files),
  };
}

/** The code forge of the repository the project is in, from its git remote configuration. */
function gitForge({ findUp: nearest }: ProjectFiles): GitForge {
  const gitConfig = nearest('.git/config');
  return detectGitForge(gitConfig === null ? '' : (readText(gitConfig) ?? ''));
}

export function createAuditContext(projectPath: string): AuditContext {
  const resolvedPath = path.resolve(projectPath);
  const files = projectFiles(resolvedPath);
  const languages = detectLanguages(files, resolvedPath);
  return {
    projectPath,
    resolvedPath,
    parentPath: path.dirname(resolvedPath),
    stack: { ...languages, ...detectTraits(files, languages) },
    detectedForge: gitForge(files),
    ...files,
  };
}
