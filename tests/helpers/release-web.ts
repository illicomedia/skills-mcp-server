import type { World } from './release-world.ts';

/** The release workflow's runs, as the GitHub API lists them. */
function workflowRuns(world: World): unknown {
  if (world.run === 'unreachable') {
    throw new Error('403 rate limit exceeded');
  }
  if (world.run === 'empty') {
    return {};
  }
  return { workflow_runs: world.run ? [world.run] : [] };
}

/** The versions the MCP Registry lists for the server. */
function registryListing(world: World): unknown {
  if (world.listedVersions === null) {
    return {};
  }
  return {
    servers: world.listedVersions.map((version) => ({
      server: { name: 'io.github.illicomedia/skills-mcp-server', version },
    })),
  };
}

/** The CI checks of a commit, as the GitHub API lists them. */
function checkRuns(world: World): unknown {
  if (world.ci === 'unreachable') {
    throw new Error('403 rate limit exceeded');
  }
  const conclusion = world.ci === 'green' ? 'success' : 'failure';
  return { check_runs: [{ name: 'quality', status: 'completed', conclusion }] };
}

/** What the fake GitHub API and MCP Registry answer for `url`; throws as a failed request does. */
export function fakeWebAnswer(world: World, url: string): unknown {
  if (url.includes('/actions/workflows/release.yml/runs')) {
    return workflowRuns(world);
  }
  if (url.startsWith('https://registry.modelcontextprotocol.io/')) {
    return registryListing(world);
  }
  return checkRuns(world);
}
