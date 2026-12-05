import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export function buildProductionCsp(env: Record<string, string | undefined>): string {
  const connectSources = new Set<string>(["'self'"]);
  const imgSources = new Set<string>(["'self'", 'data:', 'blob:', 'https:']);

  const parseOrigin = (raw: string | undefined): URL | null => {
    if (!raw) return null;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const supabaseUrl = parseOrigin(env.VITE_SUPABASE_URL);
  if (supabaseUrl) {
    connectSources.add(supabaseUrl.origin);
    const wsProtocol = supabaseUrl.protocol === 'https:' ? 'wss:' : 'ws:';
    connectSources.add(`${wsProtocol}//${supabaseUrl.host}`);
    if (supabaseUrl.protocol === 'http:') {
      imgSources.add(supabaseUrl.origin);
    }
  } else {
    connectSources.add('https://*.supabase.co');
    connectSources.add('wss://*.supabase.co');
  }

  const sentryUrl = parseOrigin(env.VITE_SENTRY_DSN);
  if (sentryUrl) {
    connectSources.add(sentryUrl.origin);
  } else {
    connectSources.add('https://*.ingest.sentry.io');
    connectSources.add('https://*.ingest.us.sentry.io');
    connectSources.add('https://*.ingest.de.sentry.io');
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${Array.from(imgSources).join(' ')}`,
    "font-src 'self' data:",
    `connect-src ${Array.from(connectSources).join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export default defineConfig(({mode}) => {
  const env = {...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env};
  const productionCsp = buildProductionCsp(env);
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'production-csp-meta',
        apply: 'build',
        transformIndexHtml(html) {
          return html.replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${productionCsp}" />`,
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Third-party code changes rarely: keep it in its own long-cached chunks so a
          // deploy only invalidates the application chunks.
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
            if (id.includes('node_modules/@supabase/')) return 'vendor-supabase';
            // Only loaded when VITE_SENTRY_DSN is set (dynamic import in errorReporting.ts).
            if (id.includes('node_modules/@sentry')) return 'vendor-sentry';
            return 'vendor';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
