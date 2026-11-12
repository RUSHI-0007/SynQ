import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const envSchema = z.object({
  PORT: z.string().default('4000'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  CLERK_SECRET_KEY: z.string().min(1),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_PRIVATE_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  LIVEKIT_URL: z.string().url().optional(),

  SANDBOX_PROVIDER: z.enum(['e2b', 'daytona', 'freestyle']).default('e2b'),
  
  // E2B Templates
  E2B_TEMPLATE_NEXTJS_TAILWIND: z.string().optional(),
  E2B_TEMPLATE_VANILLA_VITE: z.string().optional(),
  E2B_TEMPLATE_PYTHON_FASTAPI: z.string().optional(),
  E2B_TEMPLATE_PYTHON_BLANK: z.string().optional(),
  E2B_TEMPLATE_NODE_BLANK: z.string().optional(),
  E2B_TEMPLATE_GO_MODULE: z.string().optional(),
  E2B_TEMPLATE_RUST_CARGO: z.string().optional(),
  E2B_TEMPLATE_CPP_CMAKE: z.string().optional(),
  E2B_TEMPLATE_C_MAKE: z.string().optional(),

  // Daytona Templates
  DAYTONA_TEMPLATE_NEXTJS_TAILWIND: z.string().optional(),
  DAYTONA_TEMPLATE_VANILLA_VITE: z.string().optional(),
  DAYTONA_TEMPLATE_PYTHON_FASTAPI: z.string().optional(),
  DAYTONA_TEMPLATE_PYTHON_BLANK: z.string().optional(),
  DAYTONA_TEMPLATE_NODE_BLANK: z.string().optional(),
  DAYTONA_TEMPLATE_GO_MODULE: z.string().optional(),
  DAYTONA_TEMPLATE_RUST_CARGO: z.string().optional(),
  DAYTONA_TEMPLATE_CPP_CMAKE: z.string().optional(),
  DAYTONA_TEMPLATE_C_MAKE: z.string().optional(),

  // Freestyle Templates
  FREESTYLE_TEMPLATE_NEXTJS_TAILWIND: z.string().optional(),
  FREESTYLE_TEMPLATE_VANILLA_VITE: z.string().optional(),
  FREESTYLE_TEMPLATE_PYTHON_FASTAPI: z.string().optional(),
  FREESTYLE_TEMPLATE_PYTHON_BLANK: z.string().optional(),
  FREESTYLE_TEMPLATE_NODE_BLANK: z.string().optional(),
  FREESTYLE_TEMPLATE_GO_MODULE: z.string().optional(),
  FREESTYLE_TEMPLATE_RUST_CARGO: z.string().optional(),
  FREESTYLE_TEMPLATE_CPP_CMAKE: z.string().optional(),
  FREESTYLE_TEMPLATE_C_MAKE: z.string().optional(),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Invalid environment variables', _env.error.format());
  process.exit(1);
}

export const env = _env.data;
