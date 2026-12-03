import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { getApiUrl, getApiHeaders } from '@/lib/api-client';

export interface Teammate {
  id: string;
  name: string;
  avatarUrl: string;
  role: 'owner' | 'member';
  customRole?: string | null;
}

export function useTeammates(projectId: string) {
  const { getToken } = useAuth();
  const [teammates, setTeammates] = useState<Teammate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchTeammates = useCallback(async (silent = false) => {
    if (!projectId) return;
    try {
      if (!silent) setIsLoading(true);
      const token = await getToken();
      const res = await fetch(getApiUrl(`api/projects/${projectId}/teammates`), {
        headers: getApiHeaders(token)
      });

      if (!res.ok) {
        throw new Error('Failed to fetch teammates');
      }

      const data = await res.json();
      setTeammates(data || []);
    } catch (err: any) {
      console.error('[useTeammates] Failed to load real data', err);
      if (!silent) setTeammates([]); // Strictly empty array on initial error, no fake users
      setError(err);
    } finally {
      setIsLoading(false);
    }
  }, [projectId, getToken]);

  useEffect(() => {
    fetchTeammates(false);
  }, [fetchTeammates]);

  return { teammates, isLoading, error, refreshTeammates: () => fetchTeammates(true) };
}
