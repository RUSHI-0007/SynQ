import { FileNode } from '@hackathon/shared-types';
import { Sandbox } from 'e2b';

// ─── Internal Helper: parse flat `find` output into nested FileNode tree ───
function parseFindOutput(raw: string): FileNode[] {
  // Build a path → children map
  const lines = raw
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && l !== '/workspace' && l !== '.')
    // Normalise: strip leading /workspace/ or ./
    .map(l => l.replace(/^\/workspace\/?/, '').replace(/^\.\//, ''))
    .filter(Boolean);

  // Build an intermediary tree of { [name]: childrenMap | null }
  type RawTree = { [key: string]: RawTree | null };
  const root: RawTree = {};

  for (const line of lines) {
    const parts = line.split('/');
    let cursor: RawTree = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (i === parts.length - 1) {
        // Leaf = file (only set if not already a dir map)
        if (!(part in cursor)) cursor[part] = null;
      } else {
        // Intermediate = directory
        if (cursor[part] === null || !(part in cursor)) {
          cursor[part] = {};
        }
        cursor = cursor[part] as RawTree;
      }
    }
  }

  function toNodes(tree: RawTree, parentPath: string): FileNode[] {
    return Object.entries(tree)
      .sort(([aKey, aVal], [bKey, bVal]) => {
        const aIsDir = aVal !== null && typeof aVal === 'object';
        const bIsDir = bVal !== null && typeof bVal === 'object';
        if (aIsDir && !bIsDir) return -1;
        if (!aIsDir && bIsDir) return 1;
        return aKey.localeCompare(bKey);
      })
      .map(([name, children]) => {
        const path = parentPath ? `${parentPath}/${name}` : name;
        if (children === null) {
          return { name, path, type: 'file' as const };
        }
        return {
          name,
          path,
          type: 'directory' as const,
          children: toNodes(children as RawTree, path),
        };
      });
  }

  return toNodes(root, '');
}

// ─── Public Service ────────────────────────────────────────────────────────
export class FsService {
  private static async getSandbox(projectId: string): Promise<Sandbox> {
    const sandboxes: any = await Sandbox.list();
    const items: any[] = sandboxes.items ? sandboxes.items : sandboxes;
    const info = items.find((s: any) => s.metadata?.projectId === projectId);
    if (!info) {
      throw new Error(`Sandbox for project ${projectId} is not running.`);
    }
    return Sandbox.connect(info.sandboxId);
  }

  /**
   * Returns a nested FileNode tree of the /workspace directory inside the container.
   * Excludes node_modules, .git, .next, __pycache__, and .venv.
   */
  static async getTree(projectId: string): Promise<FileNode[]> {
    const excludes = [
      '*/node_modules/*',
      '*/.git/*',
      '*/.next/*',
      '*/__pycache__/*',
      '*/.venv/*',
      '*/dist/*',
    ];

    const pruneArgs = excludes.flatMap(p => ['-not', '-path', p]).join(' ');
    const cmd = `find /workspace ${pruneArgs} -print`;

    const sandbox = await this.getSandbox(projectId);
    const { stdout, stderr } = await sandbox.commands.run(cmd);

    if (stderr && !stderr.includes('Permission denied')) {
      console.warn('[FsService] find stderr:', stderr);
    }

    return parseFindOutput(stdout);
  }

  /**
   * Reads a file from /workspace inside the container and returns it as a string.
   * The filePath should be relative to /workspace (e.g., "src/app/page.tsx").
   */
  static async readFile(projectId: string, filePath: string): Promise<string> {
    // Prevent path traversal
    const safePath = filePath.replace(/\.\.\//g, '').replace(/^\/+/, '');
    const absolutePath = `/workspace/${safePath}`;
    
    const sandbox = await this.getSandbox(projectId);
    return await sandbox.files.read(absolutePath);
  }

  /**
   * Returns a flat sorted array of relative file paths inside /workspace.
   */
  static async getFlatPaths(projectId: string): Promise<string[]> {
    const sandbox = await this.getSandbox(projectId);
    const { stdout } = await sandbox.commands.run(
      'find . -type f ' +
      '-not -path "*/node_modules/*" ' +
      '-not -path "*/.git/*" ' +
      '-not -path "*/.next/*" ' +
      '-not -path "*/dist/*" ' +
      '-not -path "*/__pycache__/*" ' +
      '-not -path "*/.venv/*" ' +
      '-not -path "*/\\.*" ' +
      '| sed "s|^./||" | sort',
      { cwd: '/workspace' }
    );

    return stdout
      .split('\n')
      .map((l: string) => l.trim())
      .filter(Boolean);
  }

  /**
   * Creates a new empty file at the given relative path inside /workspace.
   */
  static async createFile(projectId: string, filePath: string): Promise<void> {
    const safePath = filePath.replace(/\.\.\//g, '').replace(/^\/+/, '');
    const absolutePath = `/workspace/${safePath}`;
    const sandbox = await this.getSandbox(projectId);
    const { stderr, error } = await sandbox.commands.run(`mkdir -p "$(dirname "${absolutePath}")" && touch "${absolutePath}"`);
    if (error || stderr?.trim()) {
      throw new Error(`Failed to create file: ${error ? String(error) : stderr?.trim()}`);
    }
  }

  /**
   * Writes content to a file inside the container.
   */
  static async writeFile(projectId: string, filePath: string, content: string): Promise<void> {
    const safePath = filePath.replace(/\.\.\//g, '').replace(/^\/+/, '');
    const absolutePath = `/workspace/${safePath}`;
    const sandbox = await this.getSandbox(projectId);

    // Ensure parent directories exist first
    await sandbox.commands.run(`mkdir -p "$(dirname "${absolutePath}")"`);

    await sandbox.files.write(absolutePath, content);
  }

  /**
   * Deletes a file or directory inside the container via `rm -rf`.
   */
  static async deleteFile(projectId: string, filePath: string): Promise<void> {
    const safePath = filePath.replace(/\.\.\//g, '').replace(/^\/+/, '');
    const absolutePath = `/workspace/${safePath}`;

    // Protect against deleting the root workspace
    if (absolutePath === '/workspace/' || absolutePath === '/workspace') {
      throw new Error('Cannot delete the root workspace folder.');
    }

    const sandbox = await this.getSandbox(projectId);
    const { stderr, error } = await sandbox.commands.run(`rm -rf "${absolutePath}"`);

    if (error || stderr?.trim()) {
      throw new Error(`Failed to delete file: ${error ? String(error) : stderr?.trim()}`);
    }
  }

  /**
   * Renames a file or directory inside the container via `mv`.
   */
  static async renameFile(projectId: string, oldPath: string, newPath: string): Promise<void> {
    const safeOldPath = oldPath.replace(/\.\.\//g, '').replace(/^\/+/, '');
    const absoluteOldPath = `/workspace/${safeOldPath}`;
    
    const safeNewPath = newPath.replace(/\.\.\//g, '').replace(/^\/+/, '');
    const absoluteNewPath = `/workspace/${safeNewPath}`;

    if (absoluteOldPath === '/workspace/' || absoluteOldPath === '/workspace') {
      throw new Error('Cannot rename the root workspace folder.');
    }

    const sandbox = await this.getSandbox(projectId);
    
    // Ensure the parent directory of the new path exists
    await sandbox.commands.run(`mkdir -p "$(dirname "${absoluteNewPath}")"`);

    const { stderr, error } = await sandbox.commands.run(`mv "${absoluteOldPath}" "${absoluteNewPath}"`);

    if (error || stderr?.trim()) {
      throw new Error(`Failed to rename file: ${error ? String(error) : stderr?.trim()}`);
    }
  }
}
