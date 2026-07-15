import { z } from 'zod';

export const PLATFORM_API_MAJOR = 1;

export interface MessageDefinition<TType extends string, TPayload> {
  readonly type: TType;
  readonly version: number;
  readonly schema: z.ZodType<TPayload>;
}

export function defineMessage<const TType extends string, TSchema extends z.ZodTypeAny>(
  type: TType,
  version: number,
  schema: TSchema,
): MessageDefinition<TType, z.infer<TSchema>> {
  return { type, version, schema };
}

export type PayloadOf<TDefinition> =
  TDefinition extends MessageDefinition<string, infer TPayload> ? TPayload : never;

export interface MessageEnvelope<TType extends string = string, TPayload = unknown> {
  readonly id: string;
  readonly type: TType;
  readonly version: number;
  readonly source: string;
  readonly timestamp: number;
  readonly correlationId?: string;
  readonly causationId?: string;
  readonly payload: TPayload;
}

export type Unsubscribe = () => void;
export type MessageHandler<TType extends string, TPayload> = (
  envelope: MessageEnvelope<TType, TPayload>,
) => void | Promise<void>;

export interface RequestOptions<TReplyType extends string, TReply> {
  readonly reply: MessageDefinition<TReplyType, TReply>;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export interface ScopedMessageBus {
  publish<TType extends string, TPayload>(
    definition: MessageDefinition<TType, TPayload>,
    payload: TPayload,
  ): void;
  subscribe<TType extends string, TPayload>(
    definition: MessageDefinition<TType, TPayload>,
    handler: MessageHandler<TType, TPayload>,
  ): Unsubscribe;
  request<TRequestType extends string, TRequest, TReplyType extends string, TReply>(
    definition: MessageDefinition<TRequestType, TRequest>,
    payload: TRequest,
    options: RequestOptions<TReplyType, TReply>,
  ): Promise<MessageEnvelope<TReplyType, TReply>>;
  reply<
    TRequestType extends string,
    TRequest,
    TReplyType extends string,
    TReply,
  >(
    request: MessageEnvelope<TRequestType, TRequest>,
    definition: MessageDefinition<TReplyType, TReply>,
    payload: TReply,
  ): void;
}

export interface BusPermissions {
  readonly publish: readonly string[];
  readonly subscribe: readonly string[];
}

export interface BootstrapContext {
  readonly remoteId: string;
  readonly bus: ScopedMessageBus;
  readonly signal: AbortSignal;
}

export interface MountContext extends BootstrapContext {
  readonly instanceId: string;
  readonly zoneId: string;
  readonly target: HTMLElement | ShadowRoot;
}

export type Unmount = () => void | Promise<void>;

export interface RemoteLifecycle {
  bootstrap(context: BootstrapContext): Promise<void>;
  mount(context: MountContext): Promise<Unmount>;
  dispose(): Promise<void>;
}

export function isRemoteLifecycle(value: unknown): value is RemoteLifecycle {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<RemoteLifecycle>;
  return (
    typeof candidate.bootstrap === 'function' &&
    typeof candidate.mount === 'function' &&
    typeof candidate.dispose === 'function'
  );
}

const instanceId = z.string().min(1).max(100);
const zoneId = z.string().min(1).max(100);

export const zoneClaimed = defineMessage(
  'platform.zone.claimed.v1',
  1,
  z
    .object({
      instanceId,
      zoneId,
      priority: z.number().int().finite().default(0),
    })
    .strict(),
);

export const zoneReleased = defineMessage(
  'platform.zone.released.v1',
  1,
  z.object({ instanceId }).strict(),
);

export type ZoneClaim = z.infer<typeof zoneClaimed.schema>;

export interface PlatformTelemetryEvent {
  readonly phase: 'catalog' | 'load' | 'bootstrap' | 'mount' | 'unmount' | 'bus';
  readonly remoteId?: string;
  readonly instanceId?: string;
  readonly zoneId?: string;
  readonly error: unknown;
}
