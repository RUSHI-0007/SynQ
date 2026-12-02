import { env } from '../../config/env';
import { E2BSandboxProvider } from './e2b.adapter';
import { SandboxProvider } from './types';

export * from './types';
export * from './path';
export { E2BSandboxProvider } from './e2b.adapter';

let providerInstance: SandboxProvider | null = null;

/**
 * Returns the configured SandboxProvider singleton.
 * Only E2B is implemented; Daytona and Freestyle remain reserved in the interface.
 */
export function getSandboxProvider(): SandboxProvider {
  if (providerInstance) {
    return providerInstance;
  }

  switch (env.SANDBOX_PROVIDER) {
    case 'e2b':
      providerInstance = new E2BSandboxProvider();
      return providerInstance;
    case 'daytona':
    case 'freestyle':
      throw new Error(
        `Sandbox provider "${env.SANDBOX_PROVIDER}" is not implemented yet. Set SANDBOX_PROVIDER=e2b.`
      );
    default: {
      const neverProvider: never = env.SANDBOX_PROVIDER;
      throw new Error(`Unsupported SANDBOX_PROVIDER: ${String(neverProvider)}`);
    }
  }
}
