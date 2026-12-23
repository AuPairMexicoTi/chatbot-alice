import { registerAs } from '@nestjs/config';

const splitOrigins = (value: string): string[] =>
  value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

// Cuantos proxies de confianza hay delante de la app (Caddy = 1). Sin esto
// req.ip es siempre la IP del proxy y todos los clientes comparten un unico
// cupo del Throttler, asi que una rafaga del CRM bloquea los webhooks de Meta.
// Acepta un numero de saltos o 'true'/'false'. En produccion el default es 1.
export const parseTrustProxy = (
  value: string | undefined,
  nodeEnv: string,
): number | boolean => {
  const raw = (value ?? '').trim().toLowerCase();

  if (raw === '') {
    return nodeEnv === 'production' ? 1 : false;
  }
  if (raw === 'true') {
    return true;
  }
  if (raw === 'false') {
    return false;
  }

  const hops = Number.parseInt(raw, 10);

  return Number.isInteger(hops) && hops >= 0 ? hops : false;
};

export const appConfig = registerAs('app', () => ({
  name: process.env.APP_NAME ?? 'chatbot-alice',
  displayName: process.env.APP_DISPLAY_NAME ?? 'ALICE',
  meaning: 'Artificial Labile Intelligence Cybernetic Existence',
  port: Number.parseInt(process.env.APP_PORT ?? '3000', 10),
  prefix: process.env.APP_PREFIX ?? 'api/v1',
  corsOrigins: splitOrigins(process.env.APP_CORS_ORIGINS ?? ''),
  bodyLimit: process.env.APP_BODY_LIMIT ?? '1mb',
  swaggerEnabled: process.env.SWAGGER_ENABLED === 'true',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  nodeEnv: process.env.NODE_ENV ?? 'development',
  trustProxy: parseTrustProxy(
    process.env.APP_TRUST_PROXY,
    process.env.NODE_ENV ?? 'development',
  ),
}));

export type AppConfig = ReturnType<typeof appConfig>;
