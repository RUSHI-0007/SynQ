import { createClient } from '@supabase/supabase-js';

const isProd = process.env.NODE_ENV === 'production';

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
  (!isProd ? 'http://localhost:54321' : 'https://unconfigured.supabase.co');

const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  (!isProd ? 'public-anon-key' : 'unconfigured-anon-key');

if (isProd && typeof window !== 'undefined' && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error('[Supabase] NEXT_PUBLIC_SUPABASE_URL is not configured in production.');
}

export const supabase = createClient(supabaseUrl, supabaseKey);
