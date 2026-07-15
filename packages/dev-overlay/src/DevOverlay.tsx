import { useState, useSyncExternalStore } from 'react';
import type { MessageEnvelope } from '@mfe/platform-contracts';
import type { MessageLog } from './message-log';
import './styles.css';

export interface DevOverlayProps {
  readonly log: MessageLog;
}

export function DevOverlay({ log }: DevOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);
  const snapshot = useSyncExternalStore(log.subscribe, log.getSnapshot, log.getSnapshot);
  const newestFirst = [...snapshot.messages].reverse();

  return (
    <aside className={`mfe-dev-overlay${collapsed ? ' mfe-dev-overlay--collapsed' : ''}`}>
      <header className="mfe-dev-overlay__header">
        <div>
          <strong>Backbone messages</strong>
          <span>{snapshot.totalSeen} observed</span>
        </div>
        <div className="mfe-dev-overlay__actions">
          {!collapsed && (
            <button type="button" onClick={log.clear} disabled={snapshot.messages.length === 0}>
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!collapsed}
          >
            {collapsed ? 'Open' : 'Hide'}
          </button>
        </div>
      </header>
      {!collapsed && (
        <div className="mfe-dev-overlay__body">
          {snapshot.dropped > 0 && (
            <p className="mfe-dev-overlay__notice">{snapshot.dropped} older messages discarded</p>
          )}
          {newestFirst.length === 0 ? (
            <p className="mfe-dev-overlay__empty">Waiting for backbone traffic…</p>
          ) : (
            <ol className="mfe-dev-overlay__messages">
              {newestFirst.map((message) => (
                <MessageRow key={message.id} message={message} />
              ))}
            </ol>
          )}
        </div>
      )}
    </aside>
  );
}

function MessageRow({ message }: { readonly message: MessageEnvelope }) {
  const time = new Date(message.timestamp).toLocaleTimeString(undefined, {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  });

  return (
    <li>
      <details>
        <summary>
          <time dateTime={new Date(message.timestamp).toISOString()}>{time}</time>
          <span className="mfe-dev-overlay__source">{message.source}</span>
          <code>{message.type}</code>
        </summary>
        <dl>
          <div><dt>ID</dt><dd>{message.id}</dd></div>
          <div><dt>Version</dt><dd>{message.version}</dd></div>
          {message.correlationId && <div><dt>Correlation</dt><dd>{message.correlationId}</dd></div>}
        </dl>
        <pre>{JSON.stringify(message.payload, null, 2)}</pre>
      </details>
    </li>
  );
}
