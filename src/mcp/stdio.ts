import createMCPServer from './server.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { logger } from './logger.js';
import { getVersion } from './version.js';

export default async function startStdioServer() {
  // Start MCP server on stdio
  const server = await createMCPServer();
  const transport = new StdioServerTransport();

  await server.connect(transport);
  logger.info(null, `Nudocs MCP server ${getVersion()} running on stdio`);
}
