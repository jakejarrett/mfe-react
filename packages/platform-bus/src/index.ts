import type {
  BusPermissions,
  MessageDefinition,
  MessageEnvelope,
  MessageHandler,
  RequestOptions,
  ScopedMessageBus,
  Unsubscribe,
} from '@mfe/platform-contracts';

interface Listener {
  readonly owner: string;
  readonly handler: MessageHandler<string, unknown>;
}

interface QueuedMessage {
  readonly envelope: MessageEnvelope;
}

export type MessageObserver = (envelope: MessageEnvelope) => void;

export interface BusErrorContext {
  readonly phase: 'validation' | 'permission' | 'handler' | 'observer';
  readonly owner: string;
  readonly type: string;
  readonly error: unknown;
}

export interface MessageBusOptions {
  readonly onError?: (context: BusErrorContext) => void;
  readonly now?: () => number;
  readonly createId?: () => string;
}

export class RequestTimeoutError extends Error {
  constructor(type: string, timeoutMs: number) {
    super(`No reply to ${type} within ${timeoutMs}ms`);
    this.name = 'RequestTimeoutError';
  }
}

export class MessagePermissionError extends Error {
  constructor(action: 'publish' | 'subscribe', source: string, type: string) {
    super(`${source} may not ${action} ${type}`);
    this.name = 'MessagePermissionError';
  }
}

export class MessageValidationError extends Error {
  constructor(type: string, reason: unknown) {
    super(`Invalid payload for ${type}`, { cause: reason });
    this.name = 'MessageValidationError';
  }
}

export class MessageBus {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly observers = new Set<MessageObserver>();
  private readonly queue: QueuedMessage[] = [];
  private readonly onError: NonNullable<MessageBusOptions['onError']>;
  private readonly now: () => number;
  private readonly createId: () => string;
  private scheduled = false;

  constructor(options: MessageBusOptions = {}) {
    this.onError = options.onError ?? (() => undefined);
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? (() => crypto.randomUUID());
  }

  observe(observer: MessageObserver): Unsubscribe {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }

  scope(source: string, permissions: BusPermissions = { publish: ['*'], subscribe: ['*'] }): ScopedMessageBus {
    const emit = <TType extends string, TPayload>(
      definition: MessageDefinition<TType, TPayload>,
      payload: TPayload,
      metadata: Pick<MessageEnvelope, 'id'> &
        Partial<Pick<MessageEnvelope, 'correlationId' | 'causationId'>>,
    ): MessageEnvelope<TType, TPayload> => {
      this.assertAllowed('publish', source, definition.type, permissions.publish);
      const parsed = definition.schema.safeParse(payload);
      if (!parsed.success || !isSerializable(parsed.data)) {
        const error = new MessageValidationError(
          definition.type,
          parsed.success ? 'Payload is not serializable' : parsed.error,
        );
        this.onError({ phase: 'validation', owner: source, type: definition.type, error });
        throw error;
      }

      const envelope: MessageEnvelope<TType, TPayload> = {
        id: metadata.id,
        type: definition.type,
        version: definition.version,
        source,
        timestamp: this.now(),
        ...(metadata.correlationId ? { correlationId: metadata.correlationId } : {}),
        ...(metadata.causationId ? { causationId: metadata.causationId } : {}),
        payload: parsed.data,
      };
      this.enqueue(envelope);
      return envelope;
    };

    const subscribe = <TType extends string, TPayload>(
      definition: MessageDefinition<TType, TPayload>,
      handler: MessageHandler<TType, TPayload>,
    ): Unsubscribe => {
      this.assertAllowed('subscribe', source, definition.type, permissions.subscribe);
      const listener: Listener = {
        owner: source,
        handler: handler as MessageHandler<string, unknown>,
      };
      const topicListeners = this.listeners.get(definition.type) ?? new Set<Listener>();
      topicListeners.add(listener);
      this.listeners.set(definition.type, topicListeners);
      return () => {
        topicListeners.delete(listener);
        if (topicListeners.size === 0) this.listeners.delete(definition.type);
      };
    };

    return {
      publish: (definition, payload) => {
        emit(definition, payload, { id: this.createId() });
      },
      subscribe,
      request: (definition, payload, options) =>
        this.request(source, permissions, definition, payload, options, emit, subscribe),
      reply: (request, definition, payload) => {
        emit(definition, payload, {
          id: this.createId(),
          correlationId: request.id,
          causationId: request.id,
        });
      },
    };
  }

  private request<
    TRequestType extends string,
    TRequest,
    TReplyType extends string,
    TReply,
  >(
    source: string,
    permissions: BusPermissions,
    definition: MessageDefinition<TRequestType, TRequest>,
    payload: TRequest,
    options: RequestOptions<TReplyType, TReply>,
    emit: (
      definition: MessageDefinition<TRequestType, TRequest>,
      payload: TRequest,
      metadata: Pick<MessageEnvelope, 'id'>,
    ) => MessageEnvelope<TRequestType, TRequest>,
    subscribe: (
      definition: MessageDefinition<TReplyType, TReply>,
      handler: MessageHandler<TReplyType, TReply>,
    ) => Unsubscribe,
  ): Promise<MessageEnvelope<TReplyType, TReply>> {
    if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
      return Promise.reject(new TypeError('request timeoutMs must be greater than zero'));
    }
    this.assertAllowed('publish', source, definition.type, permissions.publish);
    this.assertAllowed('subscribe', source, options.reply.type, permissions.subscribe);
    const requestId = this.createId();

    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        unsubscribe();
        options.signal?.removeEventListener('abort', onAbort);
        action();
      };
      const unsubscribe = subscribe(options.reply, (envelope) => {
        if (envelope.correlationId === requestId) settle(() => resolve(envelope));
      });
      const onAbort = () => settle(() => reject(options.signal?.reason ?? new DOMException('Aborted', 'AbortError')));
      const timeout = setTimeout(
        () => settle(() => reject(new RequestTimeoutError(definition.type, options.timeoutMs))),
        options.timeoutMs,
      );
      options.signal?.addEventListener('abort', onAbort, { once: true });
      if (options.signal?.aborted) {
        onAbort();
        return;
      }
      emit(definition, payload, { id: requestId });
    });
  }

  private assertAllowed(
    action: 'publish' | 'subscribe',
    source: string,
    type: string,
    patterns: readonly string[],
  ): void {
    if (patterns.some((pattern) => matches(pattern, type))) return;
    const error = new MessagePermissionError(action, source, type);
    this.onError({ phase: 'permission', owner: source, type, error });
    throw error;
  }

  private enqueue(envelope: MessageEnvelope): void {
    this.queue.push({ envelope });
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => this.flush());
  }

  private flush(): void {
    try {
      let item: QueuedMessage | undefined;
      while ((item = this.queue.shift())) {
        const envelope = item.envelope;
        for (const observer of [...this.observers]) {
          try {
            observer(envelope);
          } catch (error) {
            this.onError({ phase: 'observer', owner: 'backbone-observer', type: envelope.type, error });
          }
        }
        const listeners = [...(this.listeners.get(envelope.type) ?? [])];
        for (const listener of listeners) {
          try {
            Promise.resolve(listener.handler(envelope)).catch((error: unknown) => {
              this.onError({
                phase: 'handler',
                owner: listener.owner,
                type: envelope.type,
                error,
              });
            });
          } catch (error) {
            this.onError({
              phase: 'handler',
              owner: listener.owner,
              type: envelope.type,
              error,
            });
          }
        }
      }
    } finally {
      this.scheduled = false;
      if (this.queue.length > 0) {
        this.scheduled = true;
        queueMicrotask(() => this.flush());
      }
    }
  }
}

function matches(pattern: string, type: string): boolean {
  if (pattern === '*') return true;
  return pattern.endsWith('*') ? type.startsWith(pattern.slice(0, -1)) : pattern === type;
}

function isSerializable(value: unknown, seen = new WeakSet<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.every((item) => isSerializable(item, seen));
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.values(value as Record<string, unknown>).every((item) => isSerializable(item, seen));
}
