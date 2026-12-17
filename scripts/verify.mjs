import { chromium } from 'playwright';
import fs from 'node:fs';

const URL = process.env.GAME_URL || 'http://localhost:5174/';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));

await page.goto(URL, { waitUntil: 'domcontentloaded' });

// Wait for the game to initialize and assets to stream in
await page.waitForTimeout(9000);
await page.screenshot({ path: 'screenshots/01-street-level.png' });

// Show debug HUD for FPS / draw calls
await page.keyboard.press('Backquote');
await page.waitForTimeout(1500);

// Run forward + hold F to swing
await page.keyboard.down('w');
await page.waitForTimeout(1200);
await page.keyboard.down('f');
await page.waitForTimeout(2500);
await page.screenshot({ path: 'screenshots/02-mid-swing.png' });
await page.waitForTimeout(1500);
await page.screenshot({ path: 'screenshots/03-swing-arc.png' });
await page.keyboard.up('f');
await page.keyboard.up('w');

// Let the HUD debug panel settle and scrape its text
await page.waitForTimeout(1200);
const debugText = await page.evaluate(() => document.body.innerText);

fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync('screenshots/debug-hud.txt', debugText);

console.log('--- console/warnings/errors ---');
console.log(errors.slice(0, 40).join('\n') || '(none)');
console.log('--- HUD text (first 2000 chars) ---');
console.log(debugText.slice(0, 2000));

await browser.close();
