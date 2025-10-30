import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {getVersion} from "./version.js";
import registerTools from "./tools.js";

export default async function createMCPServer(): Promise<McpServer> {
  const server = new McpServer(
    {
      name: 'nudocs-mcp',
      version: getVersion(),
    },
    {
      capabilities: {
        tools: {},
        logging: {},
      },
    }
  );

  registerTools(server);

  // Cleanup on exit
  process.prependListener('SIGINT', async () => {
    await server.close();
  });

  return server;
}
