import { createReactRemoteLifecycle } from '@mfe/platform-react';

const css = `
  :host { display: block; color: white; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
  * { box-sizing: border-box; }
  nav { display: flex; align-items: center; gap: 8px; }
  span { padding: 9px 13px; border-radius: 9px; color: #c8cbe8; font-size: .9rem; font-weight: 600; }
  span[aria-current="page"] { color: white; background: rgb(255 255 255 / 12%); }
  @media (max-width: 640px) { span:not([aria-current="page"]) { display: none; } }
`;

function Navigation() {
  return (
    <nav aria-label="Primary navigation">
      <span aria-current="page">Overview</span>
      <span>Projects</span>
      <span>Activity</span>
      <span>Reports</span>
    </nav>
  );
}

export default createReactRemoteLifecycle({
  claim: { instanceId: 'primary-navigation', zoneId: 'top-bar', priority: 10 },
  css,
  render: () => <Navigation />,
});
