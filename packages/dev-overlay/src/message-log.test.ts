import { describe, expect, it, vi } from 'vitest';
import { MessageBus } from '@mfe/platform-bus';
import { zoneClaimed } from '@mfe/platform-contracts';
import { createMessageLog } from './message-log';

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

describe('createMessageLog', () => {
  it('records every message and notifies external-store subscribers', async () => {
    const bus = new MessageBus({ createId: () => crypto.randomUUID() });
    const log = createMessageLog(bus);
    const listener = vi.fn();
    log.subscribe(listener);

    bus.scope('nav').publish(zoneClaimed, { instanceId: 'nav', zoneId: 'top-bar', priority: 1 });
    bus.scope('footer').publish(zoneClaimed, { instanceId: 'footer', zoneId: 'footer', priority: 0 });
    await flush();

    expect(log.getSnapshot().messages.map((message) => message.source)).toEqual(['nav', 'footer']);
    expect(log.getSnapshot().totalSeen).toBe(2);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('bounds retained messages, clears local history, and disposes cleanly', async () => {
    const bus = new MessageBus();
    const log = createMessageLog(bus, 1);
    const remote = bus.scope('remote');
    remote.publish(zoneClaimed, { instanceId: 'one', zoneId: 'content', priority: 0 });
    remote.publish(zoneClaimed, { instanceId: 'two', zoneId: 'content', priority: 0 });
    await flush();

    expect(log.getSnapshot()).toMatchObject({ totalSeen: 2, dropped: 1 });
    expect(log.getSnapshot().messages).toHaveLength(1);
    log.clear();
    expect(log.getSnapshot()).toEqual({ messages: [], totalSeen: 0, dropped: 0 });

    log.dispose();
    remote.publish(zoneClaimed, { instanceId: 'three', zoneId: 'content', priority: 0 });
    await flush();
    expect(log.getSnapshot().messages).toHaveLength(0);
  });
});
