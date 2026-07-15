import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { defineMessage } from '@mfe/platform-contracts';
import {
  MessageBus,
  MessagePermissionError,
  MessageValidationError,
  RequestTimeoutError,
} from './index';

const event = defineMessage('test.event.v1', 1, z.object({ value: z.number() }).strict());
const request = defineMessage('test.request.v1', 1, z.object({ value: z.number() }).strict());
const reply = defineMessage('test.reply.v1', 1, z.object({ doubled: z.number() }).strict());

const flush = async () => {
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await Promise.resolve();
};

describe('MessageBus', () => {
  it('delivers asynchronously in FIFO order and stamps the source', async () => {
    const bus = new MessageBus({ createId: () => 'id', now: () => 123 });
    const publisher = bus.scope('publisher');
    const received: number[] = [];
    let source = '';
    bus.scope('subscriber').subscribe(event, (message) => {
      received.push(message.payload.value);
      source = message.source;
    });

    publisher.publish(event, { value: 1 });
    publisher.publish(event, { value: 2 });
    expect(received).toEqual([]);
    await flush();

    expect(received).toEqual([1, 2]);
    expect(source).toBe('publisher');
  });

  it('does not replay messages and honors unsubscribe', async () => {
    const bus = new MessageBus();
    const publisher = bus.scope('publisher');
    publisher.publish(event, { value: 1 });
    await flush();

    const handler = vi.fn();
    const unsubscribe = bus.scope('subscriber').subscribe(event, handler);
    await flush();
    expect(handler).not.toHaveBeenCalled();

    unsubscribe();
    publisher.publish(event, { value: 2 });
    await flush();
    expect(handler).not.toHaveBeenCalled();
  });

  it('lets read-only observers inspect every delivered message without replay', async () => {
    const bus = new MessageBus();
    const observed: string[] = [];
    const unsubscribe = bus.observe((message) => observed.push(`${message.source}:${message.type}`));

    bus.scope('first').publish(event, { value: 1 });
    bus.scope('second').publish(request, { value: 2 });
    await flush();
    unsubscribe();
    bus.scope('third').publish(event, { value: 3 });
    await flush();

    expect(observed).toEqual(['first:test.event.v1', 'second:test.request.v1']);
  });

  it('isolates observer errors from subscribers', async () => {
    const onError = vi.fn();
    const bus = new MessageBus({ onError });
    const subscriber = vi.fn();
    bus.observe(() => {
      throw new Error('observer failed');
    });
    bus.scope('subscriber').subscribe(event, subscriber);

    bus.scope('publisher').publish(event, { value: 1 });
    await flush();

    expect(subscriber).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ phase: 'observer', type: event.type }),
    );
  });

  it('isolates synchronous and asynchronous handler errors', async () => {
    const onError = vi.fn();
    const bus = new MessageBus({ onError });
    const healthy = vi.fn();
    bus.scope('broken-sync').subscribe(event, () => {
      throw new Error('sync');
    });
    bus.scope('broken-async').subscribe(event, async () => {
      throw new Error('async');
    });
    bus.scope('healthy').subscribe(event, healthy);

    bus.scope('publisher').publish(event, { value: 1 });
    await flush();

    expect(healthy).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('validates schemas, serializability, and permissions', () => {
    const bus = new MessageBus();
    const restricted = bus.scope('restricted', {
      publish: ['allowed.*'],
      subscribe: [],
    });

    expect(() => restricted.publish(event, { value: 1 })).toThrow(MessagePermissionError);
    expect(() =>
      bus.scope('publisher').publish(event, { value: Number.NaN }),
    ).toThrow(MessageValidationError);
  });

  it('correlates request/reply and times out when no responder exists', async () => {
    const bus = new MessageBus();
    const caller = bus.scope('caller');
    const responder = bus.scope('responder');
    responder.subscribe(request, (message) => {
      responder.reply(message, reply, { doubled: message.payload.value * 2 });
    });

    const response = await caller.request(request, { value: 4 }, { reply, timeoutMs: 100 });
    expect(response.payload).toEqual({ doubled: 8 });

    await expect(
      caller.request(
        defineMessage('missing.request.v1', 1, z.object({}).strict()),
        {},
        { reply, timeoutMs: 5 },
      ),
    ).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  it('cancels requests using AbortSignal', async () => {
    const bus = new MessageBus();
    const controller = new AbortController();
    controller.abort(new Error('cancelled'));

    await expect(
      bus.scope('caller').request(request, { value: 1 }, { reply, timeoutMs: 100, signal: controller.signal }),
    ).rejects.toThrow('cancelled');
  });
});
