import { SandboxNotFoundError as E2BSandboxNotFoundError } from 'e2b';
import { supabase } from '../lib/supabase';
import { projectCache } from './project-cache';
import { getSandboxProvider, SandboxNotFoundError } from './sandbox';

export class ArchiverService {
  /**
   * Archives a running sandbox's /workspace to Supabase Storage,
   * updates the database project status, and destroys the sandbox.
   */
  static async backupAndKillContainer(projectId: string, sandboxId?: string): Promise<void> {
    try {
      const provider = getSandboxProvider();

      let targetSandboxId = sandboxId;
      if (!targetSandboxId) {
        const cached = projectCache.get(projectId);
        targetSandboxId = cached?.sandboxId ?? undefined;
      }
      if (!targetSandboxId) {
        const { data } = await supabase
          .from('projects')
          .select('sandbox_id')
          .eq('id', projectId)
          .maybeSingle();
        targetSandboxId = data?.sandbox_id ?? undefined;
      }

      if (!targetSandboxId) {
        await ArchiverService.markProjectSleeping(projectId);
        return;
      }

      console.log(`[Archiver] Starting backup for sandbox ${targetSandboxId} (project: ${projectId})`);
      const sandbox = await provider.connectSandbox(targetSandboxId, projectId);

      // Step 1: Create tar archive inside the sandbox
      console.log(`[Archiver] Creating tar archive...`);
      const result = await sandbox.exec('tar -cf /tmp/backup.tar -C / workspace');
      if (result.exitCode !== 0 || result.error) {
        throw new Error(`Tar creation failed: ${result.error || result.stderr}`);
      }

      // Step 2: Download the tar file as bytes
      console.log(`[Archiver] Downloading tar archive...`);
      const tarBytes = await sandbox.readFileBytes('/tmp/backup.tar');

      // Step 3: Upload to Supabase
      console.log(`[Archiver] Uploading to Supabase...`);
      const filePath = `${projectId}/backup.tar`;

      const { data, error } = await supabase.storage
        .from('workspaces')
        .upload(filePath, Buffer.from(tarBytes), {
          contentType: 'application/x-tar',
          upsert: true,
        });

      if (error) {
        throw new Error(`Supabase Storage upload failed: ${error.message}`);
      }
      console.log(`[Archiver] Upload successful: ${data?.path}`);

      // Step 4: Destroy sandbox
      console.log(`[Archiver] Killing sandbox ${targetSandboxId}...`);
      await provider.destroySandbox(projectId, targetSandboxId);

      // Step 5: Update DB
      await ArchiverService.markProjectSleeping(projectId);

      console.log(`[Archiver] Successfully archived and killed ${projectId}`);
    } catch (err: any) {
      if (err instanceof SandboxNotFoundError || err instanceof E2BSandboxNotFoundError) {
        console.log(`[Archiver] Sandbox already gone for ${projectId}; marking sleeping.`);
        await ArchiverService.markProjectSleeping(projectId);
        return;
      }
      console.error(`[Archiver] Failed to archive sandbox for ${projectId}:`, err);
    }
  }

  private static async markProjectSleeping(projectId: string): Promise<void> {
    const cached = projectCache.get(projectId);
    if (cached) {
      projectCache.set(projectId, {
        ...cached,
        status: 'sleeping',
        sandboxId: null,
      });
    }

    const { error: dbError } = await supabase
      .from('projects')
      .update({
        status: 'sleeping',
        sandbox_id: null,
      })
      .eq('id', projectId);

    if (dbError) {
      console.warn(`[Archiver] Failed to update project status in DB: ${dbError.message}`);
    }
  }
}
