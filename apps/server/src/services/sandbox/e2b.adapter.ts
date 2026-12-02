import path from 'path';
import {
  CommandExitError,
  FileNotFoundError,
  FileType,
  Sandbox,
  SandboxNotFoundError as E2BSandboxNotFoundError,
  TimeoutError as E2BTimeoutError,
} from 'e2b';
import { env } from '../../config/env';
import { supabase } from '../../lib/supabase';
import { projectCache } from '../project-cache';
import { resolveWorkspacePath } from './path';
import {
  CreateSandboxOptions,
  EXCLUDED_WORKSPACE_DIRS,
  SANDBOX_EXTEND_THROTTLE_MS,
  SANDBOX_TIMEOUT_MS,
  SandboxExecResult,
  SandboxFileEntry,
  SandboxInstance,
  SandboxNotFoundError,
  SandboxProvider,
  SandboxPtyCreateOptions,
  SandboxPtyHandle,
  SandboxReconnectingError,
  SandboxRecoveryHandler,
  WORKSPACE_ROOT,
} from './types';

const HEALTH_CHECK_INTERVAL_MS = 30_000;
const LIST_CONCURRENCY = 8;

async function isSandboxGoneError(err: unknown, sandbox: Sandbox): Promise<boolean> {
  if (err instanceof E2BSandboxNotFoundError) {
    return true;
  }
  if (err instanceof E2BTimeoutError) {
    const running = await sandbox.isRunning().catch(() => false);
    return !running;
  }
  return false;
}

class E2BSandboxInstance implements SandboxInstance {
  readonly sandboxId: string;
  readonly projectId: string;

  constructor(
    private readonly sandbox: Sandbox,
    projectId: string,
    private readonly onExpired: (projectId: string) => SandboxReconnectingError
  ) {
    this.sandboxId = sandbox.sandboxId;
    this.projectId = projectId;
  }

  private async runGuarded<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (err) {
      if (await isSandboxGoneError(err, this.sandbox)) {
        throw this.onExpired(this.projectId);
      }
      throw err;
    }
  }

  async exec(
    command: string,
    opts?: { cwd?: string; timeoutMs?: number }
  ): Promise<SandboxExecResult> {
    return this.runGuarded(async () => {
      try {
        const res = await this.sandbox.commands.run(command, {
          cwd: opts?.cwd ?? WORKSPACE_ROOT,
          ...(opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
        });
        return {
          stdout: res.stdout,
          stderr: res.stderr,
          exitCode: res.exitCode,
          ...(res.error !== undefined ? { error: res.error } : {}),
        };
      } catch (err) {
        if (err instanceof CommandExitError) {
          return {
            stdout: err.stdout,
            stderr: err.stderr,
            exitCode: err.exitCode,
            error: err.error ?? err.message,
          };
        }
        throw err;
      }
    });
  }

  async listFiles(rootDir = ''): Promise<SandboxFileEntry[]> {
    const { absolutePath: startAbs } = resolveWorkspacePath(rootDir, { allowRoot: true });

    return this.runGuarded(async () => {
      const results: SandboxFileEntry[] = [];
      const seenPaths = new Set<string>();
      const visitedDirs = new Set<string>([startAbs]);
      const queue: string[] = [startAbs];

      while (queue.length > 0) {
        const batch = queue.splice(0, LIST_CONCURRENCY);
        const batchEntries = await Promise.all(
          batch.map(async (dirPath) => {
            try {
              return await this.sandbox.files.list(dirPath, { depth: 1 });
            } catch (err) {
              if (err instanceof FileNotFoundError && dirPath === WORKSPACE_ROOT) {
                return [];
              }
              throw err;
            }
          })
        );

        for (const entries of batchEntries) {
          for (const entry of entries) {
            if (EXCLUDED_WORKSPACE_DIRS.has(entry.name)) {
              continue;
            }

            const entryPath = entry.path;
            if (!entryPath.startsWith(`${WORKSPACE_ROOT}/`) || seenPaths.has(entryPath)) {
              continue;
            }

            const relPath = entryPath.slice(WORKSPACE_ROOT.length + 1);
            if (!relPath) continue;

            seenPaths.add(entryPath);
            const isDir = entry.type === FileType.DIR;
            results.push({ path: relPath, isDir });

            if (isDir && !visitedDirs.has(entryPath)) {
              visitedDirs.add(entryPath);
              queue.push(entryPath);
            }
          }
        }
      }

      results.sort((a, b) => a.path.localeCompare(b.path));
      return results;
    });
  }

  async readFile(relativePath: string): Promise<string> {
    const { absolutePath } = resolveWorkspacePath(relativePath);
    return this.runGuarded(async () => {
      try {
        return await this.sandbox.files.read(absolutePath);
      } catch (err) {
        if (err instanceof FileNotFoundError) {
          throw new Error(`Failed to read file "${relativePath}": File not found`);
        }
        throw err;
      }
    });
  }

  async readFileBytes(sandboxPath: string): Promise<Uint8Array> {
    return this.runGuarded(() => this.sandbox.files.read(sandboxPath, { format: 'bytes' }));
  }

  async writeFile(relativePath: string, content: string): Promise<void> {
    const { absolutePath } = resolveWorkspacePath(relativePath);
    await this.runGuarded(() => this.sandbox.files.write(absolutePath, content));
  }

  async writeRawFile(
    sandboxPath: string,
    data: string | ArrayBuffer | Uint8Array
  ): Promise<void> {
    const payload: string | ArrayBuffer =
      data instanceof Uint8Array
        ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
        : data;
    await this.runGuarded(() => this.sandbox.files.write(sandboxPath, payload));
  }

  async createFile(relativePath: string): Promise<void> {
    const { absolutePath } = resolveWorkspacePath(relativePath);
    await this.runGuarded(async () => {
      const exists = await this.sandbox.files.exists(absolutePath);
      if (!exists) {
        await this.sandbox.files.write(absolutePath, '');
      }
    });
  }

  async deleteFile(relativePath: string): Promise<void> {
    const { absolutePath } = resolveWorkspacePath(relativePath, { allowRoot: false });
    await this.runGuarded(() => this.sandbox.files.remove(absolutePath));
  }

  async renameFile(oldRelativePath: string, newRelativePath: string): Promise<void> {
    const { absolutePath: oldAbs } = resolveWorkspacePath(oldRelativePath, { allowRoot: false });
    const { absolutePath: newAbs } = resolveWorkspacePath(newRelativePath, { allowRoot: false });

    await this.runGuarded(async () => {
      const newParent = path.posix.dirname(newAbs);
      if (newParent && newParent !== WORKSPACE_ROOT && newParent !== '/') {
        await this.sandbox.files.makeDir(newParent);
      }
      await this.sandbox.files.rename(oldAbs, newAbs);
    });
  }

  async createPty(opts: SandboxPtyCreateOptions): Promise<SandboxPtyHandle> {
    return this.runGuarded(async () => {
      const handle = await this.sandbox.pty.create({
        cols: opts.cols,
        rows: opts.rows,
        cwd: opts.cwd ?? WORKSPACE_ROOT,
        timeoutMs: 0, // Keep PTY stream open until explicitly closed/killed
        onData: opts.onData,
      });

      let killed = false;
      const encoder = new TextEncoder();

      return {
        pid: handle.pid,
        sendInput: async (data: Uint8Array | string) => {
          const bytes = typeof data === 'string' ? encoder.encode(data) : data;
          await this.sandbox.pty.sendInput(handle.pid, bytes);
        },
        resize: async (cols: number, rows: number) => {
          await this.sandbox.pty.resize(handle.pid, { cols, rows });
        },
        kill: async () => {
          if (killed) return;
          killed = true;
          await handle.kill().catch(() => {});
          await handle.disconnect().catch(() => {});
        },
        wait: async () => {
          try {
            await handle.wait();
          } catch (err) {
            if (err instanceof CommandExitError) {
              return;
            }
            throw err;
          }
        },
      };
    });
  }

  getPreviewUrl(port: number): string {
    return `https://${this.sandbox.getHost(port)}`;
  }

  async setTimeout(timeoutMs: number): Promise<void> {
    await this.runGuarded(() => this.sandbox.setTimeout(timeoutMs));
  }

  async isRunning(): Promise<boolean> {
    return this.sandbox.isRunning().catch(() => false);
  }

  async pause(): Promise<boolean> {
    return this.sandbox.pause();
  }

  async destroy(): Promise<void> {
    await this.sandbox.kill();
  }
}

export class E2BSandboxProvider implements SandboxProvider {
  readonly name = 'e2b' as const;

  private readonly instances = new Map<string, E2BSandboxInstance>();
  private readonly lastHealthCheckAt = new Map<string, number>();
  private readonly lastExtendedAt = new Map<string, number>();
  private readonly sandboxIdFallback = new Map<string, string>();
  private readonly inFlightConnect = new Map<string, Promise<E2BSandboxInstance>>();
  private readonly inFlightProvision = new Map<string, Promise<void>>();
  private recoveryHandler: SandboxRecoveryHandler | null = null;
  private warnedMissingColumn = false;

  registerRecoveryHandler(handler: SandboxRecoveryHandler): void {
    this.recoveryHandler = handler;
  }

  markProvisioning(projectId: string, promise: Promise<void>): void {
    this.inFlightProvision.set(projectId, promise);
    promise.finally(() => {
      if (this.inFlightProvision.get(projectId) === promise) {
        this.inFlightProvision.delete(projectId);
      }
    });
  }

  async waitForProvisioning(projectId: string): Promise<boolean> {
    const pending = this.inFlightProvision.get(projectId);
    if (!pending) return false;
    await pending.catch(() => {});
    return true;
  }

  isReconnecting(projectId: string): boolean {
    return this.inFlightProvision.has(projectId);
  }

  private getApiKeyOpts(): { apiKey?: string } {
    return env.E2B_API_KEY ? { apiKey: env.E2B_API_KEY } : {};
  }

  async createSandbox(opts: CreateSandboxOptions): Promise<SandboxInstance> {
    const template = opts.template || env.E2B_TEMPLATE_ID;
    const timeoutMs = opts.timeoutMs ?? SANDBOX_TIMEOUT_MS;
    const createOpts = {
      ...this.getApiKeyOpts(),
      timeoutMs,
      network: {
        allowPublicTraffic: true,
      },
      metadata: {
        projectId: opts.projectId,
        ...(opts.metadata ?? {}),
      },
    };

    const sandbox = template
      ? await Sandbox.create(template, createOpts)
      : await Sandbox.create(createOpts);

    await sandbox.files.makeDir(WORKSPACE_ROOT).catch(() => {});

    const instance = this.wrapAndCache(sandbox, opts.projectId);
    await this.persistSandboxMapping(opts.projectId, sandbox.sandboxId);

    return instance;
  }

  async connectSandbox(sandboxId: string, projectId?: string): Promise<SandboxInstance> {
    const sandbox = await Sandbox.connect(sandboxId, {
      ...this.getApiKeyOpts(),
      timeoutMs: SANDBOX_TIMEOUT_MS,
    });
    const resolvedProjectId = projectId || sandboxId;
    if (projectId) {
      return this.wrapAndCache(sandbox, resolvedProjectId);
    }
    return new E2BSandboxInstance(sandbox, resolvedProjectId, (pid) =>
      this.handleSandboxExpired(pid)
    );
  }

  async getSandbox(projectId: string): Promise<SandboxInstance> {
    if (this.inFlightProvision.has(projectId)) {
      throw new SandboxReconnectingError(projectId);
    }

    const cached = this.instances.get(projectId);
    if (cached) {
      const lastCheck = this.lastHealthCheckAt.get(projectId) ?? 0;
      if (Date.now() - lastCheck < HEALTH_CHECK_INTERVAL_MS) {
        return cached;
      }

      const alive = await cached.isRunning();
      if (alive) {
        this.lastHealthCheckAt.set(projectId, Date.now());
        return cached;
      }

      this.evictProjectCache(projectId);
    }

    const existingConnect = this.inFlightConnect.get(projectId);
    if (existingConnect) {
      return existingConnect;
    }

    const connectPromise = this.reconnectOrRecover(projectId).finally(() => {
      if (this.inFlightConnect.get(projectId) === connectPromise) {
        this.inFlightConnect.delete(projectId);
      }
    });
    this.inFlightConnect.set(projectId, connectPromise);

    return connectPromise;
  }

  async extendTimeout(projectId: string): Promise<void> {
    const cached = this.instances.get(projectId);
    if (!cached) return;

    const now = Date.now();
    const lastExtend = this.lastExtendedAt.get(projectId) ?? 0;
    if (now - lastExtend < SANDBOX_EXTEND_THROTTLE_MS) {
      return;
    }

    this.lastExtendedAt.set(projectId, now);
    try {
      await cached.setTimeout(SANDBOX_TIMEOUT_MS);
    } catch (err) {
      if (err instanceof SandboxReconnectingError) {
        return;
      }
      console.warn(`[E2B] Failed to extend timeout for ${projectId}:`, (err as Error).message);
    }
  }

  async destroySandbox(projectId: string, sandboxId?: string): Promise<void> {
    const cached = this.instances.get(projectId);
    const targetId =
      sandboxId ||
      cached?.sandboxId ||
      (await this.getStoredSandboxId(projectId)) ||
      (await this.findSandboxIdByMetadata(projectId));

    this.evictProjectCache(projectId);
    this.sandboxIdFallback.delete(projectId);

    if (targetId) {
      await Sandbox.kill(targetId, this.getApiKeyOpts()).catch((err) => {
        console.warn(`[E2B] Error killing sandbox ${targetId}:`, (err as Error).message);
      });
    }

    if (projectId) {
      await this.persistSandboxMapping(projectId, null);
    }
  }

  private wrapAndCache(sandbox: Sandbox, projectId: string): E2BSandboxInstance {
    const instance = new E2BSandboxInstance(sandbox, projectId, (pid) =>
      this.handleSandboxExpired(pid)
    );
    const now = Date.now();
    this.instances.set(projectId, instance);
    this.lastHealthCheckAt.set(projectId, now);
    this.lastExtendedAt.set(projectId, now);
    this.sandboxIdFallback.set(projectId, sandbox.sandboxId);
    return instance;
  }

  private evictProjectCache(projectId: string): void {
    this.instances.delete(projectId);
    this.lastHealthCheckAt.delete(projectId);
    this.lastExtendedAt.delete(projectId);
  }

  private handleSandboxExpired(projectId: string): SandboxReconnectingError {
    this.evictProjectCache(projectId);
    this.triggerRecovery(projectId);
    return new SandboxReconnectingError(projectId);
  }

  private triggerRecovery(projectId: string): void {
    if (this.inFlightProvision.has(projectId) || !this.recoveryHandler) {
      return;
    }

    const handler = this.recoveryHandler;
    console.warn(`[E2B] Sandbox expired for project ${projectId}. Triggering recovery...`);

    const recoveryPromise = handler(projectId).catch((err) => {
      console.error(`[E2B] Recovery failed for project ${projectId}:`, err);
    });
    this.markProvisioning(projectId, recoveryPromise);
  }

  private async reconnectOrRecover(projectId: string): Promise<E2BSandboxInstance> {
    let sandboxId = await this.getStoredSandboxId(projectId);

    if (!sandboxId) {
      sandboxId = await this.findSandboxIdByMetadata(projectId);
      if (sandboxId) {
        await this.persistSandboxMapping(projectId, sandboxId);
      }
    }

    if (sandboxId) {
      try {
        // Sandbox.connect automatically resumes paused sandboxes and extends TTL
        const sandbox = await Sandbox.connect(sandboxId, {
          ...this.getApiKeyOpts(),
          timeoutMs: SANDBOX_TIMEOUT_MS,
        });
        await sandbox.files.makeDir(WORKSPACE_ROOT).catch(() => {});

        const instance = this.wrapAndCache(sandbox, projectId);
        await this.markProjectActive(projectId, sandbox.sandboxId, instance.getPreviewUrl(3000));
        return instance;
      } catch (err) {
        if (!(err instanceof E2BSandboxNotFoundError)) {
          throw err;
        }
        console.warn(`[E2B] Stored sandbox ${sandboxId} for project ${projectId} expired.`);
        await this.persistSandboxMapping(projectId, null);
      }
    }

    const exists = await this.projectExists(projectId);
    if (!exists) {
      throw new SandboxNotFoundError(`Sandbox for project ${projectId} is not running.`);
    }

    this.triggerRecovery(projectId);
    throw new SandboxReconnectingError(projectId);
  }

  private async findSandboxIdByMetadata(projectId: string): Promise<string | null> {
    try {
      const paginator = Sandbox.list({
        ...this.getApiKeyOpts(),
        query: { metadata: { projectId } },
      });
      if (!paginator.hasNext) return null;
      const items = await paginator.nextItems();
      return items[0]?.sandboxId ?? null;
    } catch (err) {
      console.warn(`[E2B] Sandbox.list fallback failed:`, (err as Error).message);
      return null;
    }
  }

  private async getStoredSandboxId(projectId: string): Promise<string | null> {
    const cachedProject = projectCache.get(projectId);
    if (cachedProject?.sandboxId) {
      return cachedProject.sandboxId;
    }

    const fallback = this.sandboxIdFallback.get(projectId);
    if (fallback) {
      return fallback;
    }

    try {
      const { data, error } = await supabase
        .from('projects')
        .select('sandbox_id')
        .eq('id', projectId)
        .maybeSingle();

      if (error) {
        if (!this.warnedMissingColumn && error.message.includes('sandbox_id')) {
          this.warnedMissingColumn = true;
          console.warn(
            '[Supabase] projects.sandbox_id column is missing. Run schema.sql migration to persist sandbox IDs across restarts.'
          );
        }
        return null;
      }

      const sandboxId = data?.sandbox_id ?? null;
      if (sandboxId) {
        this.sandboxIdFallback.set(projectId, sandboxId);
      }
      return sandboxId;
    } catch {
      return null;
    }
  }

  private async persistSandboxMapping(projectId: string, sandboxId: string | null): Promise<void> {
    if (sandboxId) {
      this.sandboxIdFallback.set(projectId, sandboxId);
    } else {
      this.sandboxIdFallback.delete(projectId);
    }

    const cached = projectCache.get(projectId);
    if (cached) {
      projectCache.set(projectId, { ...cached, sandboxId });
    }

    try {
      const { error } = await supabase
        .from('projects')
        .update({ sandbox_id: sandboxId })
        .eq('id', projectId);

      if (error && !this.warnedMissingColumn && error.message.includes('sandbox_id')) {
        this.warnedMissingColumn = true;
        console.warn(
          '[Supabase] projects.sandbox_id column is missing. Run schema.sql migration to persist sandbox IDs across restarts.'
        );
      }
    } catch {
      // Non-fatal fallback
    }
  }

  private async markProjectActive(
    projectId: string,
    sandboxId: string,
    previewUrl: string
  ): Promise<void> {
    const cached = projectCache.get(projectId);
    if (cached) {
      projectCache.set(projectId, {
        ...cached,
        status: 'active',
        sandboxId,
        previewUrl: cached.previewUrl || previewUrl,
      });
    }

    try {
      await supabase
        .from('projects')
        .update({ status: 'active', sandbox_id: sandboxId })
        .eq('id', projectId);
    } catch {
      // Non-fatal
    }
  }

  private async projectExists(projectId: string): Promise<boolean> {
    if (projectCache.has(projectId)) return true;
    try {
      const { data, error } = await supabase
        .from('projects')
        .select('id')
        .eq('id', projectId)
        .maybeSingle();
      return !error && Boolean(data?.id);
    } catch {
      return false;
    }
  }
}
