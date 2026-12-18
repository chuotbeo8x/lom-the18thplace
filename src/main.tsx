import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import './index.css';
import { installVietnameseValidation } from './services/formValidation';
import { initErrorReporting } from './services/errorReporting';

installVietnameseValidation();
// Off unless VITE_SENTRY_DSN is set at build time.
void initErrorReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // updateViaCache 'none': always ask the server for a new sw.js, never the HTTP cache.
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  });
}
