import { Router, Request, Response, NextFunction } from 'express';
import { MergeService } from '../services/merge.service';
import { FsService } from '../services/fs.service';
import { projectCache } from '../services/project-cache';
import { supabase } from '../lib/supabase';

const router = Router();

// ─────────────────────────────────────────────────────────────
// POST /api/merge/propose
// Creates a new merge request for a project (sandbox owner only)
// ─────────────────────────────────────────────────────────────
router.post('/propose', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId, authorId, commitMessage, githubOwner, githubRepo } = req.body;

    if (!projectId || !authorId || !githubOwner || !githubRepo) {
      res.status(400).json({
        error: 'projectId, authorId, githubOwner, githubRepo are required',
      });
      return;
    }

    // Verify sandbox ownership
    let ownerId = projectCache.get(projectId)?.ownerId;
    if (!ownerId) {
      const { data: project } = await supabase
        .from('projects')
        .select('ownerid')
        .eq('id', projectId)
        .single();
      ownerId = project?.ownerid;
    }

    if (ownerId && ownerId !== authorId) {
      res.status(403).json({
        error: 'Only the sandbox owner can propose a merge.',
      });
      return;
    }

    // Return any already-pending request instead of creating duplicates
    const { data: existingPending } = await supabase
      .from('merge_requests')
      .select(`*, merge_votes(*)`)
      .eq('project_id', projectId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingPending) {
      res.status(200).json(existingPending);
      return;
    }

    const filesChanged = await FsService.getFlatPaths(projectId);
    const diffPayload = "Bulk sync from SYNQ IDE workspace";

    const request = await MergeService.createMergeRequest({
      projectId,
      authorId,
      commitMessage: commitMessage ?? 'Consensus merge 🚀',
      diffPayload,
      filesChanged,
      githubOwner,
      githubRepo,
    });

    res.status(201).json(request);
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────────────────────
// POST /api/projects/:id/merge/vote
// Casts (or changes) a user's vote on a merge request.
// Automatically triggers the GitHub push when consensus is reached.
// ─────────────────────────────────────────────────────────────
router.post('/vote', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { requestId, userId, decision } = req.body;

    if (!requestId || !userId || !['approve', 'reject'].includes(decision)) {
      res.status(400).json({
        error: 'requestId, userId, and decision (approve | reject) are required',
      });
      return;
    }

    const result = await MergeService.castVote(requestId, userId, decision as 'approve' | 'reject');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────────────────────
// GET /api/merge/requests/:projectId
// Lists all merge requests for a project
// ─────────────────────────────────────────────────────────────
router.get('/requests/:projectId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { projectId } = req.params;
    const { data, error } = await supabase
      .from('merge_requests')
      .select(`*, merge_votes(*)`)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
