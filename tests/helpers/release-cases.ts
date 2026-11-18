import type { Pkg } from '../../scripts/release/context.mjs';
import { fakeWorld, NAME, PKG, type World } from './release-world.ts';

function listingFor(version: string): string {
  return JSON.stringify({
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: 'io.github.illicomedia/skills-mcp-server',
    description: 'QA skills for AI coding agents.',
    version,
    packages: [{ registryType: 'npm', identifier: NAME, version, transport: { type: 'stdio' } }],
  });
}

/** Small shared cases of the release-step tests: staged entries, CI runs, the MCP Registry listing. */
export const has = (calls: string[], prefix: string) =>
  calls.some((call) => call.startsWith(prefix));

export const STAGE_ENTRY = {
  id: 'stage-1',
  version: '1.5.0',
  shasum: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  afterPolls: 2,
};

export const RUN = { status: 'waiting', conclusion: null, html_url: 'https://github.com/run/1' };

export const STAGED = {
  versions: ['1.4.0', '1.5.0'],
  distTags: { latest: '1.4.0', next: '1.5.0' },
};

export const LISTED_PKG: Pkg = { ...PKG, mcpName: 'io.github.illicomedia/skills-mcp-server' };

export function withListing(version: string, overrides: Partial<World> = {}) {
  const world = fakeWorld(overrides);
  world.dirs.set('/repo', ['server.json']);
  world.files.set('/repo/server.json', listingFor(version));
  return world;
}

export const PUBLIC_150 = {
  versions: ['1.4.0', '1.5.0'],
  distTags: { latest: '1.4.0', next: '1.5.0' },
};
