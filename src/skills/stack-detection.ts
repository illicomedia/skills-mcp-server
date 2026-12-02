import path from 'node:path';
import process from 'node:process';
import { PHP_SOURCES } from '../audit/languages/php/markers.js';
import type { ProjectProbes } from '../audit/project-marker.js';
import { detectWebProject } from '../audit/stack-signals.js';
import { isObject } from '../json.js';
import { exists, isDirectory, listDir, readProjectText } from '../security/path-guard.js';
import {
  BASH_SKILL,
  CORE_SKILLS,
  MCP_SKILL,
  PHP_SKILL,
  STACK_ROUTES,
  WEB_SKILLS,
} from './stack-skills.js';

/** Whether a dependency block of package.json names an MCP SDK package. */
function declaresMcpSdk(block: unknown): boolean {
  return (
    isObject(block) && Object.keys(block).some((name) => name.startsWith('@modelcontextprotocol/'))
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

/** Skill IDs suggested by workspace files (always includes CORE_SKILLS). */
function detectProjectSkills(projectPath: string = process.cwd()): string[] {
  const detected = new Set<string>(CORE_SKILLS);
  const probes = projectProbes(projectPath);
  for (const route of STACK_ROUTES) {
    if (route.marker.isFoundIn(probes)) {
      addSkills(detected, route.skills);
    }
  }
  if (detectWebProject(probes.fileExists, probes.hasDir)) {
    addSkills(detected, WEB_SKILLS);
  }
  if (packageJsonIndicatesMcp(path.join(projectPath, 'package.json'))) {
    detected.add(MCP_SKILL);
  }
  if (hasPhpSources(projectPath)) {
    detected.add(PHP_SKILL);
  }
  if (namesIn(projectPath).some((name) => name.endsWith('.sh') || name === 'scripts')) {
    detected.add(BASH_SKILL);
  }
  return Array.from(detected);
}

export { detectProjectSkills };
