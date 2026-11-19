export type AuditSeverity = 'blocker' | 'warning' | 'info';

export interface AuditCheckResult {
  category: string;
  name: string;
  passed: boolean;
  severity: AuditSeverity;
  details: string;
}

export interface AuditOptions {
  confirm?: boolean;
}

/** Compact stack snapshot for agents (languages, web vs CLI, forge). */
export interface AuditStackSummary {
  languages: string[];
  isWebProject: boolean;
  isOfflineCliProject: boolean;
  hasLocalQaRunner: boolean;
  hasManifest: boolean;
  detectedForge: GitForge;
}

/** Split view so agents list what is OK as well as what needs attention. */
export interface AuditSummary {
  ok: string[];
  attention: string[];
}

export interface AuditReport {
  projectPath: string;
  timestamp: string;
  status: 'ready' | 'needs_attention';
  prerequisites: string;
  /** Share of presence checks that found their file or script, 0-100. */
  score: number;
  scope: string;
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  /** Detected project stack used to choose checks (empty in preview-only mode). */
  stack: AuditStackSummary;
  /** Human-readable pass/fail lists derived from results. */
  summary: AuditSummary;
  results: AuditCheckResult[];
  recommendations: string[];
  previewOnly?: boolean;
  requiresConfirmation?: boolean;
  message?: string;
}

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
 * The stack detected in a project: its languages and its traits. Exported since 3.2.1.
 * @public
 */
export interface StackDetection extends LanguageFlags, StackTraits {}

/**
 * How the audit reads the audited project. Each accessor fails soft: a missing or unreadable path
 * reads as absent, never as an error.
 */
export interface ProjectFiles {
  /** Whether `rel` exists at the project root (a file or a folder). */
  fileExists: (rel: string) => boolean;
  /**
   * Whether `rel` exists in a folder above the project. The search stops at the first folder
   * holding `.git`, else at the filesystem root.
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
}

export interface AuditContext extends ProjectFiles {
  projectPath: string;
  resolvedPath: string;
  parentPath: string;
  stack: StackDetection;
  detectedForge: GitForge;
}
