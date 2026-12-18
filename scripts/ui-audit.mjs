// UI/UX audit runner: screenshots + axe-core (WCAG 2.2 AA) + touch-target checks for
// every role × screen × viewport of the audit harness (audit/), with a frozen clock.
//
// Usage: node scripts/ui-audit.mjs [outputDir] [--check]   (default: ui-audit-output/)
// --check (used by CI) exits non-zero on any axe violation, runtime error, horizontal
// overflow or touch target under 24px on phone/tablet.
// Needs Playwright with Chromium available (e.g. `npx playwright install chromium`).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const args = process.argv.slice(2);
const check = args.includes('--check');
const out = resolve(args.find((arg) => !arg.startsWith('--')) ?? 'ui-audit-output');
const PORT = 4317;
const BASE = `http://127.0.0.1:${PORT}/audit/index.html`;
const FIXED_NOW = new Date('2026-11-06T09:30:00+07:00');

const VIEWPORTS = {
  // Small Android phones (360 wide) are the narrowest screens the staff use.
  phoneSmall: { width: 360, height: 740, isMobile: true, hasTouch: true },
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  desktop: { width: 1280, height: 800 },
  desktopLg: { width: 1920, height: 1080 },
  ultrawide: { width: 2560, height: 1440 },
};
const ROLES = ['owner', 'admin', 'location_manager', 'reception', 'housekeeping', 'maintenance', 'security', 'accountant', 'collaborator'];
const ULTRAWIDE_ROLES = new Set(['owner', 'accountant']);
const GLOBAL_TABS = ['today', 'locations', 'spaces', 'calendar', 'bookings', 'tasks', 'maintenance', 'assets', 'inventory', 'finance', 'people', 'activity'];
const LOCATION_TABS = ['loc_overview', 'loc_spaces', 'loc_calendar', 'loc_bookings', 'loc_tasks', 'loc_maintenance', 'loc_assets', 'loc_inventory', 'loc_finance', 'loc_people', 'loc_activity'];
const GATES = ['signed_out', 'password_change_required', 'no_access', 'needs_organization', 'loading', 'error'];
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function stopServer(server) {
  if (!server?.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.kill();
  }
}

async function startServer() {
  const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logTail = '';
  const appendLog = (chunk) => {
    logTail += chunk.toString();
    if (logTail.length > 8192) logTail = logTail.slice(-8192);
  };
  server.stdout?.on('data', appendLog);
  server.stderr?.on('data', appendLog);
  const getLogs = () => logTail.trim();
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) return { server, getLogs }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  stopServer(server);
  throw new Error(`audit harness did not start${getLogs() ? `\n${getLogs()}` : ''}`);
}

async function inspect(page, viewportName) {
  await page.addScriptTag({ content: axeSource });
  const axe = await page.evaluate(async (tags) => {
    const result = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
    return result.violations.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.length,
      samples: v.nodes.slice(0, 3).map((n) => ({ target: n.target.join(' '), summary: n.failureSummary?.split('\n').slice(0, 3).join(' ') })),
    }));
  }, AXE_TAGS);
  // WCAG 2.5.8 (AA) needs >= 24x24 CSS px; 44x44 is the practical goal for touch use.
  const targets = await page.evaluate(() => {
    const selector = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [tabindex]:not([tabindex="-1"])';
    const small = []; let under44 = 0; let total = 0;
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect(); const style = getComputedStyle(el);
      if (!r.width || !r.height || style.visibility === 'hidden' || style.display === 'none') continue;
      if (r.width <= 1 && r.height <= 1) continue; // visually hidden (sr-only) until focused, e.g. the skip link
      total++;
      if (r.width < 44 || r.height < 44) under44++;
      if (r.width < 24 || r.height < 24) {
        small.push({ tag: el.tagName.toLowerCase(), size: `${Math.round(r.width)}x${Math.round(r.height)}`,
          label: (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || '').trim().slice(0, 40) });
      }
    }
    return { total, under44, under24: small.length, small: small.slice(0, 8) };
  });
  const heading = await page.evaluate(() => document.querySelector('main h1, h1')?.textContent?.trim() ?? '');
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  return { axe, targets: (viewportName === 'phoneSmall' || viewportName === 'phone' || viewportName === 'tablet') ? targets : { ...targets, under44: null }, heading, overflowX };
}

async function main() {
  mkdirSync(out, { recursive: true });
  const { server, getLogs } = await startServer();
  const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
  const results = [];
  try {
    for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.isMobile, hasTouch: viewport.hasTouch, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const errors = [];
      const failedRequests = [];
      let page = null;
      const openPage = async () => {
        if (page) {
          await page.close().catch(() => {});
          page = null;
        }
        const nextPage = await context.newPage();
        await nextPage.clock.setFixedTime(FIXED_NOW);
        nextPage.on('pageerror', (e) => errors.push(e.message));
        nextPage.on('requestfailed', (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`));
        page = nextPage;
        return nextPage;
      };
      const visit = async (key, query) => {
        const targetUrl = `${BASE}?${new URLSearchParams(query)}`;
        let lastErr;
        for (let attempt = 1; attempt <= 2; attempt++) {
          errors.length = 0;
          failedRequests.length = 0;
          try {
            await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await page.waitForFunction(
              () => document.documentElement.dataset.auditReady === 'true' || document.documentElement.dataset.auditReady === 'error',
              undefined,
              { timeout: 30000 },
            );
            const status = await page.evaluate(() => ({
              ready: document.documentElement.dataset.auditReady,
              error: document.documentElement.dataset.auditError ?? '',
            }));
            if (status.ready !== 'true') {
              throw new Error(status.error || `auditReady=${status.ready}`);
            }
            lastErr = undefined;
            break;
          } catch (err) {
            lastErr = err;
            const message = err instanceof Error ? err.message : String(err);
            if (attempt === 1) {
              console.warn(`[ui-audit] retrying ${viewportName}/${key} after failure: ${message}${failedRequests.length ? `; failedRequests=${failedRequests.join(', ')}` : ''}`);
              await openPage();
            } else {
              const serverLogs = getLogs();
              throw new Error(
                `[ui-audit] failed ${viewportName}/${key}: ${message}`
                + `${errors.length ? `\npageErrors: ${errors.join(' | ')}` : ''}`
                + `${failedRequests.length ? `\nfailedRequests: ${failedRequests.join(' | ')}` : ''}`
                + `${serverLogs ? `\nviteLogs:\n${serverLogs}` : ''}`,
              );
            }
          }
        }
        if (lastErr) throw lastErr;
        await page.waitForTimeout(150);
        const file = join('screens', viewportName, `${key}.png`);
        mkdirSync(join(out, 'screens', viewportName), { recursive: true });
        await page.screenshot({ path: join(out, file), fullPage: true });
        const found = await inspect(page, viewportName);
        results.push({ viewport: viewportName, key, query, screenshot: file, errors: [...errors], ...found });
        process.stdout.write('.');
      };
      try {
        await openPage();
        for (const gate of GATES) await visit(`gate-${gate}`, { gate });
        for (const role of ROLES) {
          if ((viewportName === 'desktopLg' || viewportName === 'ultrawide') && !ULTRAWIDE_ROLES.has(role)) continue;
          await openPage();
          const seen = new Set();
          for (const tab of GLOBAL_TABS) {
            await visit(`${role}-${tab}`, { role, tab });
            const last = results.at(-1);
            if (seen.has(last.heading)) { last.duplicateOf = last.heading; } else seen.add(last.heading);
          }
          for (const tab of LOCATION_TABS) await visit(`${role}-l1-${tab}`, { role, tab, location: 'l1' });
        }
      } finally {
        if (page) {
          await page.close().catch(() => {});
          page = null;
        }
        await context.close();
      }
    }
  } finally {
    await browser.close();
    stopServer(server);
  }
  writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
  writeFileSync(join(out, 'summary.md'), summarize(results));
  process.stdout.write(`\n${results.length} screens → ${out}\n`);
  if (check) {
    const problems = gateProblems(results);
    if (problems.length) {
      console.error(`UI audit failed (${problems.length}):\n${problems.slice(0, 50).join('\n')}`);
      process.exitCode = 1;
    } else console.log('UI audit passed: no axe violations, runtime errors, overflow or undersized touch targets.');
  }
}

/** What fails the CI gate; summary.md has the detail. */
export function gateProblems(results) {
  const problems = [];
  for (const r of results) {
    const where = `${r.viewport}/${r.key}`;
    for (const v of r.axe) problems.push(`${where}: axe ${v.id} (${v.nodes}) ${v.samples[0]?.target ?? ''}`);
    for (const e of r.errors) problems.push(`${where}: runtime error ${e}`);
    if (r.overflowX) problems.push(`${where}: horizontal overflow`);
    if ((r.viewport === 'phone' || r.viewport === 'tablet') && r.targets?.under24) problems.push(`${where}: ${r.targets.under24} touch target(s) under 24px`);
  }
  return problems;
}

function summarize(results) {
  const rules = new Map();
  for (const r of results) for (const v of r.axe) {
    const entry = rules.get(v.id) ?? { ...v, screens: 0, nodes: 0, examples: [] };
    entry.screens++; entry.nodes += v.nodes;
    if (entry.examples.length < 4) entry.examples.push(`${r.viewport}/${r.key}: ${v.samples[0]?.target}`);
    rules.set(v.id, entry);
  }
  const order = { critical: 0, serious: 1, moderate: 2, minor: 3 };
  const lines = ['# UI audit — automated results', '', `Screens: ${results.length}`, '',
    '## axe-core (WCAG 2.2 AA)', '', '| Rule | Impact | Screens | Nodes | Help |', '|---|---|---|---|---|'];
  for (const v of [...rules.values()].sort((a, b) => order[a.impact] - order[b.impact] || b.screens - a.screens)) {
    lines.push(`| \`${v.id}\` | ${v.impact} | ${v.screens} | ${v.nodes} | ${v.help} |`);
  }
  lines.push('', '### Examples');
  for (const v of rules.values()) lines.push(`- \`${v.id}\`: ${v.examples.join('; ')}`);
  lines.push('', '## Touch targets (phone/tablet)', '', '| Screen | <24px (AA fail) | <44px | Interactive | Samples |', '|---|---|---|---|---|');
  for (const r of results.filter((x) => (x.viewport === 'phone' || x.viewport === 'tablet') && x.targets.under24)) {
    lines.push(`| ${r.viewport}/${r.key} | ${r.targets.under24} | ${r.targets.under44} | ${r.targets.total} | ${r.targets.small.map((s) => `${s.tag} ${s.size} "${s.label}"`).join('; ')} |`);
  }
  lines.push('', '## Horizontal overflow', '');
  for (const r of results.filter((x) => x.overflowX)) lines.push(`- ${r.viewport}/${r.key}`);
  lines.push('', '## Runtime errors', '');
  for (const r of results.filter((x) => x.errors.length)) lines.push(`- ${r.viewport}/${r.key}: ${r.errors.join(' | ')}`);
  return lines.join('\n') + '\n';
}

main().catch((error) => { console.error(error); process.exit(1); });
