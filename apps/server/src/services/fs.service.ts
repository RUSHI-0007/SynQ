import { FileNode } from '@hackathon/shared-types';
import { ActivityTracker } from './activity.tracker';
import { getSandboxProvider, SandboxFileEntry } from './sandbox';

type RawTreeNode = {
  isDir: boolean;
  children: Record<string, RawTreeNode>;
};

/**
 * Builds a nested, sorted FileNode tree from flat `{ path, isDir }[]` entries.
 * Directories appear before files and entries are sorted alphabetically.
 */
export function buildFileTreeFromEntries(entries: SandboxFileEntry[]): FileNode[] {
  const root: Record<string, RawTreeNode> = {};

  for (const entry of entries) {
    const parts = entry.path.split('/').filter(Boolean);
    if (parts.length === 0) continue;

    let cursor = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      const isLast = i === parts.length - 1;

      if (!cursor[part]) {
        cursor[part] = {
          isDir: isLast ? entry.isDir : true,
          children: {},
        };
      } else if (!isLast || entry.isDir) {
        cursor[part].isDir = true;
      }

      cursor = cursor[part].children;
    }
  }

  function toNodes(map: Record<string, RawTreeNode>, parentPath: string): FileNode[] {
    return Object.entries(map)
      .sort(([aKey, aVal], [bKey, bVal]) => {
        if (aVal.isDir && !bVal.isDir) return -1;
        if (!aVal.isDir && bVal.isDir) return 1;
        return aKey.localeCompare(bKey);
      })
      .map(([name, node]) => {
        const nodePath = parentPath ? `${parentPath}/${name}` : name;
        if (!node.isDir) {
          return { name, path: nodePath, type: 'file' as const };
        }
        return {
          name,
          path: nodePath,
          type: 'directory' as const,
          children: toNodes(node.children, nodePath),
        };
      });
  }

  return toNodes(root, '');
}

// ─── Public Service ────────────────────────────────────────────────────────
export class FsService {
  /**
   * Returns a nested FileNode tree of the /workspace directory inside the sandbox.
   * Excludes node_modules, .git, .next, __pycache__, .venv, and dist.
   */
  static async getTree(projectId: string): Promise<FileNode[]> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    const entries = await sandbox.listFiles();
    return buildFileTreeFromEntries(entries);
  }

  /**
   * Reads a file from /workspace inside the sandbox and returns it as a string.
   * Rejects absolute paths and path traversal attempts.
   */
  static async readFile(projectId: string, filePath: string): Promise<string> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    ActivityTracker.markActive(projectId);
    return sandbox.readFile(filePath);
  }

  /**
   * Returns a flat sorted array of relative file paths inside /workspace.
   */
  static async getFlatPaths(projectId: string): Promise<string[]> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    const entries = await sandbox.listFiles();

    return entries
      .filter((entry) => !entry.isDir)
      .map((entry) => entry.path)
      .filter((relPath) => !relPath.split('/').some((seg) => seg.startsWith('.')))
      .sort((a, b) => a.localeCompare(b));
  }

  /**
   * Creates a new empty file at the given relative path inside /workspace.
   */
  static async createFile(projectId: string, filePath: string): Promise<void> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    await sandbox.createFile(filePath);
    ActivityTracker.markActive(projectId);
  }

  /**
   * Writes content to a file inside the sandbox.
   */
  static async writeFile(projectId: string, filePath: string, content: string): Promise<void> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    await sandbox.writeFile(filePath, content);
    ActivityTracker.markActive(projectId);
  }

  /**
   * Deletes a file or directory inside /workspace.
   */
  static async deleteFile(projectId: string, filePath: string): Promise<void> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    await sandbox.deleteFile(filePath);
    ActivityTracker.markActive(projectId);
  }

  /**
   * Renames a file or directory inside /workspace.
   */
  static async renameFile(projectId: string, oldPath: string, newPath: string): Promise<void> {
    const sandbox = await getSandboxProvider().getSandbox(projectId);
    await sandbox.renameFile(oldPath, newPath);
    ActivityTracker.markActive(projectId);
  }
}
