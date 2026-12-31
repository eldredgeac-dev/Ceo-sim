// Screenshots of the earnings slides, the page after them and the main tabs, folded and unfolded, from saved games:
//   node tools/deck-shots.mjs <out folder> <save.json> [<save.json> ...]
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

const [out, ...saves] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
if (spawnSync('npx', ['vite', 'build'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) process.exit(1);
const PORT = Number(process.env.PORT ?? 4175);
const deckOnly = process.env.DECK_ONLY === "1";
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const url = `http://localhost:${PORT}/`;
for (let i = 0; i < 50 && !(await fetch(url).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));
const browser = await chromium.launch();
try {
  await Promise.all(
    saves.flatMap((file) =>
      [['folded', 390, 844], ['unfolded', 760, 844], ['short', 390, 664]].filter(([s]) => !process.env.SIZES || process.env.SIZES.includes(s)).map(async ([size, width, height]) => {
        const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true })).newPage();
        page.on('pageerror', (e) => console.error(e.message));
        await page.addInitScript((save) => (window.claude = { hot: { data: { save } } }), readFileSync(file, 'utf8'));
        await page.goto(url);
        await page.getByRole('button', { name: /continue/i }).first().click();
        const slides = page.getByTestId('slide');
        for (let i = 0; i < (await slides.count()); i++) {
          await page.waitForTimeout(1600);
          const id = await slides.nth(i).getAttribute('data-id');
          const over = await slides.nth(i).evaluate((e) => [e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth]);
          console.log(basename(file, '.json'), size, id, `needs ${over[0]}px more height, ${over[1]}px more width`);
          if (size !== 'short') await page.screenshot({ path: `${out}/${basename(file, '.json')}-${i + 1}-${id}-${size}.png` });
          await page.getByTestId('slide-next').click();
        }
        if (size === "short" || deckOnly) return;
        const snap = async (name) => {
          await page.waitForTimeout(250);
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          if (wide > 0) console.log(basename(file, '.json'), size, name, `is ${wide}px too wide`);
          await page.screenshot({ path: `${out}/${basename(file, '.json')}-${name}-${size}.png`, fullPage: true });
        };
        const back = () => page.getByRole('button', { name: /back/i }).first().click();
        await snap('reaction');
        await page.getByTestId('open-choices').click();
        await snap('choices');
        await back();
        await page.getByTestId('next-quarter').click();
        if (await page.getByTestId('stay').count()) await page.getByTestId('stay').click();
        await snap('briefing');
        await page.getByTestId('strategy-card').click();
        await snap('strategy');
        await back();
        for (const t of ['Decisions', 'Company', 'Street', 'Team']) {
          await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: t }).click();
          await snap(t.toLowerCase());
        }
      }),
    ),
  );
} finally {
  await browser.close();
  server.kill();
}
