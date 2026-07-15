import { MessageBus } from '@mfe/platform-bus';
import {
  type BusPermissions,
  type PlatformTelemetryEvent,
  type RemoteLifecycle,
  type ScopedMessageBus,
  zoneClaimed,
  zoneReleased,
} from '@mfe/platform-contracts';

export type ZoneDefinition =
  | { readonly id: string; readonly mode: 'exclusive' }
  | { readonly id: string; readonly mode: 'fifo' };

export interface RemoteRuntime {
  readonly remoteId: string;
  readonly lifecycle: RemoteLifecycle;
  readonly bus: ScopedMessageBus;
  readonly shadowDom: boolean;
}

export interface ZoneOrchestratorOptions {
  readonly bus: MessageBus;
  readonly loadRemote: (remoteId: string) => Promise<RemoteRuntime>;
  readonly onTelemetry?: (event: PlatformTelemetryEvent) => void;
}

interface ZoneState {
  readonly definition: ZoneDefinition;
  readonly element: HTMLElement;
  readonly claims: Map<string, ClaimState>;
  readonly mounted: Map<string, MountedState>;
  reconcile: Promise<void>;
}

interface ClaimState {
  readonly key: string;
  readonly remoteId: string;
  readonly instanceId: string;
  readonly zoneId: string;
  readonly priority: number;
  readonly sequence: number;
}

interface MountedState {
  readonly claim: ClaimState;
  readonly container: HTMLElement;
  readonly controller: AbortController;
  readonly unmount: () => void | Promise<void>;
}

export class ZoneOrchestrator {
  private readonly zones = new Map<string, ZoneState>();
  private readonly claimLocations = new Map<string, string>();
  private readonly failedClaims = new Set<string>();
  private readonly runtimeCache = new Map<string, Promise<RemoteRuntime>>();
  private readonly bus: MessageBus;
  private readonly shellBus: ScopedMessageBus;
  private readonly loadRemote: ZoneOrchestratorOptions['loadRemote'];
  private readonly onTelemetry: NonNullable<ZoneOrchestratorOptions['onTelemetry']>;
  private readonly unsubscribe: Array<() => void> = [];
  private sequence = 0;

  constructor(options: ZoneOrchestratorOptions) {
    this.bus = options.bus;
    this.loadRemote = options.loadRemote;
    this.onTelemetry = options.onTelemetry ?? (() => undefined);
    this.shellBus = this.bus.scope('core', {
      publish: [],
      subscribe: ['platform.zone.*'],
    });
    this.unsubscribe.push(
      this.shellBus.subscribe(zoneClaimed, (message) => {
        this.claim(message.source, message.payload);
      }),
      this.shellBus.subscribe(zoneReleased, (message) => {
        this.release(message.source, message.payload.instanceId);
      }),
    );
  }

  addZone(definition: ZoneDefinition, element: HTMLElement): void {
    if (this.zones.has(definition.id)) throw new Error(`Zone ${definition.id} already exists`);
    this.zones.set(definition.id, {
      definition,
      element,
      claims: new Map(),
      mounted: new Map(),
      reconcile: Promise.resolve(),
    });
  }

  async removeZone(zoneId: string): Promise<void> {
    const zone = this.zones.get(zoneId);
    if (!zone) return;
    this.zones.delete(zoneId);
    for (const claim of zone.claims.values()) this.claimLocations.delete(claim.key);
    zone.claims.clear();
    await this.enqueueReconcile(zone);
  }

  async dispose(): Promise<void> {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    await Promise.all([...this.zones.keys()].map((zoneId) => this.removeZone(zoneId)));
    const runtimes = await Promise.allSettled([...this.runtimeCache.values()]);
    await Promise.allSettled(
      runtimes
        .filter((result): result is PromiseFulfilledResult<RemoteRuntime> => result.status === 'fulfilled')
        .map((result) => result.value.lifecycle.dispose()),
    );
    this.runtimeCache.clear();
  }

  private claim(remoteId: string, input: { instanceId: string; zoneId: string; priority: number }): void {
    const zone = this.zones.get(input.zoneId);
    if (!zone) return;
    const key = claimKey(remoteId, input.instanceId);
    const currentZoneId = this.claimLocations.get(key);
    const current = currentZoneId ? this.zones.get(currentZoneId)?.claims.get(key) : undefined;
    if (
      current?.zoneId === input.zoneId &&
      current.priority === input.priority
    ) {
      return;
    }

    if (currentZoneId) {
      const previousZone = this.zones.get(currentZoneId);
      previousZone?.claims.delete(key);
      if (previousZone) void this.enqueueReconcile(previousZone);
    }

    const claim: ClaimState = {
      key,
      remoteId,
      instanceId: input.instanceId,
      zoneId: input.zoneId,
      priority: input.priority,
      sequence: this.sequence++,
    };
    zone.claims.set(key, claim);
    this.claimLocations.set(key, zone.definition.id);
    this.failedClaims.delete(key);
    void this.enqueueReconcile(zone);
  }

  private release(remoteId: string, instanceId: string): void {
    const key = claimKey(remoteId, instanceId);
    const zoneId = this.claimLocations.get(key);
    if (!zoneId) return;
    const zone = this.zones.get(zoneId);
    this.claimLocations.delete(key);
    this.failedClaims.delete(key);
    zone?.claims.delete(key);
    if (zone) void this.enqueueReconcile(zone);
  }

  private enqueueReconcile(zone: ZoneState): Promise<void> {
    zone.reconcile = zone.reconcile.then(() => this.reconcile(zone)).catch((error: unknown) => {
      this.onTelemetry({ phase: 'mount', zoneId: zone.definition.id, error });
    });
    return zone.reconcile;
  }

  private async reconcile(zone: ZoneState): Promise<void> {
    const ordered = [...zone.claims.values()].sort((left, right) => {
      if (zone.definition.mode === 'exclusive' && left.priority !== right.priority) {
        return right.priority - left.priority;
      }
      return left.sequence - right.sequence;
    });
    const desired = new Set(
      (zone.definition.mode === 'exclusive' ? ordered.slice(0, 1) : ordered).map((claim) => claim.key),
    );

    for (const [key, mounted] of zone.mounted) {
      if (!desired.has(key)) await this.unmount(zone, mounted);
    }

    for (const claim of ordered) {
      if (!desired.has(claim.key) || zone.mounted.has(claim.key) || this.failedClaims.has(claim.key)) {
        continue;
      }
      await this.mount(zone, claim);
    }

    for (const claim of ordered) {
      const mounted = zone.mounted.get(claim.key);
      if (mounted) zone.element.append(mounted.container);
    }
  }

  private async mount(zone: ZoneState, claim: ClaimState): Promise<void> {
    let container: HTMLElement | undefined;
    try {
      const runtime = await this.getRuntime(claim.remoteId);
      container = document.createElement('div');
      container.dataset.remoteId = claim.remoteId;
      container.dataset.instanceId = claim.instanceId;
      container.className = 'mfe-slot';
      zone.element.append(container);
      const target = runtime.shadowDom ? container.attachShadow({ mode: 'open' }) : container;
      const controller = new AbortController();
      const unmount = await runtime.lifecycle.mount({
        remoteId: claim.remoteId,
        instanceId: claim.instanceId,
        zoneId: claim.zoneId,
        target,
        bus: runtime.bus,
        signal: controller.signal,
      });
      zone.mounted.set(claim.key, { claim, container, controller, unmount });
    } catch (error) {
      container?.remove();
      this.failedClaims.add(claim.key);
      this.onTelemetry({
        phase: 'mount',
        remoteId: claim.remoteId,
        instanceId: claim.instanceId,
        zoneId: claim.zoneId,
        error,
      });
    }
  }

  private async unmount(zone: ZoneState, mounted: MountedState): Promise<void> {
    zone.mounted.delete(mounted.claim.key);
    mounted.controller.abort('zone unmounted');
    try {
      await mounted.unmount();
    } catch (error) {
      this.onTelemetry({
        phase: 'unmount',
        remoteId: mounted.claim.remoteId,
        instanceId: mounted.claim.instanceId,
        zoneId: mounted.claim.zoneId,
        error,
      });
    } finally {
      mounted.container.remove();
    }
  }

  private getRuntime(remoteId: string): Promise<RemoteRuntime> {
    let runtime = this.runtimeCache.get(remoteId);
    if (!runtime) {
      runtime = this.loadRemote(remoteId);
      this.runtimeCache.set(remoteId, runtime);
    }
    return runtime;
  }
}

export function platformPermissions(): BusPermissions {
  return { publish: ['platform.zone.*'], subscribe: [] };
}

function claimKey(remoteId: string, instanceId: string): string {
  return `${remoteId}:${instanceId}`;
}
