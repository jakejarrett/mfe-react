import { describe, expect, it, vi } from 'vitest';
import { MessageBus } from '@mfe/platform-bus';
import {
  type RemoteLifecycle,
  zoneClaimed,
  zoneReleased,
} from '@mfe/platform-contracts';
import { ZoneOrchestrator, type RemoteRuntime } from './index';

const flush = async () => {
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

function fixture(shadowDom = false) {
  const bus = new MessageBus();
  const mounts: string[] = [];
  const unmounts: string[] = [];
  const lifecycle: RemoteLifecycle = {
    bootstrap: vi.fn(async () => undefined),
    mount: vi.fn(async ({ instanceId, target }) => {
      mounts.push(instanceId);
      const marker = document.createElement('span');
      marker.textContent = instanceId;
      target.append(marker);
      return () => {
        unmounts.push(instanceId);
      };
    }),
    dispose: vi.fn(async () => undefined),
  };
  const runtimes = new Map<string, RemoteRuntime>();
  for (const remoteId of ['one', 'two', 'missing']) {
    runtimes.set(remoteId, {
      remoteId,
      lifecycle,
      bus: bus.scope(remoteId),
      shadowDom,
    });
  }
  const orchestrator = new ZoneOrchestrator({
    bus,
    loadRemote: async (remoteId) => {
      const runtime = runtimes.get(remoteId);
      if (!runtime) throw new Error('unknown remote');
      return runtime;
    },
  });
  return { bus, lifecycle, orchestrator, mounts, unmounts };
}

describe('ZoneOrchestrator', () => {
  it('renders FIFO claims in claim order and supports multiple instances', async () => {
    const { bus, orchestrator, mounts } = fixture();
    const zone = document.createElement('main');
    orchestrator.addZone({ id: 'content', mode: 'fifo' }, zone);

    bus.scope('one').publish(zoneClaimed, { instanceId: 'first', zoneId: 'content', priority: 0 });
    bus.scope('two').publish(zoneClaimed, { instanceId: 'second', zoneId: 'content', priority: 0 });
    await flush();

    expect(mounts).toEqual(['first', 'second']);
    expect([...zone.children].map((child) => (child as HTMLElement).dataset.instanceId)).toEqual([
      'first',
      'second',
    ]);
  });

  it('preempts an exclusive zone using priority then resumes the next claim', async () => {
    const { bus, orchestrator, mounts, unmounts } = fixture();
    const zone = document.createElement('aside');
    orchestrator.addZone({ id: 'sidebar', mode: 'exclusive' }, zone);
    const one = bus.scope('one');
    const two = bus.scope('two');

    one.publish(zoneClaimed, { instanceId: 'low', zoneId: 'sidebar', priority: 1 });
    await flush();
    two.publish(zoneClaimed, { instanceId: 'high', zoneId: 'sidebar', priority: 10 });
    await flush();
    two.publish(zoneReleased, { instanceId: 'high' });
    await flush();

    expect(mounts).toEqual(['low', 'high', 'low']);
    expect(unmounts).toEqual(['low', 'high']);
    expect(zone.textContent).toBe('low');
  });

  it('drops absent-zone claims rather than replaying them later', async () => {
    const { bus, orchestrator, mounts } = fixture();
    bus.scope('one').publish(zoneClaimed, { instanceId: 'lost', zoneId: 'later', priority: 0 });
    await flush();
    orchestrator.addZone({ id: 'later', mode: 'fifo' }, document.createElement('div'));
    await flush();
    expect(mounts).toEqual([]);
  });

  it('treats identical claims as idempotent and moves changed claims', async () => {
    const { bus, orchestrator, mounts, unmounts } = fixture();
    const first = document.createElement('div');
    const second = document.createElement('div');
    orchestrator.addZone({ id: 'first', mode: 'fifo' }, first);
    orchestrator.addZone({ id: 'second', mode: 'fifo' }, second);
    const remote = bus.scope('one');

    remote.publish(zoneClaimed, { instanceId: 'widget', zoneId: 'first', priority: 0 });
    remote.publish(zoneClaimed, { instanceId: 'widget', zoneId: 'first', priority: 0 });
    await flush();
    remote.publish(zoneClaimed, { instanceId: 'widget', zoneId: 'second', priority: 0 });
    await flush();

    expect(mounts).toEqual(['widget', 'widget']);
    expect(unmounts).toEqual(['widget']);
    expect(first.children).toHaveLength(0);
    expect(second.children).toHaveLength(1);
  });

  it('uses an open ShadowRoot when configured', async () => {
    const { bus, orchestrator } = fixture(true);
    const zone = document.createElement('div');
    orchestrator.addZone({ id: 'nav', mode: 'exclusive' }, zone);
    bus.scope('one').publish(zoneClaimed, { instanceId: 'nav', zoneId: 'nav', priority: 0 });
    await flush();

    expect((zone.firstElementChild as HTMLElement).shadowRoot?.textContent).toBe('nav');
  });
});
