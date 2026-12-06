// Phase 4 PWA & Production Build Browser Verification (TC-PWA-01 / TC-SEC-01).
// Serves built dist/ via `vite preview` and validates manifest, service worker
// cache isolation (never caching Supabase traffic), offline fallback, and recovery.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

function stopServer(server) {
  if (!server?.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.kill('SIGTERM');
  }
}

async function waitForServer(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Starting up
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function main() {
  const server = spawn(
    process.execPath,
    [resolve('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { stdio: 'pipe' },
  );

  let browser;
  try {
    await waitForServer(BASE);

    // 1. Validate static PWA endpoints served from dist/
    const staticChecks = {};
    const pngPaths = new Set(['/pwa-192x192.png', '/pwa-512x512.png', '/apple-touch-icon.png', '/favicon.png']);
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const path of [
      '/manifest.webmanifest',
      '/manifest.json',
      '/sw.js',
      '/offline.html',
      '/logo.svg',
      '/pwa-192x192.png',
      '/pwa-512x512.png',
      '/apple-touch-icon.png',
      '/favicon.png',
    ]) {
      const res = await fetch(`${BASE}${path}`);
      assert.equal(res.status, 200, `Expected 200 for ${path}, got ${res.status}`);
      if (pngPaths.has(path)) {
        const bytes = Buffer.from(await res.arrayBuffer());
        assert.ok(bytes.subarray(0, 8).equals(pngMagic), `Invalid PNG signature for ${path}`);
      }
      staticChecks[path] = res.status;
    }

    const assertManifestIcons = (manifest, label) => {
      assert.ok(Array.isArray(manifest.icons), `${label}: missing icons array`);
      for (const size of ['192x192', '512x512']) {
        assert.ok(
          manifest.icons.some((i) => i.sizes === size && i.type === 'image/png' && i.purpose === 'any'),
          `${label}: missing ${size} image/png any icon`,
        );
        assert.ok(
          manifest.icons.some((i) => i.sizes === size && i.type === 'image/png' && i.purpose === 'maskable'),
          `${label}: missing ${size} image/png maskable icon`,
        );
      }
      assert.ok(
        manifest.icons.some((i) => i.src === '/logo.svg' && i.type === 'image/svg+xml'),
        `${label}: missing /logo.svg icon`,
      );
    };

    const webmanifest = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
    assert.equal(webmanifest.display, 'standalone');
    assert.equal(webmanifest.theme_color, '#4f39f6');
    assert.equal(webmanifest.lang, 'vi');
    assert.equal(webmanifest.start_url, '/');
    assertManifestIcons(webmanifest, 'manifest.webmanifest');

    const manifestJson = await (await fetch(`${BASE}/manifest.json`)).json();
    assert.equal(manifestJson.display, 'standalone');
    assert.equal(manifestJson.theme_color, '#4f39f6');
    assertManifestIcons(manifestJson, 'manifest.json');
    console.log('PWA_STATIC_ASSETS_PASS', staticChecks);

    // 2. Live Chromium verification of CSP, links, PNG decoding, SW registration, Cache Storage, Offline, Online recovery
    browser = await chromium.launch();
    const context = await browser.newContext({ locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(BASE, { waitUntil: 'networkidle' });

    const cspContent = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.ok(cspContent && cspContent.includes("default-src 'self'"), 'Missing runtime CSP meta tag');

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    assert.equal(manifestHref, '/manifest.webmanifest', `Unexpected manifest href: ${manifestHref}`);
    const appleTouchHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
    assert.equal(appleTouchHref, '/apple-touch-icon.png', `Unexpected apple-touch-icon href: ${appleTouchHref}`);

    const decodedIcons = await page.evaluate(async () => {
      const expected = [
        ['/pwa-192x192.png', 192, 192],
        ['/pwa-512x512.png', 512, 512],
        ['/apple-touch-icon.png', 180, 180],
        ['/favicon.png', 64, 64],
      ];
      const results = {};
      for (const [src, w, h] of expected) {
        const dims = await new Promise((resolvePromise, rejectPromise) => {
          const img = new Image();
          img.onload = () => resolvePromise({ width: img.naturalWidth, height: img.naturalHeight });
          img.onerror = () => rejectPromise(new Error(`Failed to decode ${src} in Chromium`));
          img.src = src;
        });
        if (dims.width !== w || dims.height !== h) {
          throw new Error(`Unexpected dimensions for ${src}: got ${dims.width}x${dims.height}, expected ${w}x${h}`);
        }
        results[src] = `${dims.width}x${dims.height}`;
      }
      return results;
    });
    console.log('PWA_ICONS_DECODE_PASS', decodedIcons);

    const swUrl = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return reg.active?.scriptURL ?? null;
    });
    assert.ok(swUrl && swUrl.endsWith('/sw.js'), `Unexpected service worker scriptURL: ${swUrl}`);

    // Reload so the Service Worker actively controls the page and caches hashed /assets/*.
    await page.reload({ waitUntil: 'networkidle' });
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    assert.equal(hasController, true, 'Service worker should control reloaded document');

    // Trigger a real Supabase Auth request while SW is controlling the page (must NOT be cached).
    const emailInput = page.locator('input[type="email"]');
    await emailInput.waitFor({ state: 'visible', timeout: 10000 });
    await emailInput.fill('pwa-cache-probe@example.test');
    await page.locator('input[type="password"]').fill('NotARealPassword!123');
    const [supabaseRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('supabase.co/auth/v1/'), { timeout: 15000 }).catch(() => null),
      page.locator('button[type="submit"]').click(),
    ]);
    assert.ok(supabaseRes, 'Expected live cross-origin request to Supabase Auth endpoint');

    // Inspect all Cache Storage entries.
    const cacheReport = await page.evaluate(async () => {
      const names = await caches.keys();
      const entries = {};
      for (const name of names) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        entries[name] = reqs.map((r) => r.url);
      }
      return entries;
    });

    const shellUrls = cacheReport['the18thplace-shell-v3'] || [];
    for (const expected of ['/offline.html', '/manifest.webmanifest', '/logo.svg']) {
      assert.ok(shellUrls.some((u) => new URL(u).pathname === expected), `Missing ${expected} in shell cache`);
    }

    const assetUrls = cacheReport['the18thplace-assets-v1'] || [];
    assert.ok(
      assetUrls.some((u) => new URL(u).pathname.startsWith('/assets/')),
      'Expected hashed /assets/* files in runtime asset cache',
    );

    const allCachedUrls = Object.values(cacheReport).flat();
    const forbiddenCached = allCachedUrls.filter((u) =>
      /supabase\.co|\/auth\/|\/rest\/|\/realtime\/|\/functions\//i.test(u),
    );
    assert.equal(forbiddenCached.length, 0, `Forbidden API URLs found in SW cache: ${forbiddenCached.join(', ')}`);
    console.log('PWA_SW_CACHE_PASS', {
      caches: Object.fromEntries(Object.entries(cacheReport).map(([k, v]) => [k, v.length])),
      supabaseResponseStatus: supabaseRes.status(),
      forbiddenCached: 0,
    });

    // 3. Offline fallback check
    await context.setOffline(true);
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    const offlineTitle = await page.title();
    const offlineBody = await page.locator('body').innerText();
    assert.equal(offlineTitle, 'The 18th Place - Ngoại tuyến');
    assert.ok(offlineBody.includes('Hiện không có kết nối mạng'), 'Missing offline Vietnamese message');
    console.log('PWA_OFFLINE_FALLBACK_PASS', { offlineTitle });

    // 4. Online recovery check
    await context.setOffline(false);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(pageErrors.length, 0, `Unexpected page errors during PWA audit: ${pageErrors.join(' | ')}`);
    console.log('PWA_ONLINE_RECOVERY_PASS', { pageErrors: pageErrors.length });
    console.log('PWA_OPS_AUDIT_PASS');
  } finally {
    if (browser) await browser.close();
    stopServer(server);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
