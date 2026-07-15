import { loadRemote, registerRemotes } from '@module-federation/enhanced/runtime';
import type { MessageBus } from '@mfe/platform-bus';
import {
  isRemoteLifecycle,
  PLATFORM_API_MAJOR,
  type PlatformTelemetryEvent,
} from '@mfe/platform-contracts';
import type { RemoteRuntime } from '@mfe/platform-orchestrator';
import type { RemoteCatalogEntry } from './catalog';

export interface RemoteRegistry {
  bootstrapAll(): Promise<boolean>;
  get(remoteId: string): Promise<RemoteRuntime>;
  dispose(): Promise<void>;
}

export function createRemoteRegistry(
  entries: readonly RemoteCatalogEntry[],
  bus: MessageBus,
  onTelemetry: (event: PlatformTelemetryEvent) => void,
): RemoteRegistry {
  const enabled = entries.filter((entry) => entry.enabled);
  const entryById = new Map(enabled.map((entry) => [entry.id, entry]));
  const runtimes = new Map<string, Promise<RemoteRuntime>>();
  const controllers = new Map<string, AbortController>();

  registerRemotes(
    enabled.map((entry) => ({ name: entry.federationName, alias: entry.id, entry: entry.manifestUrl })),
    { force: true },
  );

  const get = (remoteId: string): Promise<RemoteRuntime> => {
    let runtime = runtimes.get(remoteId);
    if (runtime) return runtime;
    const entry = entryById.get(remoteId);
    if (!entry) return Promise.reject(new Error(`Remote ${remoteId} is disabled or unknown`));
    runtime = loadAndBootstrap(entry, bus, controllers, onTelemetry);
    runtimes.set(remoteId, runtime);
    return runtime;
  };

  return {
    get,
    async bootstrapAll() {
      const results = await Promise.allSettled(enabled.map((entry) => get(entry.id)));
      return results.every((result) => result.status === 'fulfilled');
    },
    async dispose() {
      for (const controller of controllers.values()) controller.abort('registry disposed');
      const loaded = await Promise.allSettled(runtimes.values());
      await Promise.allSettled(
        loaded
          .filter((result): result is PromiseFulfilledResult<RemoteRuntime> => result.status === 'fulfilled')
          .map((result) => result.value.lifecycle.dispose()),
      );
      controllers.clear();
      runtimes.clear();
    },
  };
}

async function loadAndBootstrap(
  entry: RemoteCatalogEntry,
  bus: MessageBus,
  controllers: Map<string, AbortController>,
  onTelemetry: (event: PlatformTelemetryEvent) => void,
): Promise<RemoteRuntime> {
  if (entry.requiredPlatformApi !== PLATFORM_API_MAJOR) {
    throw new Error(
      `Remote ${entry.id} requires platform API ${entry.requiredPlatformApi}; core provides ${PLATFORM_API_MAJOR}`,
    );
  }
  try {
    const module = await retryNetwork(() => loadRemote<unknown>(`${entry.id}/lifecycle`));
    const candidate = unwrapLifecycle(module);
    if (!isRemoteLifecycle(candidate)) throw new TypeError(`${entry.id} exposed an invalid lifecycle`);
    const remoteBus = bus.scope(entry.id, entry.permissions);
    const controller = new AbortController();
    controllers.set(entry.id, controller);
    await candidate.bootstrap({ remoteId: entry.id, bus: remoteBus, signal: controller.signal });
    return { remoteId: entry.id, lifecycle: candidate, bus: remoteBus, shadowDom: entry.shadowDom };
  } catch (error) {
    onTelemetry({ phase: 'load', remoteId: entry.id, error });
    throw error;
  }
}

function unwrapLifecycle(module: unknown): unknown {
  if (typeof module !== 'object' || module === null) return module;
  const exports = module as { default?: unknown; lifecycle?: unknown };
  return exports.default ?? exports.lifecycle ?? module;
}

async function retryNetwork<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (firstError) {
    if (!isLikelyNetworkError(firstError)) throw firstError;
    await new Promise((resolve) => setTimeout(resolve, 200));
    return operation();
  }
}

function isLikelyNetworkError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error && /fetch|network|load/i.test(error.message));
}
