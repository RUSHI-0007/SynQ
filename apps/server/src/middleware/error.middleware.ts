import { Request, Response, NextFunction } from 'express';
import {
  InvalidWorkspacePathError,
  SandboxNotFoundError,
  SandboxReconnectingError,
} from '../services/sandbox';

export const errorMiddleware = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (err instanceof SandboxReconnectingError) {
    res.status(503).json({
      status: 'reconnecting',
      code: err.code,
      error: err.message,
    });
    return;
  }

  if (err instanceof InvalidWorkspacePathError) {
    res.status(400).json({
      code: err.code,
      error: err.message,
    });
    return;
  }

  if (err instanceof SandboxNotFoundError) {
    res.status(404).json({
      code: err.code,
      error: err.message,
    });
    return;
  }

  console.error('[Error Middleware]', err);

  const status = (err as any).status || 500;
  const message = err.message || 'Internal Server Error';

  res.status(status).json({
    error: {
      message,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  });
};
