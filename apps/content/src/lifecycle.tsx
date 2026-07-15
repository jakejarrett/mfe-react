import { createReactRemoteLifecycle } from '@mfe/platform-react';

const css = `
  [data-remote-root="content"] { font-family: Inter, ui-sans-serif, system-ui, sans-serif; color: #172033; }
  * { box-sizing: border-box; }
  .hero, .card { background: white; border: 1px solid #dfe3ec; border-radius: 14px; }
  .hero { padding: 34px; background: linear-gradient(135deg, #fff 35%, #eeecff); }
  .eyebrow { margin: 0 0 8px; color: #5c4ee5; font-size: .76rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
  h1 { margin: 0; font-size: clamp(2rem, 4vw, 3.2rem); letter-spacing: -.05em; line-height: 1; }
  .lede { max-width: 650px; margin: 18px 0 0; color: #657089; line-height: 1.7; }
  .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 20px; }
  .card { padding: 22px; box-shadow: 0 8px 24px rgb(30 42 70 / 6%); }
  .value { display: block; margin-bottom: 8px; font-size: 1.8rem; font-weight: 800; letter-spacing: -.04em; }
  .label { color: #657089; font-size: .88rem; }
  @media (max-width: 800px) { .grid { grid-template-columns: 1fr; } .hero { padding: 24px; } }
`;

function Content() {
  return (
    <article>
      <section className="hero">
        <p className="eyebrow">Independent content remote</p>
        <h1>A shell composed at runtime.</h1>
        <p className="lede">
          This page is assembled from independently built React applications. The content remote
          knows its requested zone, but it knows nothing about navigation, the sidebar, or footer.
        </p>
      </section>
      <section className="grid" aria-label="Example metrics">
        <div className="card"><strong className="value">4</strong><span className="label">Federated remotes</span></div>
        <div className="card"><strong className="value">1</strong><span className="label">Typed message backbone</span></div>
        <div className="card"><strong className="value">0</strong><span className="label">Cross-app component imports</span></div>
      </section>
    </article>
  );
}

export default createReactRemoteLifecycle({
  claim: { instanceId: 'main-content', zoneId: 'content' },
  css,
  render: () => <Content />,
});
