export function validateEnvironment(config: Record<string, unknown>): Record<string, unknown> {
  const port = Number(config.PORT ?? 4000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port.');
  }

  return config;
}
