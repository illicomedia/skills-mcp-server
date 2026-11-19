import path from 'node:path';
import process from 'node:process';
import { PHP_SOURCES } from '../audit/languages/php/markers.js';
import { loadStackMarkers } from '../audit/markers/load.js';
import type { ProjectProbes } from '../audit/markers/project-marker.js';
import { detectWebProject } from '../audit/stack-signals.js';
import { exists, isDirectory, listDir, readProjectText } from '../security/path-guard.js';
import type { PathGroup } from './stack-indicators.js';
import { CORE_SKILL_IDS, STACK_SKILLS } from './stack-indicators.js';

/** Whether a dependency block of package.json names an MCP SDK package. */
function declaresMcpSdk(block: unknown): boolean {
  return (
    typeof block === 'object' &&
    block !== null &&
    Object.keys(block).some((name) => name.startsWith('@modelcontextprotocol/'))
  );
}

/** Reads a directory for detection: an unreadable one simply holds nothing. */
function namesIn(directory: string): string[] {
  try {
    return listDir(directory);
  } catch {
    return [];
  }
}

/**
 * MCP Registry / SDK signals in package.json (not a bare "modelcontextprotocol" substring).
 * Official npm ownership marker is `mcpName`; SDK users depend on `@modelcontextprotocol/*`.
 */
function packageJsonIndicatesMcp(packageJsonPath: string): boolean {
  try {
    const pkg = JSON.parse(readProjectText(packageJsonPath)) as Record<string, unknown>;
    if (typeof pkg.mcpName === 'string' && pkg.mcpName.trim().length > 0) {
      return true;
    }
    const depBlocks = [
      pkg.dependencies,
      pkg.devDependencies,
      pkg.peerDependencies,
      pkg.optionalDependencies,
    ];
    return depBlocks.some(declaresMcpSdk);
  } catch {
    return false;
  }
}

function projectProbes(projectPath: string): ProjectProbes {
  return {
    fileExists: (rel) => exists(path.join(projectPath, rel)),
    hasDir: (rel) => isDirectory(path.join(projectPath, rel)),
  };
}

function pathGroupPresent(projectPath: string, group: PathGroup): boolean {
  const inProject = (rel: string) => path.join(projectPath, rel);
  return (
    group.files.some((file) => exists(inProject(file))) ||
    group.dirs.some((dir) => exists(inProject(dir)))
  );
}

function hasPhpSources(projectPath: string): boolean {
  return PHP_SOURCES.dirs.some((dir) =>
    namesIn(path.join(projectPath, dir)).some((name) => name.endsWith(PHP_SOURCES.extension)),
  );
}

function addSkills(target: Set<string>, skills: readonly string[]): void {
  for (const skill of skills) {
    target.add(skill);
  }
}

/** Skill IDs suggested by workspace files (always includes CORE_SKILL_IDS). */
function detectProjectSkills(projectPath: string = process.cwd()): string[] {
  const detected = new Set<string>(CORE_SKILL_IDS);
  const probes = projectProbes(projectPath);
  const inProject = (rel: string) => path.join(projectPath, rel);

  for (const [stackId, route] of Object.entries(STACK_SKILLS.languages)) {
    const marker = loadStackMarkers(stackId)[route.marker];
    if (marker?.isFoundIn(probes)) {
      addSkills(detected, route.skills);
    }
  }

  if (detectWebProject(probes.fileExists, probes.hasDir)) {
    addSkills(detected, STACK_SKILLS.auditSignals.web);
  }

  for (const group of Object.values(STACK_SKILLS.pathGroups)) {
    if (pathGroupPresent(projectPath, group)) {
      addSkills(detected, group.skills);
    }
  }

  if (packageJsonIndicatesMcp(inProject('package.json'))) {
    detected.add(STACK_SKILLS.procedural.mcp);
  }
  if (hasPhpSources(projectPath)) {
    detected.add(STACK_SKILLS.procedural.php);
  }
  if (namesIn(projectPath).some((name) => name.endsWith('.sh') || name === 'scripts')) {
    detected.add(STACK_SKILLS.procedural.bash);
  }

  return Array.from(detected);
}

export { detectProjectSkills };
