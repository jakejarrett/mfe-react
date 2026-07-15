import { createReactRemoteLifecycle } from '@mfe/platform-react';

const css = `
  [data-remote-root="footer"] { font-family: Inter, ui-sans-serif, system-ui, sans-serif; color: white; }
  footer { display: flex; align-items: center; justify-content: space-between; gap: 24px; width: min(1384px, calc(100% - 56px)); min-height: 110px; margin: auto; }
  strong { font-size: 1.05rem; }
  p { margin: 5px 0 0; color: #aeb3cf; font-size: .82rem; }
  ul { display: flex; gap: 20px; margin: 0; padding: 0; color: #c8cbe8; list-style: none; font-size: .84rem; }
  @media (max-width: 640px) { footer { align-items: flex-start; flex-direction: column; padding: 24px 0; } }
`;

function Footer() {
  return (
    <footer>
      <div><strong>Orbit Platform</strong><p>Four isolated interfaces, one coherent experience.</p></div>
      <ul aria-label="Footer links"><li>System status</li><li>Documentation</li><li>Support</li></ul>
    </footer>
  );
}

export default createReactRemoteLifecycle({
  claim: { instanceId: 'site-footer', zoneId: 'footer' },
  css,
  render: () => <Footer />,
});
