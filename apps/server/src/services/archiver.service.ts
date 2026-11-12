import { Sandbox } from 'e2b';
import { supabase } from '../lib/supabase';

export class ArchiverService {
  /**
   * Archives a running E2B sandbox's /workspace to Supabase Storage,
   * updates the database project status, and then kills the sandbox.
   */
  static async backupAndKillContainer(projectId: string, sandboxId: string): Promise<void> {
    try {
      console.log(`[Archiver] Starting backup for sandbox ${sandboxId} (project: ${projectId})`);
      const sandbox = await Sandbox.connect(sandboxId);

      // Step 1: Create tar archive inside the sandbox
      console.log(`[Archiver] Creating tar archive...`);
      const result = await sandbox.commands.run('tar -cf /tmp/backup.tar -C / workspace');
      if (result.error) {
        throw new Error(`Tar creation failed: ${String(result.error)}`);
      }

      // Step 2: Download the tar file as bytes
      console.log(`[Archiver] Downloading tar archive...`);
      const tarBuffer = await sandbox.files.read('/tmp/backup.tar', { format: 'bytes' });

      // Step 3: Upload to Supabase
      console.log(`[Archiver] Uploading to Supabase...`);
      const filePath = `${projectId}/backup.tar`;
      
      const { data, error } = await supabase.storage
        .from('workspaces')
        .upload(filePath, tarBuffer, {
          contentType: 'application/x-tar',
          upsert: true,
        });

      if (error) {
        throw new Error(`Supabase Storage upload failed: ${error.message}`);
      }
      console.log(`[Archiver] Upload successful: ${data?.path}`);

      // Step 4: Cleanup
      console.log(`[Archiver] Killing sandbox ${sandboxId}...`);
      await sandbox.kill();

      // Step 5: Update DB
      const { error: dbError } = await supabase
        .from('projects')
        .update({ 
          status: 'sleeping', 
          updated_at: new Date().toISOString()
        })
        .eq('id', projectId);

      if (dbError) {
        console.warn(`[Archiver] Failed to update project status in DB: ${dbError.message}`);
      }

      console.log(`[Archiver] Successfully archived and killed ${projectId}`);
    } catch (err) {
      console.error(`[Archiver] Failed to archive sandbox ${sandboxId}:`, err);
    }
  }
}
