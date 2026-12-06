// Phase 5 Zero-Mutation Production Launch Gate for Real-Staff Pilot (the-18th-place).
// Safe & read-only by default: performs only HTTP GET/OPTIONS checks (plus optional
// read-only Owner login smoke check if LOM_PILOT_OWNER_* env vars are supplied).
import { createClient } from '@supabase/supabase-js';

const lomUrl = (process.env.LOM_PROD_URL || 'https://lom-the18thplace.vercel.app').replace(/\/+$/, '');
const cmsUrl = (process.env.CMS_PROD_URL || 'https://cms-the18thplace.vercel.app').replace(/\/+$/, '');
const supabaseUrl = (process.env.LOM_SUPABASE_URL || 'https://nuqvsubteppsopuubgza.supabase.co').replace(/\/+$/, '');
const supabaseKey = process.env.LOM_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const ownerEmail = process.env.LOM_PILOT_OWNER_EMAIL || '';
const ownerPassword = process.env.LOM_PILOT_OWNER_PASSWORD || '';

const skipCms = process.env.LOM_SKIP_CMS_CHECK === 'true';
const skipHeaders = process.env.LOM_SKIP_HOSTED_HEADERS === 'true';
const skipCors = process.env.LOM_SKIP_CORS_CHECK === 'true';
const requirePublicCors = process.env.LOM_REQUIRE_PUBLIC_CORS === 'true';

const results = [];

function record(id, severity, status, detail, remediation = null) {
  results.push({ id, severity, status, detail, remediation });
}

async function safeFetch(url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { redirect: 'follow', ...init, signal: controller.signal });
    const text = await res.text();
    return { ok: true, res, text };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

const supabaseOrigin = new URL(supabaseUrl).origin;
const supabaseWsOrigin = `${supabaseOrigin.startsWith('https://') ? 'wss://' : 'ws://'}${new URL(supabaseUrl).host}`;

// 1. LOM HTML, theme-color (#4f39f6), & Production CSP meta
const rootFetch = await safeFetch(`${lomUrl}/`);
if (!rootFetch.ok) {
  record('LOM-HTML-CSP', 'P1', 'FAIL', `Fetch failed: ${rootFetch.error}`, 'Verify LOM_PROD_URL is reachable.');
} else if (rootFetch.res.status !== 200) {
  record('LOM-HTML-CSP', 'P1', 'FAIL', `HTTP ${rootFetch.res.status} on ${lomUrl}/`, 'Redeploy LOM main branch to Vercel.');
} else {
  const html = rootFetch.text;
  const issues = [];
  if (!html.includes('content="#4f39f6"')) issues.push('theme-color is not #4f39f6 (stale build detected)');
  const cspMatch = html.match(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]+content=(?:"([^"]+)"|'([^']+)')/i);
  if (!cspMatch) {
    issues.push('missing <meta http-equiv="Content-Security-Policy">');
  } else {
    const csp = cspMatch[1] ?? cspMatch[2] ?? '';
    if (!csp.includes(supabaseOrigin) || !csp.includes(supabaseWsOrigin)) {
      issues.push(`CSP connect-src does not pin ${supabaseOrigin}`);
    }
    if (csp.includes('*.supabase.co')) {
      issues.push('CSP still contains *.supabase.co wildcard');
    }
  }
  if (issues.length) {
    record(
      'LOM-HTML-CSP',
      'P1',
      'FAIL',
      issues.join('; '),
      'Redeploy chuotbeo8x/lom-the18thplace from main on Vercel with VITE_SUPABASE_URL configured.',
    );
  } else {
    record('LOM-HTML-CSP', 'P1', 'PASS', `HTTP 200, #4f39f6, CSP locked to ${supabaseOrigin}`);
  }
}

// 2. LOM Vercel Security Headers (TC-SEC-01)
if (skipHeaders) {
  record('LOM-VERCEL-HEADERS', 'P1', 'SKIP', 'Skipped via LOM_SKIP_HOSTED_HEADERS=true (local preview mode)');
} else if (!rootFetch.ok || rootFetch.res.status !== 200) {
  record('LOM-VERCEL-HEADERS', 'P1', 'FAIL', 'Cannot inspect headers because root document did not return 200', 'Fix LOM deployment first.');
} else {
  const required = [
    'content-security-policy',
    'strict-transport-security',
    'x-frame-options',
    'x-content-type-options',
    'referrer-policy',
    'permissions-policy',
  ];
  const missing = required.filter((h) => !rootFetch.res.headers.get(h));
  if (missing.length) {
    record(
      'LOM-VERCEL-HEADERS',
      'P1',
      'FAIL',
      `Missing HTTP security headers: ${missing.join(', ')}`,
      'Deploy current vercel.json from main on Vercel.',
    );
  } else {
    record('LOM-VERCEL-HEADERS', 'P1', 'PASS', 'All 6 vercel.json security headers present');
  }
}

// 3. LOM SPA Deep-Link Rewrite (/bookings)
if (skipHeaders) {
  record('LOM-SPA-REWRITE', 'P1', 'SKIP', 'Skipped via LOM_SKIP_HOSTED_HEADERS=true (local preview mode)');
} else {
  const deepFetch = await safeFetch(`${lomUrl}/bookings`);
  if (!deepFetch.ok) {
    record('LOM-SPA-REWRITE', 'P1', 'FAIL', `Fetch error: ${deepFetch.error}`, 'Check LOM deployment.');
  } else if (deepFetch.res.status !== 200 || !deepFetch.text.includes('<div id="root">')) {
    record(
      'LOM-SPA-REWRITE',
      'P1',
      'FAIL',
      `GET /bookings returned HTTP ${deepFetch.res.status} without SPA index shell`,
      'Deploy current vercel.json rewrite /(.*) -> /index.html on Vercel.',
    );
  } else {
    record('LOM-SPA-REWRITE', 'P1', 'PASS', 'GET /bookings returns HTTP 200 SPA index shell');
  }
}

// 4. LOM PWA Manifest, Service Worker, and Offline Fallback (TC-PWA-01)
const [manifestRes, swRes, offlineRes] = await Promise.all([
  safeFetch(`${lomUrl}/manifest.webmanifest`),
  safeFetch(`${lomUrl}/sw.js`),
  safeFetch(`${lomUrl}/offline.html`),
]);
const pwaIssues = [];
if (!manifestRes.ok || manifestRes.res.status !== 200) {
  pwaIssues.push(`/manifest.webmanifest -> ${manifestRes.ok ? manifestRes.res.status : manifestRes.error}`);
} else {
  try {
    const manifest = JSON.parse(manifestRes.text);
    if (manifest.theme_color !== '#4f39f6') pwaIssues.push(`manifest theme_color=${manifest.theme_color}`);
    if (manifest.display !== 'standalone') pwaIssues.push(`manifest display=${manifest.display}`);
    if (!Array.isArray(manifest.icons)) {
      pwaIssues.push('manifest.icons is missing');
    } else {
      if (!manifest.icons.some((i) => i.sizes === '192x192')) pwaIssues.push('manifest missing 192x192 icon');
      if (!manifest.icons.some((i) => i.sizes === '512x512')) pwaIssues.push('manifest missing 512x512 icon');
    }
  } catch {
    pwaIssues.push('manifest.webmanifest is invalid JSON');
  }
}
if (rootFetch.ok && rootFetch.res.status === 200 && !rootFetch.text.includes('apple-touch-icon')) {
  pwaIssues.push('index.html missing apple-touch-icon link');
}
if (!swRes.ok || swRes.res.status !== 200 || !swRes.text.includes('the18thplace-shell-v3')) {
  pwaIssues.push(`/sw.js missing v3 shell (${swRes.ok ? swRes.res.status : swRes.error})`);
}
if (!offlineRes.ok || offlineRes.res.status !== 200 || !offlineRes.text.includes('Hiện không có kết nối mạng')) {
  pwaIssues.push(`/offline.html invalid (${offlineRes.ok ? offlineRes.res.status : offlineRes.error})`);
}
if (pwaIssues.length) {
  record(
    'LOM-PWA-ASSETS',
    'P1',
    'FAIL',
    pwaIssues.join('; '),
    'Redeploy LOM main branch so public/manifest.webmanifest (#4f39f6 + 192/512 icons), apple-touch-icon, sw.js (shell-v3), and offline.html are served.',
  );
} else {
  record('LOM-PWA-ASSETS', 'P1', 'PASS', 'manifest.webmanifest (#4f39f6 + 192/512 icons), apple-touch-icon, sw.js (shell-v3), and offline.html served cleanly');
}

// 5. Supabase Edge Function `staff-accounts` CORS Preflight
if (skipCors) {
  record('EDGE-STAFF-CORS', 'P1', 'SKIP', 'Skipped via LOM_SKIP_CORS_CHECK=true');
} else {
  const lomOrigin = new URL(lomUrl).origin;
  const staffCors = await safeFetch(`${supabaseUrl}/functions/v1/staff-accounts`, {
    method: 'OPTIONS',
    headers: {
      Origin: lomOrigin,
      'Access-Control-Request-Method': 'POST',
    },
  });
  if (!staffCors.ok) {
    record('EDGE-STAFF-CORS', 'P1', 'FAIL', `OPTIONS failed: ${staffCors.error}`);
  } else {
    const allowOrigin = staffCors.res.headers.get('access-control-allow-origin');
    if ((staffCors.res.status === 200 || staffCors.res.status === 204) && allowOrigin === lomOrigin) {
      record('EDGE-STAFF-CORS', 'P1', 'PASS', `HTTP ${staffCors.res.status}, Allow-Origin=${allowOrigin}`);
    } else {
      record(
        'EDGE-STAFF-CORS',
        'P1',
        'FAIL',
        `HTTP ${staffCors.res.status}, Allow-Origin=${allowOrigin || 'none'} for ${lomOrigin}`,
        `Set Supabase Edge Function secret STAFF_ACCOUNTS_ALLOWED_ORIGINS to include "${lomOrigin}".`,
      );
    }
  }
}

// 6. Supabase Edge Function `public-booking` Health + Optional CORS
const pubHealth = await safeFetch(`${supabaseUrl}/functions/v1/public-booking/locations`);
if (!pubHealth.ok || pubHealth.res.status !== 200) {
  record(
    'EDGE-PUBLIC-HEALTH',
    'P1',
    'FAIL',
    `GET /public-booking/locations -> ${pubHealth.ok ? pubHealth.res.status : pubHealth.error}`,
  );
} else {
  let validJson = false;
  try {
    const parsed = JSON.parse(pubHealth.text);
    validJson = Array.isArray(parsed?.locations);
  } catch {}
  if (!validJson) {
    record('EDGE-PUBLIC-HEALTH', 'P1', 'FAIL', 'GET /public-booking/locations did not return { locations: [] }');
  } else {
    record('EDGE-PUBLIC-HEALTH', 'P1', 'PASS', 'GET /public-booking/locations HTTP 200 valid JSON');
  }
}

if (skipCors || skipCms) {
  record('EDGE-PUBLIC-CORS', 'P2', 'SKIP', 'Skipped via skip flag');
} else {
  const cmsOrigin = new URL(cmsUrl).origin;
  const pubCors = await safeFetch(`${supabaseUrl}/functions/v1/public-booking/bookings`, {
    method: 'OPTIONS',
    headers: {
      Origin: cmsOrigin,
      'Access-Control-Request-Method': 'POST',
    },
  });
  const allowOrigin = pubCors.ok ? pubCors.res.headers.get('access-control-allow-origin') : null;
  if (pubCors.ok && (pubCors.res.status === 200 || pubCors.res.status === 204) && allowOrigin === cmsOrigin) {
    record('EDGE-PUBLIC-CORS', 'P2', 'PASS', `HTTP ${pubCors.res.status}, Allow-Origin=${allowOrigin}`);
  } else {
    record(
      'EDGE-PUBLIC-CORS',
      'P2',
      requirePublicCors ? 'FAIL' : 'WARN',
      `HTTP ${pubCors.ok ? pubCors.res.status : pubCors.error}, Allow-Origin=${allowOrigin || 'none'} for ${cmsOrigin}`,
      `Set PUBLIC_BOOKING_ALLOWED_ORIGINS="${cmsOrigin}" if browser clients call public-booking directly.`,
    );
  }
}

// 7. CMS Storefront Live Health (optional skip for LOM-only internal pilot)
if (skipCms) {
  record('CMS-LIVE-HEALTH', 'P1', 'SKIP', 'Skipped via LOM_SKIP_CMS_CHECK=true (LOM internal pilot only)');
} else {
  const [cmsRoot, cmsRooms, cmsCat] = await Promise.all([
    safeFetch(`${cmsUrl}/`),
    safeFetch(`${cmsUrl}/phong`),
    safeFetch(`${cmsUrl}/api/lom/catalog`),
  ]);
  const cmsIssues = [];
  if (!cmsRoot.ok || cmsRoot.res.status !== 200) cmsIssues.push(`/ -> ${cmsRoot.ok ? cmsRoot.res.status : cmsRoot.error}`);
  if (!cmsRooms.ok || cmsRooms.res.status !== 200) cmsIssues.push(`/phong -> ${cmsRooms.ok ? cmsRooms.res.status : cmsRooms.error}`);
  if (!cmsCat.ok || cmsCat.res.status !== 200) {
    cmsIssues.push(`/api/lom/catalog -> ${cmsCat.ok ? cmsCat.res.status : cmsCat.error}`);
  } else {
    try {
      const cat = JSON.parse(cmsCat.text);
      if (cat?.sourceMode !== 'live') cmsIssues.push(`catalog sourceMode=${cat?.sourceMode}`);
    } catch {
      cmsIssues.push('catalog returned non-JSON');
    }
  }
  if (cmsIssues.length) {
    record(
      'CMS-LIVE-HEALTH',
      'P1',
      'FAIL',
      cmsIssues.join('; '),
      'Fix CMS_PROD_URL runtime env/secrets (LOM_API_BASE, CMS_DEMO_LOM_SNAPSHOT=false, Firebase config) and redeploy CMS.',
    );
  } else {
    record('CMS-LIVE-HEALTH', 'P1', 'PASS', '/, /phong, and /api/lom/catalog HTTP 200 (sourceMode=live)');
  }
}

// 8. Optional Read-Only Owner Smoke Check
if (ownerEmail && ownerPassword && supabaseKey) {
  const sb = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authErr } = await sb.auth.signInWithPassword({ email: ownerEmail, password: ownerPassword });
  if (authErr || !authData.user) {
    record('OWNER-SMOKE-READ', 'P0', 'FAIL', `Owner login failed: ${authErr?.message || 'no user'}`);
  } else if (authData.user.app_metadata?.must_change_password === true) {
    await sb.auth.signOut({ scope: 'local' });
    record('OWNER-SMOKE-READ', 'P0', 'FAIL', 'Pilot owner still has must_change_password=true');
  } else {
    const { data: orgs, error: orgErr } = await sb.from('organizations').select('id,code,name');
    const { data: locs, error: locErr } = await sb.from('locations').select('id,code,name,public_bookable');
    await sb.auth.signOut({ scope: 'local' });
    if (orgErr || locErr) {
      record('OWNER-SMOKE-READ', 'P0', 'FAIL', `Owner read failed: ${(orgErr || locErr)?.message}`);
    } else {
      record('OWNER-SMOKE-READ', 'P0', 'PASS', `Signed in, orgs=${orgs?.length ?? 0}, locations=${locs?.length ?? 0}`);
    }
  }
} else {
  record('OWNER-SMOKE-READ', 'INFO', 'SKIP', 'Provide LOM_PILOT_OWNER_EMAIL, LOM_PILOT_OWNER_PASSWORD, and LOM_SUPABASE_PUBLISHABLE_KEY to enable');
}

for (const r of results) {
  console.log(`[${r.status}] ${r.id} (${r.severity}): ${r.detail}${r.remediation && r.status !== 'PASS' && r.status !== 'SKIP' ? ` -> Action: ${r.remediation}` : ''}`);
}

const failed = results.filter((r) => r.status === 'FAIL');
const warned = results.filter((r) => r.status === 'WARN');
const passed = results.filter((r) => r.status === 'PASS');
const skipped = results.filter((r) => r.status === 'SKIP');

console.log('PILOT_GATE_SUMMARY', JSON.stringify({
  lomUrl,
  cmsUrl,
  supabaseUrl,
  passed: passed.length,
  failed: failed.length,
  warned: warned.length,
  skipped: skipped.length,
  verdict: failed.length === 0 ? 'GO_FOR_PILOT' : 'NO_GO',
}));

if (failed.length > 0) {
  process.exitCode = 1;
}
