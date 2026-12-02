import path from 'path';
import { InvalidWorkspacePathError, WORKSPACE_ROOT } from './types';

export interface ResolvedWorkspacePath {
  relativePath: string;
  absolutePath: string;
}

/**
 * Validates and resolves a relative workspace path under `/workspace`.
 * Rejects absolute paths, null bytes, backslashes, and `..` traversal.
 */
export function resolveWorkspacePath(
  inputPath: string,
  options: { allowRoot?: boolean } = {}
): ResolvedWorkspacePath {
  const { allowRoot = false } = options;

  if (typeof inputPath !== 'string') {
    throw new InvalidWorkspacePathError('Path must be a string.');
  }

  if (inputPath.includes('\0')) {
    throw new InvalidWorkspacePathError('Null bytes are not allowed in paths.');
  }

  if (inputPath.includes('\\')) {
    throw new InvalidWorkspacePathError('Backslashes are not allowed in workspace paths.');
  }

  if (inputPath === '' || inputPath === '.') {
    if (allowRoot) {
      return { relativePath: '', absolutePath: WORKSPACE_ROOT };
    }
    throw new InvalidWorkspacePathError('Path cannot be empty.');
  }

  if (inputPath.startsWith('/') || path.posix.isAbsolute(inputPath)) {
    throw new InvalidWorkspacePathError(
      'Absolute paths are not allowed; provide a path relative to the workspace root.'
    );
  }

  const segments = inputPath.split('/');
  if (segments.some((seg) => seg === '..')) {
    throw new InvalidWorkspacePathError('Path traversal ("..") is not allowed.');
  }

  const resolved = path.posix.resolve(WORKSPACE_ROOT, inputPath);

  if (resolved === WORKSPACE_ROOT) {
    if (!allowRoot) {
      throw new InvalidWorkspacePathError('Path cannot point to the workspace root.');
    }
    return { relativePath: '', absolutePath: WORKSPACE_ROOT };
  }

  if (!resolved.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw new InvalidWorkspacePathError('Resolved path escapes the workspace root.');
  }

  return {
    relativePath: resolved.slice(WORKSPACE_ROOT.length + 1),
    absolutePath: resolved,
  };
}
