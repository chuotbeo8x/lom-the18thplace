// Role task walkthroughs on the audit harness: performs each step like a user and saves
// a viewport screenshot per step (not full page), plus step notes, for heuristic review.
// Usage: node scripts/ui-walkthrough.mjs [outputDir] [--check]   (default: ui-audit-output/walkthroughs)
// --check (used by CI) exits non-zero if a step fails or a native browser dialog appears.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const check = args.includes('--check');
const out = resolve(args.find((arg) => !arg.startsWith('--')) ?? 'ui-audit-output/walkthroughs');
const PORT = 4318;
const BASE = `http://127.0.0.1:${PORT}/audit/index.html`;
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1280, height: 800 } };
const TABLET = { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true };

const button = (page, name) => page.getByRole('button', { name, exact: false }).first();

const FLOWS = [
  { id: 'H0-login', device: PHONE, query: { gate: 'signed_out' }, steps: [] },
  { id: 'H0-password-change', device: PHONE, query: { gate: 'password_change_required' }, steps: [] },
  { id: 'H1-housekeeping-start', device: PHONE, query: { role: 'housekeeping' }, steps: [
    ['scroll', async (p) => p.mouse.wheel(0, 700)],
  ] },
  { id: 'H2-housekeeping-task', device: PHONE, query: { role: 'housekeeping', tab: 'tasks' }, steps: [
    ['list view', async (p) => button(p, 'Danh sách').click()],
    ['kanban back', async (p) => button(p, 'Bảng Kanban').click()],
    // Completion stays disabled until the checklist is done, so finish the first card's list.
    ['tick checklist', async (p) => {
      for (let i = 0; i < 8 && !(await p.locator('button:has-text("Hoàn thành"):enabled').count()); i++) {
        await p.locator('input[type=checkbox]:not(:checked):enabled').first().check();
      }
    }],
    ['open complete', async (p) => p.locator('button:has-text("Hoàn thành"):enabled').first().click()],
    ['confirm complete', async (p) => button(p, 'Xác nhận hoàn thành').click()],
  ] },
  { id: 'H3-housekeeping-spaces', device: PHONE, query: { role: 'housekeeping', tab: 'loc_spaces', location: 'l1' }, steps: [
    ['scroll', async (p) => p.mouse.wheel(0, 600)],
  ] },
  { id: 'H4-housekeeping-inventory', device: PHONE, query: { role: 'housekeeping', tab: 'inventory' }, steps: [
    ['open consumption', async (p) => p.getByRole('button').filter({ hasText: /tiêu hao|Ghi nhận|Xuất/ }).first().click()],
  ] },
  { id: 'H5-housekeeping-issue', device: PHONE, query: { role: 'housekeeping', tab: 'maintenance' }, steps: [
    ['open report', async (p) => p.getByRole('button').filter({ hasText: /Báo|sự cố/ }).first().click()],
  ] },
  { id: 'H6-housekeeping-menu', device: PHONE, query: { role: 'housekeeping' }, steps: [
    ['open menu', async (p) => p.locator('[aria-controls="mobile-main-menu"]').click()],
  ] },
  { id: 'R1-reception-today', device: DESKTOP, query: { role: 'reception' }, steps: [
    ['check-in first arrival', async (p) => button(p, 'Nhận phòng').click()],
    ['after', async (p) => p.waitForTimeout(300)],
  ] },
  { id: 'R2-reception-new-booking', device: DESKTOP, query: { role: 'reception', tab: 'bookings' }, steps: [
    ['open create', async (p) => p.getByRole('button').filter({ hasText: /Tạo|Thêm|đặt/ }).first().click()],
    ['submit empty', async (p) => p.locator('form button[type=submit]').first().click()],
  ] },
  // Single-Location reception starts in its Location; check-out happens from Bookings.
  { id: 'R3-reception-checkout', device: DESKTOP, query: { role: 'reception', tab: 'bookings' }, steps: [
    ['check-out', async (p) => button(p, 'Trả phòng').click()],
    ['confirm checkout', async (p) => {
      const dialogConfirm = p.locator('[role=dialog] button:has-text("Xác nhận")');
      if (await dialogConfirm.count()) await dialogConfirm.first().click();
    }],
  ] },
  { id: 'R4-reception-bookings-list', device: DESKTOP, query: { role: 'reception', tab: 'bookings' }, steps: [
    ['search', async (p) => p.getByRole('textbox').first().fill('Nguyễn')],
    ['scroll table', async (p) => p.mouse.wheel(0, 500)],
  ] },
  { id: 'R5-reception-calendar', device: DESKTOP, query: { role: 'reception', tab: 'calendar' }, steps: [
    ['open booking', async (p) => p.locator('main button').filter({ hasText: /\w/ }).nth(3).click()],
  ] },
  { id: 'R6-reception-tablet-today', device: TABLET, query: { role: 'reception' }, steps: [] },
  { id: 'R7-reception-phone-bookings', device: PHONE, query: { role: 'reception', tab: 'bookings' }, steps: [
    ['scroll', async (p) => p.mouse.wheel(0, 700)],
  ] },
  { id: 'M1-manager-overview', device: DESKTOP, query: { role: 'location_manager', tab: 'loc_overview', location: 'l1' }, steps: [] },
  { id: 'O1-owner-people', device: DESKTOP, query: { role: 'owner', tab: 'people' }, steps: [
    ['open first person', async (p) => p.locator('main button').filter({ hasText: /Sửa|Chỉnh|Xem/ }).first().click()],
  ] },
  { id: 'F1-accountant-finance', device: DESKTOP, query: { role: 'accountant', tab: 'finance' }, steps: [
    ['open payment modal', async (p) => button(p, 'Ghi nhận thu / hoàn tiền').click()],
    ['close payment modal', async (p) => button(p, 'Hủy bỏ').click()],
    ['ledger tab', async (p) => p.getByRole('tab', { name: 'Sổ thu chi' }).click()],
    ['costs tab', async (p) => p.getByRole('tab', { name: 'Bảo trì & Tài sản' }).click()],
  ] },
  { id: 'P1-manager-pricing-rules', device: DESKTOP, query: { role: 'location_manager', tab: 'spaces' }, steps: [
    ['rate rules tab', async (p) => p.getByRole('tab', { name: 'Giá ngày lễ & Khuyến mãi' }).click()],
    ['open add rate rule', async (p) => button(p, 'Thêm quy tắc giá').click()],
    ['close add rate rule', async (p) => button(p, 'Hủy bỏ').click()],
  ] },
  { id: 'P2-manager-vouchers', device: DESKTOP, query: { role: 'location_manager', tab: 'spaces' }, steps: [
    ['vouchers tab', async (p) => p.getByRole('tab', { name: 'Mã giảm giá (Voucher)' }).click()],
    ['open add voucher', async (p) => button(p, 'Thêm voucher').click()],
    ['close add voucher', async (p) => button(p, 'Hủy bỏ').click()],
  ] },
  { id: 'R8-reception-booking-quote', device: DESKTOP, query: { role: 'reception', tab: 'bookings' }, steps: [
    ['open create', async (p) => button(p, 'Tạo đặt chỗ mới').click()],
    ['select space', async (p) => { const btn = p.locator('[role=dialog] button[aria-pressed]').first(); if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click(); }],
    ['enter voucher', async (p) => p.locator('#bookings-view-quote-voucher').fill('WELCOME10')],
    ['calculate quote', async (p) => button(p, 'Tính theo bảng giá').click()],
    ['verify breakdown', async (p) => p.getByText('Chi tiết tính giá tự động', { exact: false }).waitFor({ state: 'visible', timeout: 5000 })],
  ] },
  { id: 'H7-housekeeping-phone-quick-work', device: PHONE, query: { role: 'housekeeping' }, steps: [
    ['verify mobile bottom nav', async (p) => p.getByRole('navigation', { name: 'Điều hướng nhanh trên di động' }).waitFor({ state: 'visible', timeout: 5000 })],
    ['open inline task modal', async (p) => p.locator('[aria-labelledby="my-work-title"] ul button').first().click()],
    ['close inline task modal', async (p) => button(p, 'Hủy bỏ').click()],
    ['tap rooms bottom tab', async (p) => p.getByRole('navigation', { name: 'Điều hướng nhanh trên di động' }).getByRole('button', { name: 'Phòng' }).click()],
  ] },
  { id: 'R9-reception-phone-shift', device: PHONE, query: { role: 'reception', tab: 'loc_overview', location: 'l1' }, steps: [
    ['verify reception shift check-in reachable', async (p) => p.getByText('Ca lễ tân').waitFor({ state: 'visible', timeout: 5000 })],
    ['tap bookings bottom tab', async (p) => p.getByRole('navigation', { name: 'Điều hướng nhanh trên di động' }).getByRole('button', { name: 'Đặt chỗ' }).click()],
  ] },
];

function stopServer(server) {
  if (!server?.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.kill();
  }
}

async function main() {
  mkdirSync(out, { recursive: true });
  const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'pipe' });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 500)); }
  const browser = await chromium.launch();
  const notes = [];
  try {
    for (const flow of FLOWS) {
      const context = await browser.newContext({ ...flow.device, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-11-06T09:30:00+07:00'));
      const dialogs = [];
      page.on('dialog', async (d) => { dialogs.push(`${d.type()}: ${d.message()}`); await d.accept(); });
      await page.goto(`${BASE}?${new URLSearchParams(flow.query)}`);
      await page.waitForFunction(() => document.documentElement.dataset.auditReady === 'true');
      await page.waitForTimeout(200);
      const shot = async (name) => page.screenshot({ path: join(out, `${flow.id}--${name}.png`) });
      await shot('0-start');
      let i = 1;
      for (const [name, act] of flow.steps) {
        try { await act(page); await page.waitForTimeout(250); await shot(`${i}-${name.replace(/\s+/g, '-')}`); notes.push(`${flow.id} / ${name}: ok`); }
        catch (e) { notes.push(`${flow.id} / ${name}: FAILED ${String(e.message).split('\n')[0]}`); }
        i++;
      }
      if (dialogs.length) notes.push(`${flow.id} native dialogs: ${dialogs.join(' | ')}`);
      await context.close();
    }
  } finally { await browser.close(); stopServer(server); }
  writeFileSync(join(out, 'notes.txt'), notes.join('\n') + '\n');
  console.log(notes.join('\n'));
  const problems = notes.filter((note) => note.includes(': FAILED') || note.includes(' native dialogs: '));
  if (check && problems.length) {
    console.error(`Walkthrough failed (${problems.length}):\n${problems.join('\n')}`);
    process.exitCode = 1;
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
