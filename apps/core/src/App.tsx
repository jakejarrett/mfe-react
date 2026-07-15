import { useEffect, useRef, useState } from 'react';
import { DevOverlay, createMessageLog, type MessageLog } from '@mfe/dev-overlay';
import { MessageBus } from '@mfe/platform-bus';
import { ZoneOrchestrator } from '@mfe/platform-orchestrator';
import { loadCatalog } from './catalog';
import { createRemoteRegistry } from './remote-registry';

type PlatformStatus = 'starting' | 'ready' | 'degraded';
const SHOW_DEV_OVERLAY = process.env.NODE_ENV !== 'production';

export function App() {
  const navRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<PlatformStatus>('starting');
  const [messageLog, setMessageLog] = useState<MessageLog | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let registry: ReturnType<typeof createRemoteRegistry> | undefined;
    let orchestrator: ZoneOrchestrator | undefined;
    let log: MessageLog | undefined;

    void (async () => {
      try {
        const catalog = await loadCatalog(controller.signal);
        if (controller.signal.aborted) return;
        const bus = new MessageBus({
          onError: (context) => console.error('[bus]', context),
        });
        if (SHOW_DEV_OVERLAY) {
          log = createMessageLog(bus);
          setMessageLog(log);
        }
        registry = createRemoteRegistry(catalog.remotes, bus, (event) => {
          console.error('[platform]', event);
          setStatus('degraded');
        });
        orchestrator = new ZoneOrchestrator({
          bus,
          loadRemote: registry.get,
          onTelemetry: (event) => {
            console.error('[orchestrator]', event);
            setStatus('degraded');
          },
        });

        if (!navRef.current || !sidebarRef.current || !contentRef.current || !footerRef.current) {
          throw new Error('Core zones are not mounted');
        }
        orchestrator.addZone({ id: 'top-bar', mode: 'exclusive' }, navRef.current);
        orchestrator.addZone({ id: 'sidebar', mode: 'exclusive' }, sidebarRef.current);
        orchestrator.addZone({ id: 'content', mode: 'fifo' }, contentRef.current);
        orchestrator.addZone({ id: 'footer', mode: 'fifo' }, footerRef.current);
        const allRemotesAvailable = await registry.bootstrapAll();
        if (!controller.signal.aborted) setStatus(allRemotesAvailable ? 'ready' : 'degraded');

      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[core bootstrap]', error);
          setStatus('degraded');
        }
      }
    })();

    return () => {
      controller.abort('core unmounted');
      log?.dispose();
      void orchestrator?.dispose();
      void registry?.dispose();
    };
  }, []);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <a className="brand" href="/" aria-label="Platform home">
          Orbit
        </a>
        <div className="zone zone--top" ref={navRef} data-zone="top-bar" />
        <span className={`status status--${status}`}>{status}</span>
      </header>
      <div className="workspace">
        <aside className="zone zone--sidebar" ref={sidebarRef} data-zone="sidebar" />
        <main className="zone zone--content" ref={contentRef} data-zone="content" />
      </div>
      <footer className="zone zone--footer" ref={footerRef} data-zone="footer" />
      {SHOW_DEV_OVERLAY && messageLog && <DevOverlay log={messageLog} />}
    </div>
  );
}
