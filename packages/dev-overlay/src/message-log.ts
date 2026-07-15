import type { MessageEnvelope } from '@mfe/platform-contracts';
import type { MessageBus } from '@mfe/platform-bus';

export interface MessageLogSnapshot {
  readonly messages: readonly MessageEnvelope[];
  readonly totalSeen: number;
  readonly dropped: number;
}

export interface MessageLog {
  readonly getSnapshot: () => MessageLogSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly clear: () => void;
  readonly dispose: () => void;
}

export function createMessageLog(bus: MessageBus, capacity = 250): MessageLog {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new TypeError('Message log capacity must be a positive integer');
  }
  const listeners = new Set<() => void>();
  let snapshot: MessageLogSnapshot = { messages: [], totalSeen: 0, dropped: 0 };
  let active = true;

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  const stopObserving = bus.observe((message) => {
    if (!active) return;
    const messages = [...snapshot.messages, message];
    const overflow = Math.max(0, messages.length - capacity);
    snapshot = {
      messages: overflow > 0 ? messages.slice(overflow) : messages,
      totalSeen: snapshot.totalSeen + 1,
      dropped: snapshot.dropped + overflow,
    };
    notify();
  });

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    clear() {
      snapshot = { messages: [], totalSeen: 0, dropped: 0 };
      notify();
    },
    dispose() {
      if (!active) return;
      active = false;
      stopObserving();
      listeners.clear();
    },
  };
}
