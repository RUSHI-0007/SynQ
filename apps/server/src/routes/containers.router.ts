import { Router } from 'express';
import { ContainerService } from '../services/container.service';
import { FrameworkTemplate } from '@hackathon/shared-types';

const router = Router();

router.post('/start', async (req, res, next) => {
  try {
    const { projectId, templateId } = req.body as {
      projectId: string;
      templateId: FrameworkTemplate;
    };

    if (!projectId || !templateId) {
      res.status(400).json({ error: 'projectId and templateId are required' });
      return;
    }
    const containerConfig = await ContainerService.createProjectContainer(templateId, projectId);
    res.json(containerConfig);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/containers/:projectId/preview?port=3000
 * Resolves the E2B host preview URL for the given port in the project's sandbox.
 */
router.get('/:projectId/preview', async (req, res, next) => {
  try {
    const { projectId } = req.params;
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required' });
      return;
    }

    let port: number | undefined;
    if (req.query.port !== undefined) {
      const parsed = Number(req.query.port);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
        res.status(400).json({ error: 'port must be an integer between 1 and 65535' });
        return;
      }
      port = parsed;
    }

    const preview = await ContainerService.getPreviewUrl(projectId, port);
    res.json(preview);
  } catch (error) {
    next(error);
  }
});

export default router;
