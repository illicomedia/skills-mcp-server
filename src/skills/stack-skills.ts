/**
 * Which skills a project needs, by what it holds. The languages reuse the audit's markers, so
 * `sync_workspace_skills` and `quick_check` agree on a project's stacks; the other signals are the
 * skills' own. tests/skills/stack-skills.test.ts checks that every skill named here is in the
 * catalog.
 */

import { CPP_MARKERS } from '../audit/languages/cpp/markers.js';
import { GO_MARKERS } from '../audit/languages/go/markers.js';
import { JAVA_MARKERS } from '../audit/languages/java/markers.js';
import { NODE_MARKERS } from '../audit/languages/node/markers.js';
import { PHP_MARKERS } from '../audit/languages/php/markers.js';
import { PYTHON_MARKERS } from '../audit/languages/python/markers.js';
import { RUST_MARKERS } from '../audit/languages/rust/markers.js';
import { defineMarkers, type ProjectMarker } from '../audit/project-marker.js';

/** Skills a project needs when it holds `marker`. */
interface SkillRoute {
  readonly marker: ProjectMarker;
  readonly skills: readonly string[];
}

/** Skills every project keeps (prune never archives them). */
const CORE_SKILLS: readonly string[] = Object.freeze(['qa-core', 'dev-flow']);

/** Skills of a project served on the web (detected as the audit detects it). */
const WEB_SKILLS: readonly string[] = Object.freeze([
  'qa-accessibility',
  'qa-cnil',
  'qa-gdpr-rgpd',
  'qa-performance',
  'qa-seo-website',
]);

/** Skills found by reading the project, not by a path (stack-detection.ts), and the PHP skill. */
const BASH_SKILL = 'qa-bash';
const MCP_SKILL = 'qa-mcp';
const PHP_SKILL = 'qa-php';

/** Paths only the skills look for (the audit's rule is stricter: a bare public/ is no website). */
const SKILL_PATHS = defineMarkers({
  devops: {
    files: ['Dockerfile', 'docker-compose.yml'],
    dirs: ['.github/workflows', 'infra/docker'],
  },
  dns: { files: ['named.conf'], dirs: ['bind', 'dns', 'infra/dns', 'mail'] },
  mcp: { files: ['mcp.json', 'mcp_config.json', 'server.json'], dirs: ['packages/mcp-server'] },
  supplyChain: { files: ['Cargo.toml', 'go.mod', 'package.json'] },
  typescript: { files: ['tsconfig.json'] },
  web: { dirs: ['public', 'src/app', 'src/pages', 'website'] },
  wellKnown: { dirs: ['.well-known', 'public/.well-known', 'website/public/.well-known'] },
});

const STACK_ROUTES: readonly SkillRoute[] = Object.freeze([
  { marker: CPP_MARKERS.project, skills: ['qa-c-cpp'] },
  { marker: GO_MARKERS.manifest, skills: ['qa-go'] },
  { marker: JAVA_MARKERS.project, skills: ['qa-java'] },
  { marker: NODE_MARKERS.manifest, skills: ['qa-javascript-typescript'] },
  { marker: PHP_MARKERS.project, skills: [PHP_SKILL] },
  { marker: PYTHON_MARKERS.project, skills: ['qa-python'] },
  { marker: RUST_MARKERS.manifest, skills: ['qa-rust'] },
  { marker: SKILL_PATHS.devops, skills: ['qa-devops', 'qa-security'] },
  { marker: SKILL_PATHS.dns, skills: ['qa-emails-dns'] },
  { marker: SKILL_PATHS.mcp, skills: [MCP_SKILL] },
  { marker: SKILL_PATHS.supplyChain, skills: ['qa-cra-software-supply-chain'] },
  { marker: SKILL_PATHS.typescript, skills: ['qa-javascript-typescript'] },
  { marker: SKILL_PATHS.web, skills: WEB_SKILLS },
  { marker: SKILL_PATHS.wellKnown, skills: ['qa-well-known'] },
]);

export { BASH_SKILL, CORE_SKILLS, MCP_SKILL, STACK_ROUTES, WEB_SKILLS };
