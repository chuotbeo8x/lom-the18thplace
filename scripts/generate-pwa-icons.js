import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const SVG_PATH = path.join(PUBLIC_DIR, 'logo.svg');

const TARGETS = [
  { filename: 'pwa-192x192.png', size: 192, paddingPct: 12, background: '#f8fafc', omitBackground: false },
  { filename: 'pwa-512x512.png', size: 512, paddingPct: 12, background: '#f8fafc', omitBackground: false },
  { filename: 'apple-touch-icon.png', size: 180, paddingPct: 10, background: '#f8fafc', omitBackground: false },
  { filename: 'favicon.png', size: 64, paddingPct: 4, background: 'transparent', omitBackground: true },
];

async function generateIcons() {
  const rawSvg = fs.readFileSync(SVG_PATH, 'utf8');
  const cleanSvg = rawSvg.replace(/<\?xml[^>]*\?>\s*/i, '').trim();

  const browser = await chromium.launch();
  try {
    for (const target of TARGETS) {
      const context = await browser.newContext({
        viewport: { width: target.size, height: target.size },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();

      await page.setContent(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: ${target.background};
      }
      .wrap {
        box-sizing: border-box;
        width: 100vw;
        height: 100vh;
        padding: ${target.paddingPct}%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: ${target.background};
      }
      .wrap > svg {
        width: 100%;
        height: 100%;
        display: block;
      }
    </style>
  </head>
  <body>
    <div class="wrap">${cleanSvg}</div>
  </body>
</html>`);

      const outPath = path.join(PUBLIC_DIR, target.filename);
      await page.screenshot({
        path: outPath,
        type: 'png',
        omitBackground: target.omitBackground,
      });
      await context.close();
    }

    console.log('✅ PWA icons successfully generated in /public!');
  } finally {
    await browser.close();
  }
}

generateIcons().catch((err) => {
  console.error(err);
  process.exit(1);
});
