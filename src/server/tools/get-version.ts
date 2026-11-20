import process from 'node:process';
import { HELP_URL } from '../../links.js';
import { SKILL_CATALOG } from '../../skills/skill-catalog.js';
import { SERVER_VERSION } from '../../version.js';
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '../protocol.js';
import type { ToolHandler } from './types.js';

const definition = {
  name: 'get_version',
  description:
    'Retrieve the active package version, protocol specification, and runtime metadata of the Fredo QA MCP Server.',
  inputSchema: {
    type: 'object' as const,
    properties: {},
    additionalProperties: false as const,
  },
};

function run({ license }: Parameters<ToolHandler['run']>[0]): string {
  return JSON.stringify(
    {
      version: SERVER_VERSION,
      package: '@illicomedia/skills-mcp-server',
      protocolVersion: LATEST_PROTOCOL_VERSION,
      supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
      nodeVersion: process.version,
      skillsCount: SKILL_CATALOG.all.length,
      licenseTier: license.tier.toUpperCase(),
      helpUrl: HELP_URL,
    },
    null,
    2,
  );
}

const getVersion: ToolHandler = { definition, run };

export { getVersion };
