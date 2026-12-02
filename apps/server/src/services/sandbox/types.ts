export const WORKSPACE_ROOT = '/workspace';

/** Maximum lifetime per TTL window on E2B Hobby/free tier (1 hour). */
export const SANDBOX_TIMEOUT_MS = 60 * 60 * 1000;

/** Minimum interval between E2B timeout extension calls per project. */
export const SANDBOX_EXTEND_THROTTLE_MS = 5 * 60 * 1000;

/** Directories skipped when listing workspace files. */
export const EXCLUDED_WORKSPACE_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  '__pycache__',
  '.venv',
]);

export type SandboxProviderName = 'e2b' | 'daytona' | 'freestyle';

export interface SandboxFileEntry {
  path: string;
  isDir: boolean;
}

export interface SandboxExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  error?: string;
}

export interface SandboxPtyCreateOptions {
  cols: number;
  rows: number;
  cwd?: string;
  onData: (data: Uint8Array) => void | Promise<void>;
}

export interface SandboxPtyHandle {
  readonly pid: number;
  sendInput(data: Uint8Array | string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  kill(): Promise<void>;
  wait(): Promise<void>;
}

export interface CreateSandboxOptions {
  projectId: string;
  template?: string;
  timeoutMs?: number;
  metadata?: Record<string, string>;
}

export interface SandboxInstance {
  readonly sandboxId: string;
  readonly projectId: string;

  exec(command: string, opts?: { cwd?: string; timeoutMs?: number }): Promise<SandboxExecResult>;
  listFiles(rootDir?: string): Promise<SandboxFileEntry[]>;
  readFile(relativePath: string): Promise<string>;
  readFileBytes(sandboxPath: string): Promise<Uint8Array>;
  writeFile(relativePath: string, content: string): Promise<void>;
  writeRawFile(sandboxPath: string, data: string | ArrayBuffer | Uint8Array): Promise<void>;
  createFile(relativePath: string): Promise<void>;
  deleteFile(relativePath: string): Promise<void>;
  renameFile(oldRelativePath: string, newRelativePath: string): Promise<void>;
  createPty(opts: SandboxPtyCreateOptions): Promise<SandboxPtyHandle>;
  getPreviewUrl(port: number): string;
  setTimeout(timeoutMs: number): Promise<void>;
  isRunning(): Promise<boolean>;
  pause(): Promise<boolean>;
  destroy(): Promise<void>;
}

export type SandboxRecoveryHandler = (projectId: string) => Promise<void>;

export interface SandboxProvider {
  readonly name: SandboxProviderName;

  createSandbox(opts: CreateSandboxOptions): Promise<SandboxInstance>;
  getSandbox(projectId: string): Promise<SandboxInstance>;
  connectSandbox(sandboxId: string, projectId?: string): Promise<SandboxInstance>;
  destroySandbox(projectId: string, sandboxId?: string): Promise<void>;
  extendTimeout(projectId: string): Promise<void>;
  markProvisioning(projectId: string, promise: Promise<void>): void;
  waitForProvisioning(projectId: string): Promise<boolean>;
  isReconnecting(projectId: string): boolean;
  registerRecoveryHandler(handler: SandboxRecoveryHandler): void;
}

export class InvalidWorkspacePathError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_PATH';

  constructor(message: string) {
    super(message);
    this.name = 'InvalidWorkspacePathError';
  }
}

export class SandboxNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'SANDBOX_NOT_FOUND';

  constructor(message: string) {
    super(message);
    this.name = 'SandboxNotFoundError';
  }
}

export class SandboxReconnectingError extends Error {
  readonly status = 503;
  readonly code = 'ENVIRONMENT_RECONNECTING';
  readonly projectId: string;

  constructor(projectId: string, message = 'Environment reconnecting...') {
    super(message);
    this.name = 'SandboxReconnectingError';
    this.projectId = projectId;
  }
}
