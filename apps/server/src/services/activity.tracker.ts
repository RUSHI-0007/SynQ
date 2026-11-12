import { ArchiverService } from './archiver.service';
import { supabase } from '../lib/supabase';
import { Sandbox } from 'e2b';

export class ActivityTracker {
  // Map of projectId -> last active timestamp (ms)
  static lastActivity = new Map<string, number>();

  /**
   * Call this every time a user types in Monaco (Yjs) or hits a terminal key.
   */
  static markActive(projectId: string) {
    this.lastActivity.set(projectId, Date.now());
  }

  /**
   * Runs every 10 minutes to sweep for stale containers
   * (No activity in the last 30 minutes).
   */
  static startIdleCronJob() {
    const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
    const CRON_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

    console.log(`[Archiver] Started global Idle Cron Job. Sweeping every 10m.`);

    setInterval(async () => {
      console.log(`[Archiver] Running idle sandbox sweep...`);
      const now = Date.now();

      try {
        // Query database for all active projects
        const { data: activeProjects } = await supabase
          .from('projects')
          .select('id')
          .eq('status', 'active');

        if (!activeProjects || activeProjects.length === 0) return;

        // Ensure every active DB project has a timestamp 
        for (const proj of activeProjects) {
          if (!this.lastActivity.has(proj.id)) {
             this.lastActivity.set(proj.id, now);
          }
        }

        // Fetch all running sandboxes once per sweep to avoid rate limits
        let runningSandboxes;
        try {
          runningSandboxes = await Sandbox.list();
        } catch (err) {
          console.warn(`[Archiver] Failed to list E2B sandboxes:`, err);
          return;
        }

        // Check for stale projects
        for (const [projectId, lastActiveTime] of this.lastActivity.entries()) {
          if (now - lastActiveTime > IDLE_TIMEOUT_MS) {
            
            // Find sandbox ID
            try {
              const items: any[] = (runningSandboxes as any).items ? (runningSandboxes as any).items : runningSandboxes;
              const sandboxInfo = items.find((s: any) => s.metadata?.projectId === projectId);
              
              if (sandboxInfo) {
                console.log(`[Archiver] Project ${projectId} has been idle for 30m. Archiving...`);
                // Auto-archive
                await ArchiverService.backupAndKillContainer(projectId, sandboxInfo.sandboxId);
              } else {
                // If it's active in DB but no sandbox exists, maybe it was killed externally. 
                // We should clean it up from DB too.
                await supabase.from('projects').update({ status: 'sleeping' }).eq('id', projectId);
              }
            } catch (err) {
               console.warn(`[Archiver] Error checking sandbox for ${projectId}:`, err);
            }

            // Clean up the tracker map
            this.lastActivity.delete(projectId);
          }
        }
      } catch (err) {
        console.error(`[Archiver] Sweep error:`, err);
      }
    }, CRON_INTERVAL_MS);
  }
}
