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
import { detectGitForge, detectWebProject } from './stack-signals.js';
import type { AuditContext, GitForge, StackDetection } from './types.js';

/** A Makefile target named qa* or test*. */
const MAKEFILE_QA_TARGET = /(?:^|\n)\s*(?:qa[a-z0-9_-]*|test[a-z0-9_-]*)\s*:/mu;

/** The file accessors of an audit, bound to the audited project. */
type ProjectFiles = Omit<
  AuditContext,
  'projectPath' | 'resolvedPath' | 'parentPath' | 'stack' | 'detectedForge'
>;

/** The language stacks a project uses (the first eight fields of StackDetection). */
type Languages = Pick<
  StackDetection,
  'isRust' | 'isGo' | 'isNode' | 'isPython' | 'isJava' | 'isCpp' | 'isPhp' | 'isBash'
>;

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
function detectLanguages({ fileExists, hasDir }: ProjectFiles, root: string): Languages {
  const isRust = fileExists('Cargo.toml');
  const isGo = fileExists('go.mod');
  const isNode = fileExists('package.json');
  const isPython = ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile'].some(fileExists);
  const isJava = ['pom.xml', 'build.gradle', 'build.gradle.kts', 'mvnw', 'gradlew'].some(
    fileExists,
  );
  const isCpp = ['CMakeLists.txt', 'compile_commands.json', 'meson.build', 'configure.ac'].some(
    fileExists,
  );
  const isPhp =
    fileExists('composer.json') ||
    ['.', 'public/api', 'api', 'src'].some((dir) =>
      hasFilesEndingWith(path.join(root, dir), '.php'),
    );
  const hasShellScripts =
    hasFilesEndingWith(root, '.sh') || hasFilesEndingWith(path.join(root, 'scripts'), '.sh');
  const isBash =
    !(isNode || isRust || isGo || isPython || isJava || isCpp || isPhp) &&
    (hasShellScripts || fileExists('.shellcheckrc') || hasDir('tests/bats'));
  return { isRust, isGo, isNode, isPython, isJava, isCpp, isPhp, isBash };
}

/** What the project has beyond its languages: QA runners, agent files, web origin, manifests. */
function detectTraits(
  { fileExists, hasDir, parentFileExists, readFile }: ProjectFiles,
  languages: Languages,
): Omit<StackDetection, keyof Languages> {
  const { isRust, isGo, isNode, isPython, isJava, isCpp, isBash } = languages;
  const makefile = fileExists('Makefile') ? (readFile('Makefile') ?? '') : '';
  const hasLocalQaRunner =
    ['scripts/qa.sh', 'scripts/qa', 'justfile', 'Taskfile.yml', 'Taskfile.yaml', 'Taskfile'].some(
      fileExists,
    ) ||
    hasDir('.githooks') ||
    ['.git/hooks/pre-push', '.git/hooks/pre-commit'].some(fileExists) ||
    MAKEFILE_QA_TARGET.test(makefile);
  // Aligns with qa-core / qa-well-known: security.txt applies to HTTP origins, not CLI/libs/MCP.
  const isWebProject = detectWebProject(fileExists, hasDir);
  return {
    hasMakefile: ['Makefile', 'justfile', 'scripts/qa.sh'].some(fileExists),
    hasLocalQaRunner,
    hasAgentArtifacts:
      ['.agents', '.claude', '.cursor', '.windsurf'].some(hasDir) ||
      fileExists('AGENTS.md') ||
      parentFileExists('AGENTS.md'),
    isOfflineCliProject: !isWebProject && (isRust || isGo || isCpp || isBash || hasLocalQaRunner),
    isWebProject,
    hasEnvFiles: ['.env', '.env.local', '.env.prod', '.env.example'].some(fileExists),
    hasManifest:
      isNode || isRust || isGo || isPython || isJava || isCpp || fileExists('composer.json'),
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
