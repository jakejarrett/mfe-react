import { createReactRemoteLifecycle } from '@mfe/platform-react';

const css = `
  :host { display: block; font-family: Inter, ui-sans-serif, system-ui, sans-serif; color: #172033; }
  * { box-sizing: border-box; }
  aside { padding: 20px; }
  h2 { margin: 2px 10px 18px; font-size: .75rem; color: #8a93a8; text-transform: uppercase; letter-spacing: .1em; }
  ul { display: grid; gap: 6px; padding: 0; margin: 0; list-style: none; }
  li { display: flex; align-items: center; gap: 11px; padding: 11px 12px; border-radius: 9px; color: #657089; font-size: .9rem; font-weight: 600; }
  li:first-child { color: #4d3fd1; background: #efedff; }
  .dot { width: 9px; height: 9px; border-radius: 3px; background: currentColor; opacity: .75; }
  .team { margin-top: 28px; padding: 16px; border-radius: 11px; background: #f4f6fb; }
  .team strong, .team span { display: block; }
  .team span { margin-top: 5px; color: #657089; font-size: .78rem; }
`;

function Sidebar() {
  return (
    <aside>
      <h2>Workspace</h2>
      <ul>
        <li><i className="dot" />Dashboard</li>
        <li><i className="dot" />Messages</li>
        <li><i className="dot" />Calendar</li>
        <li><i className="dot" />Documents</li>
        <li><i className="dot" />Settings</li>
      </ul>
      <div className="team"><strong>Platform team</strong><span>12 members · Online</span></div>
    </aside>
  );
}

export default createReactRemoteLifecycle({
  claim: { instanceId: 'workspace-sidebar', zoneId: 'sidebar', priority: 5 },
  css,
  render: () => <Sidebar />,
});
