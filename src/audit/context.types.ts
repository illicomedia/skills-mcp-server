/**
 * Contracts for the audited project context (implemented by ProjectAuditContext in context.ts).
 */

export type GitForge = 'github' | 'gitlab' | 'forgejo' | 'bitbucket' | 'azure' | 'unknown';

/** The language stacks a project uses: one flag per Fredo QA language skill. */
export interface LanguageFlags {
  /** A Cargo manifest. */
  isRust: boolean;
  /** A Go module. */
  isGo: boolean;
  /** A package.json. */
  isNode: boolean;
  /** A Python project or requirements file (pyproject.toml, requirements.txt, ...). */
  isPython: boolean;
  /** A Maven or Gradle build, or its wrapper. */
  isJava: boolean;
  /** A C/C++ build (CMake, Meson, Autoconf) or a compilation database. */
  isCpp: boolean;
  /** A composer.json, or .php sources in the usual folders. */
  isPhp: boolean;
  /** Shell scripts or shell tooling, in a project of none of the other languages. */
  isBash: boolean;
}

/** What a project has beyond its languages. */
export interface StackTraits {
  /** A build runner: a Makefile, but also a justfile or scripts/qa.sh alone. */
  hasMakefile: boolean;
  /** Local QA automation: a QA script, a task runner, git hooks or a Makefile qa/test target. */
  hasLocalQaRunner: boolean;
  /** Files for AI coding agents (.claude/, .cursor/, AGENTS.md, ...), here or above for AGENTS.md. */
  hasAgentArtifacts: boolean;
  /**
   * Not a website, and Rust, Go, C/C++ or shell, or with a local QA runner. Despite the name, any
   * such project counts, libraries included.
   */
  isOfflineCliProject: boolean;
  /**
   * Serves an HTTP origin: a web document root, a web framework, a bundler with a static root, or
   * a nested web package.
   */
  isWebProject: boolean;
  /** A .env file (or a variant: .env.local, .env.example, ...) at the project root. */
  hasEnvFiles: boolean;
  /** A dependency manifest of a known stack (composer.json for PHP, not loose .php files). */
  hasManifest: boolean;
}

/**
 * Full audit context: project identity, stack, forge, and fail-soft filesystem probes
 * (missing or unreadable paths read as absent, never as errors).
 */
export interface AuditContext {
  /** The project folder, absolute. */
  resolvedPath: string;
  stack: LanguageFlags & StackTraits;
  detectedForge: GitForge;
  /** The targets the project's Makefile declares (none without one), read once per audit. */
  makefileTargets: ReadonlySet<string>;
  /** The package.json scripts that have a command (none without one), read once per audit. */
  packageScripts: ReadonlySet<string>;

  /** Whether `rel` exists at the project root (a file or a folder). */
  fileExists: (rel: string) => boolean;
  /**
   * Whether `rel` exists in a folder above the project, up to the repository root (the nearest
   * folder holding `.git`). Outside a repository nothing above the project counts.
   */
  parentFileExists: (rel: string) => boolean;
  /** The nearest `rel` from the project folder upward (stopping as parentFileExists does), or null. */
  findUp: (rel: string) => string | null;
  /** Files under the project, at most `maxDepth` folders deep, skipping build and vendor folders. */
  findFiles: (
    maxDepth: number,
    predicate: (relPath: string, fileName: string) => boolean,
  ) => string[];
  /** Whether `rel` is a folder at the project root. */
  hasDir: (rel: string) => boolean;
  /** The text of `rel`, or null when it is missing, too large or not a regular file. */
  readFile: (rel: string) => string | null;
  /** The text of the nearest `rel` above the project (see parentFileExists), or null. */
  readParentFile: (rel: string) => string | null;
  /** The entry names of the folder `rel`, or none. */
  readDir: (rel: string) => string[];
  /** The entry names of the nearest `rel` folder from the project upward, or none. */
  readFindUpDir: (rel: string) => string[];
}
