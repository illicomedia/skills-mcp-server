import process from 'node:process';
import { RELEASE_DATE } from '../../license/trust.js';
import { HELP_URL } from '../../links.js';
import { SERVER_VERSION } from '../../version.js';
import { releasedOn } from '../freshness.js';
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '../protocol.js';
import { adviceOf } from './advice.js';
import { READ_ONLY } from './annotations.js';
import { INTEGER, objectOf, STRING, STRINGS, TIER } from './output-schema.js';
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

const outputSchema = objectOf(
  {
    version: STRING,
    package: STRING,
    protocolVersion: STRING,
    supportedProtocolVersions: STRINGS,
    nodeVersion: STRING,
    skillsCount: INTEGER,
    licenseTier: TIER,
    helpUrl: STRING,
    releasedOn: STRING,
  },
  { updateAdvice: STRING },
);

function run({ license, catalog }: Parameters<ToolHandler['run']>[0]) {
  return {
    version: SERVER_VERSION,
    package: '@illicomedia/skills-mcp-server',
    protocolVersion: LATEST_PROTOCOL_VERSION,
    supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
    nodeVersion: process.version,
    skillsCount: catalog.all.length,
    licenseTier: license.tier.toUpperCase(),
    helpUrl: HELP_URL,
    releasedOn: releasedOn(RELEASE_DATE),
    ...adviceOf(license),
  };
}

const getVersion: ToolHandler = {
  definition,
  title: 'Server version',
  annotations: READ_ONLY,
  outputSchema,
  run,
};

export { getVersion };
