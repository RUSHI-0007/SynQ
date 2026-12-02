import { supabase } from '../lib/supabase';
import { ArchiverService } from './archiver.service';
import { projectCache } from './project-cache';
import { getSandboxProvider } from './sandbox';

export class ActivityTracker {
  // Map of projectId -> last active timestamp (ms)
  static lastActivity = new Map<string, number>();

  /**
   * Call this every time a user types in Monaco (Yjs), hits a terminal key,
   * or mutates workspace files. Extends the sandbox timeout (throttled).
   */
  static markActive(projectId: string): void {
    this.lastActivity.set(projectId, Date.now());
    try {
      void getSandboxProvider().extendTimeout(projectId);
    } catch {
      // Non-fatal if provider is uninitialized
    }
  }

  /**
   * Runs every 10 minutes to sweep for stale containers
   * (No activity in the last 30 minutes).
   */
  static startIdleCronJob(): void {
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
    const CRON_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

    console.log(`[Archiver] Started global Idle Cron Job. Sweeping every 10m.`);

    setInterval(async () => {
      console.log(`[Archiver] Running idle sandbox sweep...`);
      const now = Date.now();

      try {
        const { data: activeProjects } = await supabase
          .from('projects')
          .select('id, sandbox_id')
          .eq('status', 'active');

        const activeMap = new Map<string, string | undefined>();
        if (activeProjects) {
          for (const proj of activeProjects) {
            activeMap.set(proj.id, proj.sandbox_id ?? undefined);
            if (!this.lastActivity.has(proj.id)) {
              this.lastActivity.set(proj.id, now);
            }
          }
        }

        for (const [id, proj] of projectCache.entries()) {
          if (proj.status === 'active' && !activeMap.has(id)) {
            activeMap.set(id, proj.sandboxId ?? undefined);
            if (!this.lastActivity.has(id)) {
              this.lastActivity.set(id, now);
            }
          }
        }

        if (activeMap.size === 0) return;

        for (const [projectId, lastActiveTime] of this.lastActivity.entries()) {
          if (now - lastActiveTime > IDLE_TIMEOUT_MS) {
            if (activeMap.has(projectId)) {
              console.log(`[Archiver] Project ${projectId} has been idle for 30m. Archiving...`);
              await ArchiverService.backupAndKillContainer(projectId, activeMap.get(projectId));
            }
            this.lastActivity.delete(projectId);
          }
        }
      } catch (err) {
        console.error(`[Archiver] Sweep error:`, err);
      }
    }, CRON_INTERVAL_MS);
  }
}
