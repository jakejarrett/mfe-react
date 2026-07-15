import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import {
  type BootstrapContext,
  type MountContext,
  type RemoteLifecycle,
  type Unmount,
  zoneClaimed,
  zoneReleased,
} from '@mfe/platform-contracts';

export interface ReactRemoteOptions {
  readonly claim: {
    readonly instanceId: string;
    readonly zoneId: string;
    readonly priority?: number;
  };
  readonly css: string;
  readonly render: (context: MountContext) => ReactNode;
  readonly fallback?: ReactNode;
  readonly onError?: (error: unknown) => void;
}

export function createReactRemoteLifecycle(options: ReactRemoteOptions): RemoteLifecycle {
  let bootstrapContext: BootstrapContext | undefined;
  const roots = new Map<string, { root: Root; cleanup: () => void }>();

  return {
    async bootstrap(context) {
      bootstrapContext = context;
      context.bus.publish(zoneClaimed, {
        instanceId: options.claim.instanceId,
        zoneId: options.claim.zoneId,
        priority: options.claim.priority ?? 0,
      });
    },

    async mount(context): Promise<Unmount> {
      if (roots.has(context.instanceId)) throw new Error(`${context.instanceId} is already mounted`);
      const style = document.createElement('style');
      style.textContent = options.css;
      const mountPoint = document.createElement('div');
      mountPoint.dataset.remoteRoot = context.remoteId;
      context.target.append(style, mountPoint);

      const report = (error: unknown) => {
        options.onError?.(error);
        console.error(`[${context.remoteId}]`, error);
      };
      const root = createRoot(mountPoint, {
        onCaughtError: report,
        onUncaughtError: report,
        onRecoverableError: report,
      });
      root.render(
        <ErrorBoundary
          fallback={options.fallback ?? <div role="alert">This section is unavailable.</div>}
          onError={report}
        >
          {options.render(context)}
        </ErrorBoundary>,
      );

      let active = true;
      const cleanup = () => {
        if (!active) return;
        active = false;
        context.signal.removeEventListener('abort', cleanup);
        roots.delete(context.instanceId);
        root.unmount();
        mountPoint.remove();
        style.remove();
      };
      roots.set(context.instanceId, { root, cleanup });
      context.signal.addEventListener('abort', cleanup, { once: true });
      if (context.signal.aborted) cleanup();
      return cleanup;
    },

    async dispose() {
      for (const mounted of [...roots.values()]) mounted.cleanup();
      if (bootstrapContext) {
        bootstrapContext.bus.publish(zoneReleased, { instanceId: options.claim.instanceId });
        bootstrapContext = undefined;
      }
    },
  };
}
