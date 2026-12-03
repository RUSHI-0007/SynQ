import { Router } from 'express';
import crypto from 'crypto';
import { FrameworkTemplate } from '@hackathon/shared-types';
import { ContainerService, getDefaultPreviewPort } from '../services/container.service';
import { projectCache, StoredProject } from '../services/project-cache';
import { getSandboxProvider, SandboxReconnectingError } from '../services/sandbox';
import { supabase } from '../lib/supabase';
import { getAppBaseUrl } from '../config/env';

const router = Router();

function formatProjectResponse(project: any, projectId: string) {
  return {
    ...project,
    ownerId: project.ownerId || project.ownerid,
    templateId: project.templateId || project.templateid,
    createdAt: project.createdAt || project.createdat,
    updatedAt: project.updatedAt || project.updatedat,
    previewUrl: project.previewUrl || project.previewurl || null,
    sandboxId: project.sandboxId || project.sandbox_id || null,
    reconnecting: getSandboxProvider().isReconnecting(projectId),
  };
}

// ─── GET /api/projects ────────────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const { scopeId } = req.query;
    if (!scopeId || typeof scopeId !== 'string') {
      res.status(400).json({ error: 'scopeId query parameter is required' });
      return;
    }

    let ownedProjects: any[] | null = null;
    let ownedError: any = null;
    try {
      const { data: owned, error: ownedErr } = await supabase
        .from('projects')
        .select('*')
        .eq('ownerid', scopeId)
        .order('createdat', { ascending: false });
      ownedProjects = owned;
      ownedError = ownedErr;
    } catch (err: any) {
      ownedError = err;
    }

    // 2. Projects the user is a TEAMMATE of (but doesn't own)
    let teammateRows: any[] | null = null;
    try {
      const { data: tRows } = await supabase
        .from('project_teammates')
        .select('project_id')
        .eq('user_id', scopeId);
      teammateRows = tRows;
    } catch (err: any) {
      console.warn('[Supabase] Failed to fetch teammates:', err.message);
    }

    let sharedDbProjects: any[] = [];
    let sharedCacheProjects: any[] = [];

    if (teammateRows && teammateRows.length > 0) {
      const sharedProjectIds = teammateRows.map((r: any) => r.project_id);

      try {
        const { data: shared } = await supabase
          .from('projects')
          .select('*')
          .in('id', sharedProjectIds);
        sharedDbProjects = shared ?? [];
      } catch (err: any) {
        console.warn('[Supabase] Failed to fetch shared projects:', err.message);
      }

      const allCached = Array.from(projectCache.values());
      sharedCacheProjects = allCached.filter((p) => sharedProjectIds.includes(p.id));
    }

    // 3. In-memory cache fallback for OWNED projects
    const cachedForScope = Array.from(projectCache.values()).filter((p) => p.ownerId === scopeId);

    if (ownedError) {
      console.warn(
        '[Supabase] Ignoring fetch error or table missing:',
        ownedError.message || ownedError
      );
      const allCached = [...cachedForScope, ...sharedCacheProjects];
      const uniqueCached = Array.from(new Map(allCached.map((p) => [p.id, p])).values());
      res.json(uniqueCached);
      return;
    }

    // 4. Merge all sources, deduplicate by id
    const allDbProjects = [...(ownedProjects ?? []), ...sharedDbProjects];
    const dbIds = new Set(allDbProjects.map((p: any) => p.id));

    const allCacheRelevant = [...cachedForScope, ...sharedCacheProjects];
    const cacheOnly = allCacheRelevant.filter((p) => !dbIds.has(p.id));

    const finalMerge = [...allDbProjects, ...cacheOnly];
    const uniqueFinal = Array.from(new Map(finalMerge.map((p) => [p.id, p])).values()).map((p) =>
      formatProjectResponse(p, p.id)
    );

    res.json(uniqueFinal);
  } catch (error) {
    next(error);
  }
});

// ─── POST /api/projects/scaffold ─────────────────────────────────────────
router.post('/scaffold', async (req, res, next) => {
  try {
    const { name, templateId, scopeId } = req.body as {
      name: string;
      templateId: FrameworkTemplate;
      scopeId: string;
    };

    if (!templateId || !scopeId) {
      res.status(400).json({ error: 'templateId and scopeId are required' });
      return;
    }

    const projectId = crypto.randomUUID();
    const projectName = name || `Project ${projectId.substring(0, 6)}`;

    const newProject: StoredProject = {
      id: projectId,
      name: projectName,
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
      ownerId: scopeId,
      templateId,
      sandboxId: null,
      previewUrl: null,
    };

    // Always write to in-memory cache FIRST — guarantees GET /:id always works
    projectCache.set(projectId, newProject);

    try {
      const { error } = await supabase.from('projects').insert([
        {
          id: projectId,
          name: projectName,
          status: 'active',
          ownerid: scopeId,
          templateid: templateId,
        },
      ]);

      if (error) {
        console.warn('[Supabase] Could not persist project (using in-memory cache):', error.message);
      } else {
        const { error: teamErr } = await supabase.from('project_teammates').insert([
          {
            project_id: projectId,
            user_id: scopeId,
            role: 'owner',
            custom_role: null,
          },
        ]);
        if (teamErr) {
          console.warn('[Supabase] Could not persist owner to teammates:', teamErr.message);
        }
      }
    } catch (dbErr: any) {
      console.warn('[Supabase] Hard fail creating project (using in-memory cache):', dbErr.message);
    }

    // Respond immediately so reverse proxies/tunnels don't time out during template install
    res.json({ project: newProject, container: { status: 'booting', projectId } });

    // Background: spin up the E2B sandbox async
    ContainerService.createProjectContainer(templateId, projectId)
      .then((containerConfig) => {
        projectCache.set(projectId, {
          ...newProject,
          sandboxId: containerConfig.containerId,
          previewUrl: containerConfig.previewUrl ?? null,
        });
        console.log(
          `[Scaffold] Sandbox ${containerConfig.containerId} ready for project ${projectId}`
        );
      })
      .catch((err) => {
        console.error(
          `[Scaffold] Background sandbox creation failed for ${projectId}:`,
          err.message
        );
      });
  } catch (error) {
    next(error);
  }
});

// ─── GET /api/projects/:id ────────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    const cached = projectCache.get(id);
    if (cached) {
      res.json(formatProjectResponse(cached, id));
      return;
    }

    const { data: project, error } = await supabase
      .from('projects')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    res.json(formatProjectResponse(project, id));
  } catch (error) {
    next(error);
  }
});

// ─── DELETE /api/projects/:id ─────────────────────────────────────────────
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const scopeId = req.headers['x-user-id'] || req.query.scopeId;

    if (!scopeId || typeof scopeId !== 'string') {
      res.status(400).json({ error: 'scopeId/userId is required to verify ownership' });
      return;
    }

    // 1. Verify ownership
    const cached = projectCache.get(id);
    let ownerId = cached?.ownerId;

    if (!ownerId) {
      const { data: project, error } = await supabase
        .from('projects')
        .select('*')
        .eq('id', id)
        .single();

      if (error || !project) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      ownerId = project.ownerId || project.ownerid;
    }

    if (ownerId !== scopeId) {
      res.status(403).json({ error: 'Forbidden: Only the owner can delete this sandbox.' });
      return;
    }

    // 2. Destroy the E2B sandbox via SandboxProvider
    await ContainerService.destroyProjectSandbox(id);

    // 3. Delete from Cache & Supabase
    projectCache.delete(id);
    await supabase.from('projects').delete().eq('id', id);

    res.json({ success: true, message: 'Sandbox deleted' });
  } catch (error) {
    next(error);
  }
});

// ─── GET /api/projects/:id/teammates ──────────────────────────────────────
router.get('/:id/teammates', async (req, res, next) => {
  try {
    const { id } = req.params;

    const { data: members, error } = await supabase
      .from('project_teammates')
      .select('user_id, role, custom_role')
      .eq('project_id', id);

    if (error) {
      console.warn('[Supabase] Failed to fetch teammates:', error.message);
      res.status(500).json({ error: 'Failed to fetch teammates' });
      return;
    }

    const finalMembers = [...(members || [])];

    const { data: projectData } = await supabase
      .from('projects')
      .select('*')
      .eq('id', id)
      .single();

    const cachedProject = projectCache.get(id);
    const ownerId = cachedProject?.ownerId || projectData?.ownerId || projectData?.ownerid;
    if (ownerId) {
      const ownerIndex = finalMembers.findIndex((m: any) => m.user_id === ownerId);
      if (ownerIndex === -1) {
        finalMembers.push({ user_id: ownerId, role: 'owner', custom_role: null });
      } else {
        const existingOwner = finalMembers[ownerIndex];
        if (existingOwner) {
          finalMembers[ownerIndex] = { ...existingOwner, role: 'owner' };
        }
      }
    }

    if (finalMembers.length === 0) {
      res.json([]);
      return;
    }

    const { createClerkClient } = await import('@clerk/backend');
    const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY || '' });

    const enrichedTeammates = await Promise.all(
      finalMembers.map(async (m) => {
        try {
          const user = await clerk.users.getUser(m.user_id);
          const nameParts = [user.firstName, user.lastName].filter(
            (p): p is string => !!p && p !== 'null'
          );
          const name =
            nameParts.length > 0
              ? nameParts.join(' ')
              : user.username || user.emailAddresses?.[0]?.emailAddress || 'Anonymous';
          return {
            id: user.id,
            name,
            avatarUrl: user.imageUrl,
            role: m.role,
            customRole: m.custom_role || null,
          };
        } catch (clerkErr) {
          console.warn(`[Clerk] Could not resolve user ${m.user_id}:`, clerkErr);
          return {
            id: m.user_id,
            name: 'Unknown User',
            avatarUrl: `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.user_id}`,
            role: m.role,
            customRole: m.custom_role || null,
          };
        }
      })
    );

    res.json(enrichedTeammates);
  } catch (error) {
    next(error);
  }
});

// ─── POST /api/projects/:id/resume ────────────────────────────────────────
router.post('/:id/resume', async (req, res, next) => {
  try {
    const { id } = req.params;

    const cached = projectCache.get(id);
    let templateId: FrameworkTemplate | undefined = cached?.templateId as
      | FrameworkTemplate
      | undefined;

    if (!templateId) {
      const { data: project, error } = await supabase
        .from('projects')
        .select('*')
        .eq('id', id)
        .single();

      if (error || !project) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }

      templateId = (project.templateId || project.templateid || 'NODE_BLANK') as FrameworkTemplate;
    }

    // Attempt to reconnect/resume an existing or paused E2B sandbox first
    const provider = getSandboxProvider();
    try {
      const sandbox = await provider.getSandbox(id);
      const port = getDefaultPreviewPort(templateId);
      const previewUrl = sandbox.getPreviewUrl(port);

      await supabase
        .from('projects')
        .update({ status: 'active', sandbox_id: sandbox.sandboxId, previewUrl })
        .eq('id', id);

      res.json({
        message: 'Reconnected',
        container: {
          projectId: id,
          containerId: sandbox.sandboxId,
          port,
          previewUrl,
          status: 'running',
          platform: 'linux/amd64',
          workspacePath: '/workspace',
        },
      });
      return;
    } catch (err) {
      if (err instanceof SandboxReconnectingError) {
        const waited = await provider.waitForProvisioning(id);
        if (waited) {
          const sandbox = await provider.getSandbox(id);
          const port = getDefaultPreviewPort(templateId);
          const previewUrl = sandbox.getPreviewUrl(port);
          res.json({
            message: 'Restored',
            container: {
              projectId: id,
              containerId: sandbox.sandboxId,
              port,
              previewUrl,
              status: 'running',
              platform: 'linux/amd64',
              workspacePath: '/workspace',
            },
          });
          return;
        }
      }
      // Sandbox expired or sleeping without an active E2B VM; recreate and restore
    }

    const containerConfig = await ContainerService.createProjectContainer(
      templateId || 'NODE_BLANK',
      id
    );

    res.json({ message: 'Restored', container: containerConfig });
  } catch (error) {
    next(error);
  }
});

// ─── POST /api/projects/:id/join ──────────────────────────────────────────
router.post('/:id/join', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { userId, customRole } = req.body as { userId: string; customRole?: string };

    if (!userId) {
      res.status(400).json({ error: 'userId is required' });
      return;
    }

    const cached = projectCache.get(id);
    let ownerId = cached?.ownerId;
    if (!ownerId) {
      const { data: project, error } = await supabase
        .from('projects')
        .select('*')
        .eq('id', id)
        .single();
      if (error || !project) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      ownerId = project.ownerId || project.ownerid;
    }

    if (ownerId) {
      await supabase
        .from('project_teammates')
        .upsert(
          { project_id: id, user_id: ownerId, role: 'owner' },
          { onConflict: 'project_id,user_id' }
        );
    }

    const { error: upsertError } = await supabase.from('project_teammates').upsert(
      {
        project_id: id,
        user_id: userId,
        role: ownerId && userId === ownerId ? 'owner' : 'member',
        custom_role: customRole?.trim() || null,
      },
      { onConflict: 'project_id,user_id' }
    );

    if (upsertError) {
      console.warn('[Supabase] Failed to upsert teammate:', upsertError.message);
      res.status(500).json({ error: 'Failed to join project' });
      return;
    }

    res.json({ success: true, projectId: id });
  } catch (error) {
    next(error);
  }
});

// ─── POST /api/projects/:id/invite ────────────────────────────────────────
router.post('/:id/invite', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { email } = req.body as { email: string };

    if (!email || typeof email !== 'string') {
      res.status(400).json({ error: 'email is required' });
      return;
    }

    const cached = projectCache.get(id);
    if (!cached) {
      const { data: project, error } = await supabase
        .from('projects')
        .select('id')
        .eq('id', id)
        .single();
      if (error || !project) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
    }

    const { createClerkClient } = await import('@clerk/backend');
    const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY || '' });

    const usersResult = await clerk.users.getUserList({
      emailAddress: [email.toLowerCase().trim()],
    });

    if (!usersResult.data || usersResult.data.length === 0) {
      try {
        const appBaseUrl = getAppBaseUrl(req.headers.origin);
        await clerk.invitations.createInvitation({
          emailAddress: email.toLowerCase().trim(),
          redirectUrl: `${appBaseUrl}/join/${id}`,
          ignoreExisting: true,
        });
        res.json({ success: true, name: email, userId: 'pending' });
        return;
      } catch (invErr: any) {
        console.warn('[Clerk] Failed to send email invitation:', invErr);
        res.status(500).json({ error: 'Failed to send invitation email via Clerk' });
        return;
      }
    }

    const invitedUser = usersResult.data[0];

    if (!invitedUser) {
      res.status(404).json({ error: 'Failed to resolve user' });
      return;
    }

    const { error: upsertError } = await supabase
      .from('project_teammates')
      .upsert(
        { project_id: id, user_id: invitedUser.id, role: 'member' },
        { onConflict: 'project_id,user_id' }
      );

    if (upsertError) {
      console.warn('[Supabase] Failed to upsert invited teammate:', upsertError.message);
      res.status(500).json({ error: 'Failed to add teammate' });
      return;
    }

    const nameParts = [invitedUser.firstName, invitedUser.lastName].filter(
      (p): p is string => !!p && p !== 'null'
    );
    const name = nameParts.length > 0 ? nameParts.join(' ') : invitedUser.username || email;

    res.json({ success: true, name, userId: invitedUser.id });
  } catch (error) {
    next(error);
  }
});

export default router;
