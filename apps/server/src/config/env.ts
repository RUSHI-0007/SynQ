import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed ? trimmed : undefined;
  });

export const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    SUPABASE_URL: z.string().url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    CLERK_SECRET_KEY: z.string().min(1),
    CLERK_JWT_KEY: optionalNonEmpty,
    ALLOWED_ORIGINS: optionalNonEmpty,
    NEXT_PUBLIC_APP_URL: optionalNonEmpty,
    GEMINI_API_KEY: optionalNonEmpty,
    GITHUB_APP_ID: z.string().optional(),
    GITHUB_PRIVATE_KEY: z.string().optional(),
    GITHUB_WEBHOOK_SECRET: z.string().optional(),
    LIVEKIT_API_KEY: z.string().optional(),
    LIVEKIT_API_SECRET: z.string().optional(),
    LIVEKIT_URL: z.string().url().optional(),

    SANDBOX_PROVIDER: z.enum(['e2b', 'daytona', 'freestyle']).default('e2b'),

    // E2B configuration (single template; optional E2B_TEMPLATE_ID falls back to E2B default)
    E2B_API_KEY: z.string().optional(),
    E2B_TEMPLATE_ID: optionalNonEmpty,
  })
  .superRefine((data, ctx) => {
    if (data.SANDBOX_PROVIDER === 'e2b' && (!data.E2B_API_KEY || data.E2B_API_KEY.trim() === '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['E2B_API_KEY'],
        message: 'E2B_API_KEY is required when SANDBOX_PROVIDER=e2b',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    console.error('❌ Invalid environment variables', parsed.error.format());
    process.exit(1);
  }
  return parsed.data;
}

export const env = parseEnv();

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

/**
 * Resolves allowed browser origins from ALLOWED_ORIGINS (comma-separated)
 * and NEXT_PUBLIC_APP_URL. No localhost fallback in production.
 */
export function getAllowedOrigins(config: EnvConfig = env): string[] {
  const origins = new Set<string>();

  if (config.ALLOWED_ORIGINS) {
    for (const part of config.ALLOWED_ORIGINS.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) origins.add(normalized);
    }
  }

  if (config.NEXT_PUBLIC_APP_URL) {
    const normalizedAppUrl = normalizeOrigin(config.NEXT_PUBLIC_APP_URL);
    if (normalizedAppUrl) origins.add(normalizedAppUrl);
  }

  return Array.from(origins);
}

function matchesOriginPattern(origin: string, pattern: string): boolean {
  const normalizedOrigin = normalizeOrigin(origin);
  const normalizedPattern = normalizeOrigin(pattern);

  if (normalizedOrigin === normalizedPattern) return true;

  // Support wildcard subdomain entries such as https://*.vercel.app
  if (normalizedPattern.includes('://*.')) {
    const [scheme, hostSuffix] = normalizedPattern.split('://*.');
    if (scheme && hostSuffix) {
      return (
        normalizedOrigin.startsWith(`${scheme}://`) &&
        normalizedOrigin.endsWith(`.${hostSuffix}`) &&
        normalizedOrigin.length > `${scheme}://.${hostSuffix}`.length
      );
    }
  }

  return false;
}

export function isOriginAllowed(origin: string | undefined, config: EnvConfig = env): boolean {
  const allowed = getAllowedOrigins(config);

  if (config.NODE_ENV !== 'production') {
    if (!origin || allowed.length === 0) return true;
    return allowed.some((pattern) => matchesOriginPattern(origin, pattern)) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizeOrigin(origin));
  }

  if (!origin) return false;
  return allowed.some((pattern) => matchesOriginPattern(origin, pattern));
}

export function getAppBaseUrl(requestOrigin?: string, config: EnvConfig = env): string {
  if (config.NEXT_PUBLIC_APP_URL) {
    return normalizeOrigin(config.NEXT_PUBLIC_APP_URL);
  }

  const concreteAllowed = getAllowedOrigins(config).find((o) => !o.includes('*'));
  if (concreteAllowed) {
    return concreteAllowed;
  }

  if (requestOrigin && isOriginAllowed(requestOrigin, config)) {
    return normalizeOrigin(requestOrigin);
  }

  if (config.NODE_ENV !== 'production') {
    return 'http://localhost:3000';
  }

  throw new Error('NEXT_PUBLIC_APP_URL or ALLOWED_ORIGINS must be configured in production');
}
