import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import '@mfe/design-tokens/tokens.css';
import './styles.css';
import { App } from './App';

const element = document.getElementById('root');
if (!element) throw new Error('Missing #root element');

createRoot(element, {
  onCaughtError: (error, info) => console.error('[core caught]', error, info.componentStack),
  onUncaughtError: (error, info) => console.error('[core uncaught]', error, info.componentStack),
  onRecoverableError: (error, info) => console.error('[core recovered]', error, info.componentStack),
}).render(
  <StrictMode>
    <ErrorBoundary fallback={<div role="alert">The application shell could not render.</div>}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
