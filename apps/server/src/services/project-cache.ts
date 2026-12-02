import { Project } from '@hackathon/shared-types';

export type StoredProject = Project & {
  ownerId: string;
  templateId: string;
  sandboxId?: string | null;
  previewUrl?: string | null;
};

/**
 * In-memory fallback cache for projects when Supabase is unreachable or
 * missing columns during local development.
 */
export const projectCache = new Map<string, StoredProject>();
