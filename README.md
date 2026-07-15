# Typed Micro-Frontend Platform

A working React 19 micro-frontend example built with TypeScript, pnpm, Nx, Rspack, and Module Federation 2.

## Example applications

| App | Role | Port | Zone | DOM mode |
| --- | --- | ---: | --- | --- |
| `core` | Shell, catalog, message bus, and orchestrator | 4200 | Defines all zones | Regular DOM |
| `nav` | Visual primary navigation | 4201 | `top-bar` | Shadow DOM |
| `content` | Hero and metric cards | 4202 | `content` | Regular DOM |
| `sidebar` | Visual workspace menu | 4203 | `sidebar` | Shadow DOM |
| `footer` | Visual footer content | 4204 | `footer` | Regular DOM |

The core contains a traditional top bar, sidebar, content area, and footer. It does not import any remote components. Each remote exposes only `./lifecycle`, bootstraps with a scoped bus, publishes a zone claim, and mounts into the target supplied by the orchestrator.

## Run locally

```bash
pnpm install
pnpm dev
```

Open <http://localhost:4200>. All five dev servers must be running for the complete example. Stop any remote to see the shell continue in a degraded state with that zone empty.

Development builds also mount `@mfe/dev-overlay`, a collapsible floating inspector that observes every message delivered by the backbone. It is attached before remote bootstrap, retains the latest 250 envelopes, displays their metadata and JSON payloads, and is omitted from the rendered production shell.

Useful checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Adding a remote

1. Create an app package tagged `type:remote`; it may depend on platform APIs, contracts, and design tokens, but not another remote.
2. Export a `RemoteLifecycle` as `./lifecycle` in its Module Federation configuration.
3. Add an immutable manifest URL, platform API major, Shadow DOM default, and topic permissions to the environment catalog.
4. In `bootstrap`, publish `platform.zone.claimed.v1`. The claim is intentionally lost if the named zone does not exist.
5. In `mount`, create a separate React root and return complete cleanup. `createReactRemoteLifecycle` implements this pattern for normal React widgets.

Production catalogs should point to immutable versioned artifacts rather than the development URLs in `catalog/development.json`.

## Platform boundaries

- `platform-contracts` defines runtime-validated messages and the lifecycle interface.
- `platform-bus` provides scoped publish/subscribe and correlated request/reply with timeout and cancellation.
- `platform-orchestrator` implements exclusive priority zones, FIFO zones, multi-instance lifecycle, preemption, and failure isolation.
- `platform-react` supplies a React 19 lifecycle adapter with error boundaries, root error reporting, style installation, AbortSignal cleanup, and optional Shadow DOM support.
- `dev-overlay` is a read-only development inspector backed by a bounded `useSyncExternalStore` message log.
- Nx project tags and ESLint prevent app-to-app implementation imports.

The remotes are trusted same-realm code. Shadow DOM protects styles and DOM structure; it is not a security or JavaScript execution sandbox.
