import { Router } from 'express';
import { FsService } from '../services/fs.service';

const router = Router();

/**
 * GET /api/workspace/:projectId/files
 * Returns a flat array of all file paths in the sandbox's /workspace.
 * Response: { paths: string[] }
 */
router.get('/:projectId/files', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }
    const paths = await FsService.getFlatPaths(projectId);
    res.json({ paths });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/workspace/:projectId/files
 * Creates a new empty file at the given path inside /workspace.
 * Body: { path: string }
 */
router.post('/:projectId/files', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { path: filePath } = req.body as { path?: string };
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }
    if (!filePath || typeof filePath !== 'string') {
      res.status(400).json({ error: 'path is required in request body' });
      return;
    }
    await FsService.createFile(projectId, filePath);
    res.status(201).json({ success: true, path: filePath });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/workspace/:projectId/file?filePath=src/App.tsx
 * Returns the content of a file inside the sandbox.
 * Response: { content: string }
 */
router.get('/:projectId/file', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const filePath = (req.query['filePath'] ?? req.query['path']) as string | undefined;
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }
    if (!filePath) {
      res.status(400).json({ error: 'filePath query parameter is required' });
      return;
    }

    const content = await FsService.readFile(projectId, filePath);
    res.json({ content });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Failed to read file')) {
      res.status(422).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * PUT /api/workspace/:projectId/file?filePath=src/App.tsx
 * Writes content to a file inside the sandbox.
 * Body: { content: string }
 * Response: { success: true }
 */
router.put('/:projectId/file', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const filePath = (req.query['filePath'] ?? req.query['path']) as string | undefined;
    const { content } = req.body as { content?: string };

    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }
    if (!filePath) {
      res.status(400).json({ error: 'path query parameter is required' });
      return;
    }
    if (typeof content !== 'string') {
      res.status(400).json({ error: 'content must be a string' });
      return;
    }

    await FsService.writeFile(projectId, filePath, content);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/workspace/:projectId/files?filePath=src/App.tsx
 * Deletes a file or directory.
 * Response: { success: true }
 */
router.delete('/:projectId/files', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const filePath = (req.query['filePath'] ?? req.query['path']) as string | undefined;

    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }
    if (!filePath) {
      res.status(400).json({ error: 'filePath query parameter is required' });
      return;
    }

    await FsService.deleteFile(projectId, filePath);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/workspace/:projectId/files
 * Renames a file or directory.
 * Body: { oldPath: string, newPath: string }
 * Response: { success: true }
 */
router.patch('/:projectId/files', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { oldPath, newPath } = req.body as { oldPath?: string; newPath?: string };

    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }
    if (!oldPath || !newPath) {
      res.status(400).json({ error: 'oldPath and newPath are required in request body' });
      return;
    }

    await FsService.renameFile(projectId, oldPath, newPath);
    res.json({ success: true, oldPath, newPath });
  } catch (err) {
    next(err);
  }
});

export default router;
