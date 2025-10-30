#!/usr/bin/env node
import startStdioServer from './mcp/stdio.js';
import { logger } from './mcp/logger.js';
import { getEnvironment } from './mcp/environment.js';

async function main() {
  const env = getEnvironment();
  logger.info(null, `Connected to Nudocs server on ${env.NUDOCS_SERVER_URL}`);

  await startStdioServer();

  // Cleanup on exit
  process.on('SIGINT', async () => {
    process.exit(0);
  });
}

main().catch(error => {
  logger.error(null, 'Failed to start server', { error: error.message, stack: error.stack });
  process.exit(1);
});
