import { z } from 'zod';

const EnvironmentSchema = z.object({
  LOG_LEVEL: z
    .enum(['debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency'])
    .default('info'),
  NUDOCS_API_KEY: z.string(),
  NUDOCS_SERVER_URL: z.string().default('https://nudocs.ai/'),
});

// Type for validated environment
export type ParsedEnvironment = z.infer<typeof EnvironmentSchema>;

/**
 * Validates and parses environment variables
 * @returns Parsed environment configuration
 * @throws ZodError if validation fails
 */
export function validateEnvironment(): ParsedEnvironment {
  try {
    return EnvironmentSchema.parse(process.env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errorMessages = error.errors
        .map(err => {
          const path = err.path.join('.');
          return `${path}: ${err.message}`;
        })
        .join('\n');

      throw new Error(`Environment validation failed:\n${errorMessages}`);
    }
    throw error;
  }
}

/**
 * Gets validated environment configuration with memoization
 */
export const getEnvironment = (() => {
  let cachedEnvironment: ParsedEnvironment | undefined;
  return (): ParsedEnvironment => {
    if (cachedEnvironment === undefined) {
      cachedEnvironment = validateEnvironment();
    }
    return cachedEnvironment;
  };
})();
