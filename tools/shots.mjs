// Takes phone screenshots of every main screen, folded and unfolded, for a person or a reviewer to look at.
//   npm run shots                          all screens into shots/
//   npm run shots -- --only briefing,reaction
//   npm run shots -- --out shots/before    keep a set to compare with
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = arg('out', 'shots');
const only = arg('only', '').split(',').filter(Boolean);
const seed = arg('seed', '7');
const PORT = 4174;
const SIZES = { folded: { width: 390, height: 844 }, unfolded: { width: 760, height: 844 } };
const HEADS = { warned: 'The board warns you', probation: 'You are on probation', fired: 'The board fires you' };
mkdirSync(out, { recursive: true });
const scenes = !only.length || only.some((n) => n.startsWith('camp')) ? JSON.parse(spawnSync('npx', ['tsx', 'tools/campaign-scenes.ts'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }).stdout) : {};
// Careers far enough along to have skills, a perk to pick and a name.
const careers = !only.length || only.some((n) => n.startsWith('me')) ? JSON.parse(spawnSync('npx', ['tsx', 'tools/ceo-scenes.ts'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }).stdout) : {};
// A fading plan, a stock split, a sale at a gain and a high P/E.
const rare = !only.length || only.some((n) => n.startsWith('rare') || n.startsWith('rival')) ? JSON.parse(spawnSync('npx', ['tsx', 'tools/rare-scenes.ts'], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }).stdout) : {};

if (spawnSync('npx', ['vite', 'build'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) process.exit(1);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const url = `http://localhost:${PORT}/?seed=${seed}`;
for (let i = 0; ; i++) {
  if (server.exitCode !== null) throw new Error(`Port ${PORT} is busy: stop the other preview first.`);
  if (await fetch(url).then((r) => r.ok, () => false)) break;
  if (i > 50) throw new Error('The preview server did not start.');
  await new Promise((r) => setTimeout(r, 200));
}
const system = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: system, args: ['--no-sandbox'] }));

const errors = [];
const seen = new Set();
let taken = 0;
try {
  // Both sizes at once: they are separate pages on the same preview.
  await Promise.all(Object.entries(SIZES).map(async ([size, viewport]) => {
    let page = await browser.newPage({ viewport, deviceScaleFactor: 2, hasTouch: true });
    page.setDefaultTimeout(10_000);
    page.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
    // What the team can handle sits behind a fold on the briefing.
    const show = (x, what = '[data-testid=team-fold]') => x.evaluate((e, q) => { const f = e.parentElement.closest(q); if (f) f.open = true; }, what);
    const tap = async (id) => {
      const x = page.getByTestId(id).first();
      await show(x);
      await x.click();
    };
    const tab = (name) => page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name }).click();
    const snap = async (name, fullPage = true) => {
      seen.add(name);
      if (only.length && !only.includes(name) && !only.some((n) => n.endsWith('*') && name.startsWith(n.slice(0, -1)))) return;
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${out}/${name}-${size}.png`, fullPage });
      taken++;
    };
    const unfold = async (id) => {
      const f = page.getByTestId(id);
      if ((await f.count()) && (await f.getAttribute('open')) === null) {
        await show(f);
        await f.locator('> summary').click();
      }
    };
    const results = async (take, prefix = '') => {
      const s = take ? (n, full) => snap(prefix + n, full) : async () => {};
      await tap('close-quarter');
      if (take) {
        const slides = page.getByTestId('slide');
        for (let i = 0; i < (await slides.count()); i++) {
          await page.waitForTimeout(500);
          await s(`slide-${await slides.nth(i).getAttribute('data-id')}`, false);
          await tap('slide-next');
        }
        await tap('open-choices');
        await s('choices');
        await page.getByRole('button', { name: /back/i }).first().click();
      } else await tap('deck-skip');
      await s('reaction');
      await tap('next-quarter');
    };

    // Other games: a fresh page on another seed.
    const open = async (seed, begin = true) => {
      const p = await (await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true })).newPage();
      p.setDefaultTimeout(10_000);
      p.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
      await page.close();
      page = p;
      await page.goto(`http://localhost:${PORT}/?seed=${seed}`);
      if (!begin) return;
      await tap('start');
      await tap('who-operations');
      await tap('accept-job');
    };
    if (!only.length || only.some((n) => n.startsWith('fit-'))) {
      // Game 9 run as a low-cost producer: the pick, a tag on each kind of choice, the picture as it builds, and a change of mind.
      await open(9);
      await tap('year-card');
      await tap('strategy-lowCost');
      await snap('fit-year');
      await tap('year-done');
      await snap('fit-briefing');
      await tap('units-card');
      await snap('fit-units');
      await tap('review-done');
      await tap('capital-card');
      await snap('fit-capital');
      await page.getByRole('button', { name: /back/i }).first().click();
      await tap('strategy-card');
      await snap('fit-programs');
      await page.getByRole('button', { name: /back/i }).first().click();
      await tab('Team');
      for (const id of ['exec-card', 'president-card']) for (const b of await page.getByTestId(id).getByTestId('open-card').all()) if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
      await snap('fit-team');
      await tab('Briefing');
      for (let q = 0; q < 3; q++) await results(false);
      await results(true, 'fit-');
      await tab('Company');
      await unfold('plan-pieces');
      await snap('fit-company');
      await tab('Briefing');
      await tap('year-card');
      await tap('strategy-innovation');
      await snap('fit-switch');
    } else seen.add('fit-');
    if (only.length && only.every((n) => n.startsWith('fit-'))) return;
    // A phone that has never played.
    await open(Number(seed), false);
    await page.goto(url);
    await snap('start');
    await tap('start');
    await snap('who');
    await tap('who-operations');
    await snap('offer');
    await tap('reroll');
    await snap('offer-another');
    await page.goto(url);
    await tap('start');
    await tap('who-operations');
    await tap('accept-job');
    await snap('first-briefing');
    await tap('units-card');
    await snap('units');
    await tap('review-done');
    await tap('year-card');
    await snap('year');
    await tap('year-done');
    // The year's bets on end markets, and a leader with a rating and a trait tapped open.
    await tap('markets-card');
    await snap('markets');
    await tap('bets-lock');
    await tab('Team');
    await snap('roster');
    for (const [id, i] of [['president-card', 0], ['bench-card', 0], ['bench-card', 1]]) await page.getByTestId(id).nth(i).getByTestId('open-card').click();
    await tap('skills-toggle');
    await page.locator('[data-testid="president-card"] [data-rating="leadership"]').first().click();
    await tap('trait');
    await tap('promote');
    await page.getByTestId('bench-card').nth(0).getByTestId('coach').click();
    await page.getByTestId('bench-card').nth(1).getByTestId('coach').click();
    await snap('leaders');
    await tab('Briefing');
    // The year's capital plan: the CFO's draft, a stock sale to fund deals, and a year that goes too far.
    const more = (id, n, less = false) => (async () => { const b = page.getByTestId(id).locator('.seg').nth(less ? 0 : 1); for (let i = 0; i < n && (await b.isEnabled()); i++) await b.click(); })();
    await tap('capital-card');
    await snap('capital');
    await tap('ask-open');
    await snap('board-ask');
    await tap('ask-send');
    await snap('board-answer');
    await more('cap-deals', 8);
    await more('cap-equity', 8);
    await snap('capital-raise');
    await tap('capital-default');
    await page.getByTestId('cap-rating').getByRole('button', { name: 'No promise' }).click();
    await more('cap-debt', 16);
    await more('cap-buyback', 12);
    await more('cap-dividend', 1, true);
    await snap('capital-stretch');
    await page.getByRole('button', { name: /back/i }).first().click();
    let bought = false;
    for (let q = 0; q < 4; q++) {
      if (q === 1) {
        await unfold('capital-fold');
        await snap('check-briefing');
        await tap('capital-open');
        if (await page.getByTestId('flex-buyback').isEnabled().catch(() => false)) await tap('flex-buyback');
        await tap('check-double');
        await snap('capital-check');
        await tap('capital-done');
      }
      // The first company for sale: the briefing with it, the deal, and the news the quarter after.
      const first = !bought && (await page.getByTestId('deal-card').count()) > 0;
      if (first) {
        bought = true;
        await snap('deal-briefing');
        await tap('deal-card');
        await snap('deal');
        await tap('bid-pass');
        await snap('deal-pass');
        await tap('bid-top');
        await tap('deal-done');
      }
      await results(false);
      if (first) await snap('deal-done');
    }
    // Year 2, Q1: Investor Day.
    await snap('day-briefing');
    // A year on: who grew, the bench, and a move up lined up.
    await tab('Team');
    await page.getByTestId('bench-card').first().getByTestId('open-card').click();
    await page.getByTestId('bench-card').first().getByTestId('skills-toggle').click();
    await page.getByTestId('bench-move').first().getByRole('button').first().click();
    await tap('confirm-moves');
    await snap('leaders-year2');
    await page.locator('[data-testid=exec-card][data-role=coo]').getByTestId('open-card').click();
    await page.locator('[data-testid=exec-card][data-role=coo]').getByTestId('replace').click();
    await snap('hire-coo');
    await page.getByRole('button', { name: /back/i }).first().click();
    await tab('Briefing');
    await show(page.getByTestId('plan-quiet').or(page.getByTestId('plan-card')).first(), 'details');
    await page.getByTestId('plan-quiet').or(page.getByTestId('plan-card')).first().click();
    await snap('people-plan');
    await page.getByRole('button', { name: /back/i }).first().click();
    await tap('units-card');
    const consumer = page.locator('[data-testid="review-unit"][data-unit="consumer"]');
    await consumer.getByTestId('posture-exit').click();
    await snap('exit');
    for (const r of ['sell', 'spin', 'ipo']) {
      await consumer.getByTestId(`exit-${r}`).click();
      await snap(`exit-${r}`);
    }
    await consumer.getByTestId('posture-maintain').click();
    await tap('review-done');
    await tap('day-card');
    await page.getByTestId('day-margin-base').click();
    await page.getByTestId('day-fcf-conservative').click();
    await page.getByTestId('day-roic-stretch').click();
    await snap('investor-day');
    await tap('day-done');
    if (await page.getByTestId('year-card').count()) {
      await tap('year-card');
      await snap('year2');
      await tap('year-done');
    }
    await results(false); // Year 2, Q2: a game with some history
    await snap('briefing');
    for (const [name, label] of [['chart-return', 'Total return'], ['chart-cap', 'Market cap']]) {
      await page.getByRole('group', { name: 'Chart shows' }).getByRole('button', { name: label }).click();
      await snap(name);
    }
    await unfold('markets-fold');
    await tap('markets-open');
    await snap('markets-year2');
    await page.getByRole('button', { name: /back/i }).first().click();
    await tap('decision-card');
    await snap('decision');
    await page.locator('.seg').last().click();
    await snap('decision-keep');
    await page.getByRole('button', { name: /back/i }).first().click();
    await unfold('team-fold');
    await page.getByTestId('decision-card').filter({ hasText: 'of bonds come due' }).click(); // the first bond, always Y2 Q2
    await snap('bond');
    await page.getByRole('button', { name: /back/i }).first().click();
    await tap('strategy-card');
    await snap('strategy');
    await page.getByRole('button', { name: /back/i }).first().click();
    for (const t of ['Decisions', 'Company', 'Street', 'Team']) {
      await tab(t);
      await snap(t.toLowerCase());
      if (t === 'Company') {
        await tap('costs-link');
        await snap('costs');
        for (const [id, against] of [['sga', 'year'], ['interest', 'quarter'], ['cogs', 'rivals']]) {
          await tap(`against-${against}`);
          if ((await page.getByTestId(`line-${id}`).getAttribute('aria-expanded')) !== 'true') await tap(`line-${id}`);
          await snap(`costs-${id}`);
        }
        await page.getByRole('button', { name: /back/i }).first().click();
      }
      if (t !== 'Street') continue;
      await page.getByRole('group', { name: 'Rank over' }).getByRole('button').first().click();
      await unfold('cap-fold');
      await page.getByTestId('cap-why-row').nth(1).click();
      await snap('street-year');
    }
    await tab('Briefing');
    await tap('saved-at');
    await tap('slot-save');
    await page.getByTestId('slot-yes').click();
    await tap('slot-over');
    await snap('saves');
    await page.getByRole('button', { name: /back/i }).first().click();
    await results(true);
    if (!only.length || only.some((n) => n === 'review' || n.startsWith('sold-'))) {
      // Sell Consumer in Year 3, then play on without it to the end.
      const stay = async () => {
        // Another company can call at a year-end. Turn it down.
        await page.getByTestId('quarter-label').or(page.getByTestId('stay')).first().waitFor();
        if (await page.getByTestId('stay').count()) await tap('stay');
      };
      for (let q = 6; q < 8; q++) { await results(false); await stay(); }
      await tap('units-card');
      await consumer.getByTestId('posture-exit').click();
      await consumer.getByTestId('exit-sell').click();
      await tap('review-done');
      await results(true, 'sold-');
      await snap('sold-briefing');
      await tab('Company');
      await snap('sold-company');
      await tab('Briefing');
      // On to the first contract's end: the board, and the full review of the job behind it.
      for (let q = 9; q < 16; q++) {
        await results(false);
        if (q < 15) await stay();
      }
      await tap('job-review');
      await snap('review');
      await tap('review-back');
    } else for (const n of ['review', 'sold-briefing']) seen.add(n);
    const openIf = async (id) => {
      const b = page.getByTestId(id).first().getByTestId('open-card');
      if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
    };
    if (!only.length || only.some((n) => /^(career|board|president|raid|newjob|warned|probation)/.test(n))) {
      // A career that moves at every offer (game 12), and one that gets fired (game 22).
      await open(12);
      await tab('Team');
      await openIf('president-card');
      await tap('replace-president');
      await snap('president-hire');
      await page.getByRole('button', { name: /back/i }).first().click();
      await openIf('exec-card');
      await page.getByTestId('replace').first().click();
      await snap('exec-hire');
      await page.getByRole('button', { name: /back/i }).first().click();
      await openIf('president-card');
      await tap('replace-president');
      await page.getByTestId('hire-president').first().click();
      await snap('president-team');
      await tab('Briefing');
      await tap('career-link');
      await snap('career');
      await tap('part-board');
      await snap('career-board');
      await page.getByRole('button', { name: /back/i }).first().click();
      let raid = false;
      let moved = false;
      while (!(await page.getByTestId('career-score').count())) {
        await unfold('team-fold');
        const card = page.getByTestId('decision-card').filter({ hasText: 'An offer is out to' });
        if (!raid && (await card.count())) {
          raid = true;
          await card.first().click();
          await snap('raid');
          await page.getByRole('button', { name: /back/i }).first().click();
        }
        await results(false);
        if (!(await page.getByTestId('board-verdict').count())) continue;
        const offer = (await page.getByTestId('take-job').count()) > 0;
        await snap((await page.getByTestId('retire').count()) ? 'board-contract' : 'board-call');
        if (!offer) {
          await tap('stay');
          continue;
        }
        await tap('take-job');
        await tap('take-job');
        if (moved) continue;
        moved = true;
        await snap('newjob');
        for (const t of ['Company', 'Team']) {
          await tab(t);
          await snap(`newjob-${t.toLowerCase()}`);
        }
        await tab('Briefing');
      }
      await snap('career-end');
      // Game 17 on autopilot: a warning, probation, and the sack, with each briefing after it.
      await open(17);
      const met = new Set();
      while (!met.has('fired')) {
        if (await page.getByTestId('career-score').count()) throw new Error('Game 17 no longer gets fired: pick another seed.');
        await tap('close-quarter');
        await tap('deck-skip');
        const head = await page.getByTestId('board-head').textContent();
        const now = Object.keys(HEADS).find((k) => head === HEADS[k] && !met.has(k));
        if (now) await snap(`board-${now}`);
        await tap('next-quarter');
        if (now && !met.has(now) && now !== 'fired') await snap(`${now}-briefing`);
        if (now) met.add(now);
        if (now === 'fired') await snap('board-out');
        else if (await page.getByTestId('stay').count()) await tap('stay');
      }
    } else seen.add('career');
    if (!only.length || only.some((n) => ['biased-decision', 'early-warning'].includes(n))) {
      // Game 1: a forecast from someone whose traits bend it, then trouble someone brought you early.
      await open(1);
      await results(false);
      await unfold('team-fold');
      await page.getByTestId('decision-card').nth(1).click();
      await snap('biased-decision');
      await page.getByRole('button', { name: /back/i }).first().click();
      await results(false);
      // Its row may show the team's pick instead of the warning, so open the cards until one is it.
      await unfold('team-fold');
      const cards = page.getByTestId('decision-card');
      for (let i = 0; i < (await cards.count()); i++) {
        await cards.nth(i).click();
        if (await page.getByText('asked for ten minutes').count()) break;
        await page.getByRole('button', { name: /back/i }).first().click();
      }
      if (!(await page.getByText('asked for ten minutes').count())) throw new Error('Game 1 no longer brings an early warning in Q3: pick another seed.');
      await snap('early-warning');
    } else seen.add('biased-decision').add('early-warning');
    if (!only.length || only.some((n) => n.startsWith('venture'))) {
      // Its own games: a venture that works, launched as a unit (game 8), then one that fails (game 3).
      const begin = async (seed) => {
        await open(seed);
        await tap('strategy-card');
        await page.getByTestId('venture-idea').first().locator('> summary').click();
      };
      await begin(8);
      await snap('venture-ideas');
      await tap('start-venture');
      await snap('venture-running');
      await page.getByRole('button', { name: /back/i }).first().click();
      for (let q = 0; q < 2; q++) await results(false);
      // The quarter before its trial: the choice, each way, and left as planned.
      await snap('venture-trial-briefing');
      await tap('trial-card');
      await snap('venture-trial');
      await tap('trial-early');
      await snap('venture-trial-early');
      await tap('trial-late');
      await snap('venture-trial-late');
      await page.getByRole('button', { name: /back/i }).first().click();
      for (let q = 2; q < 6; q++) await results(false);
      await snap('venture-briefing');
      await tap('launch-card');
      await snap('venture-launch');
      await tap('launch-license');
      await snap('venture-license');
      await tap('launch-own');
      await tap('launch-done');
      await results(true, 'venture-');
      for (let q = 7; q < 8; q++) await results(false);
      await tap('units-card');
      await snap('venture-units');
      await tap('review-done');
      await begin(3);
      await tap('start-venture');
      await page.getByRole('button', { name: /back/i }).first().click();
      for (let q = 0; q < 3; q++) await results(false);
      await results(true, 'venture-failed-');
      await snap('venture-failed-briefing');
    } else seen.add('venture-ideas');
    if (!only.length || only.some((n) => n.startsWith('move'))) {
      // Promote a president, fill the job they leave, and move someone up from the bench.
      await open(7);
      await tab('Team');
      await openIf('president-card');
      await tap('promote');
      await page.getByTestId('promote-seats').getByRole('button', { name: /^COO/ }).click();
      await snap('move-pick');
      await tap('hr-pick');
      await snap('move-confirm');
      await tap('confirm-moves');
      await snap('move-team');
      await tap('cancel-chain');
      await openIf('bench-card');
      await page.getByTestId('bench-card').first().scrollIntoViewIfNeeded();
      await snap('move-bench', false);
      await tap('run-unit');
      await snap('move-bench-confirm');
    } else seen.add('move-');
    if (!only.length || only.some((n) => n.startsWith('small'))) {
      // A small company, where the amounts are in tenths of a million.
      await open(3, false);
      await tap('start');
      await tap('who-operations');
      await page.getByTestId('size-small').click();
      await tap('accept-job');
      await snap('small-briefing');
      await tap('strategy-card');
      await snap('small-programs');
      await page.getByRole('button', { name: /back/i }).first().click();
      for (let q = 0; q < 3; q++) await results(false);
      await results(true, 'small-');
      await tab('Company');
      await snap('small-company');
      await tap('costs-link');
      await snap('small-costs');
      await page.getByRole('button', { name: /back/i }).first().click();
      await tab('Team');
      await snap('small-team');
    } else seen.add('small-');
    // A save put where the game looks for its own, and opened.
    const load = async (name, from = scenes) => {
      const p = await (await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true })).newPage();
      p.setDefaultTimeout(10_000);
      p.on('pageerror', (e) => errors.push(`${size}: ${e.message}`));
      await page.close();
      page = p;
      await page.goto(`http://localhost:${PORT}/icon.svg`);
      await page.evaluate((json) => new Promise((done, fail) => {
        const r = indexedDB.open('the-street', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('saves');
        r.onerror = () => fail(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(json, 'current');
          tx.oncomplete = () => (r.result.close(), done());
        };
      }), from[name]);
      await page.goto(`http://localhost:${PORT}/`);
      await tap(JSON.parse(from[name]).phase === 'ended' ? 'career-score' : 'continue');
    };
    if (!only.length || only.some((n) => n.startsWith('rare'))) {
      await load('fading', rare);
      await tab('Company');
      await snap('rare-fading');
      await load('split', rare);
      await snap('rare-split-offer');
      await tap('split-yes');
      await snap('rare-split-done');
      for (const t of ['Company', 'Street']) {
        await tab(t);
        await snap(`rare-split-${t.toLowerCase()}`);
      }
      await load('dear', rare);
      await tab('Street');
      await snap('rare-high-pe');
      await load('sale', rare);
      await tab('Company');
      await tap('costs-link');
      for (const against of ['quarter', 'rivals']) {
        await tap(`against-${against}`);
        if ((await page.getByTestId('line-gain').getAttribute('aria-expanded')) !== 'true') await tap('line-gain');
        await snap(`rare-sale-${against}`);
      }
      // How buybacks drive EPS: the plan, with cash and with debt at a dear price, the slides, the chart and the Street tab.
      for (const name of ['buyback', 'buybackDebt']) {
        await load(name, rare);
        await tap('capital-card');
        await page.getByTestId('cap-buyback').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 90));
        await snap(`rare-${name}-plan`, false);
      }
      await page.getByRole('button', { name: /back/i }).first().click();
      await tab('Street');
      await snap('rare-buyback-street');
      await page.getByTestId('share-count').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 90));
      await snap('rare-buyback-shares', false);
      await tab('Company');
      await tap('bridges-link');
      await snap('rare-buyback-bridge');
      await load('buybackDeck', rare);
      const slides = page.getByTestId('slide');
      await slides.first().waitFor();
      // The cash slide isn't in the short deck.
      if (await page.getByTestId('all-slides').count()) await tap('all-slides');
      for (let i = 0; i < (await slides.count()); i++) {
        const id = await slides.nth(i).getAttribute('data-id');
        await page.waitForTimeout(600);
        if (id === 'earnings' || id === 'cash') await snap(`rare-buyback-slide-${id}`, false);
        await tap('slide-next');
      }
    } else seen.add('rare-');
    if (!only.length || only.some((n) => n.startsWith('rare') || n.startsWith('rival'))) {
      // A rival's move: the warning, the page, the card it lands as, and a partner at the door.
      await load('rivalHint', rare);
      await snap('rivals-hint');
      await tab('Street');
      await tap('rivals-open');
      await snap('rivals-page');
      await load('rivalGrudge', rare);
      await tab('Street');
      await tap('rivals-open');
      await snap('rivals-history');
      for (const [name, kind] of [['rivalCard', 'rival-card'], ['rivalPartner', 'rival-partner']]) {
        await load(name, rare);
        await unfold('team-fold');
        await page.locator('[data-testid="decision-card"]').last().click();
        await snap(kind);
        await page.locator('.seg').nth(2).click();
        await snap(`${kind}-other`);
      }
    } else seen.add('rival');
    if (!only.length || only.some((n) => n.startsWith('me'))) {
      // You: a perk to pick, the page after a long career and after a bad one, and the end.
      await load('perk', careers);
      await snap('me-briefing');
      await tap('year-card');
      await snap('me-perk');
      await page.getByTestId('perk').first().click();
      await snap('me-perk-picked');
      await tap('year-done');
      await results(false);
      await load('late', careers);
      await tap('career-link');
      await snap('me-late');
      for (const id of ['ops', 'ir', 'growth', 'people']) await unfold(`raised-${id}`);
      await snap('me-late-why');
      await load('bad', careers);
      await tap('career-link');
      await snap('me-bad');
      await load('end', careers);
      await snap('me-end');
    } else seen.add('me-');
    if (!only.length || only.some((n) => n.startsWith('camp'))) {
      // An activist and a bid at each step, from saved games that careful careers reached.
      for (const name of ['letter', 'press', 'vote', 'again', 'offer', 'final']) {
        await load(name);
        if (name === 'letter' || name === 'offer') await snap(`camp-${name}-briefing`);
        await unfold('team-fold');
        await page.getByTestId('decision-card').first().click();
        await snap(`camp-${name}`);
        if (name !== 'letter' && name !== 'offer') continue;
        await page.locator('.seg').nth(1).click();
        await unfold('holders-fold');
        await snap(`camp-${name}-other`);
      }
      await load('lenders');
      await snap('camp-lenders-briefing');
      await page.locator('[data-testid="decision-card"]').filter({ hasText: /lenders/i }).first().click();
      await snap('camp-lenders');
      await page.locator('.seg').nth(1).click();
      await snap('camp-lenders-other');
      await load('day');
      await tap('day-card');
      await snap('camp-day');
      await load('letter');
      await tab('Street');
      await unfold('exposed-fold');
      await snap('camp-exposed');
      await load('promise');
      await snap('camp-promise');
      for (const name of ['voted', 'refused', 'sold']) {
        await load(name);
        await page.locator('[data-testid="slide"][data-id="campaign"]').scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
        await snap(`camp-${name}-slide`, false);
        await tap('deck-skip');
        await snap(`camp-${name}-reaction`);
        await tap('next-quarter');
        await snap(`camp-${name}-next`);
      }
    } else seen.add('camp-letter');
    await page.close();
  }));
} finally {
  await browser.close();
  server.kill();
}
const unknown = only.filter((n) => !n.endsWith('*') && !seen.has(n));
if (unknown.length) console.error(`No screen called: ${unknown.join(', ')}. Screens: ${[...seen].join(', ')}`);
if (errors.length) console.error(`Page errors:\n${errors.join('\n')}`);
console.log(`${taken} screenshots in ${out}/ (${taken ? [...seen].filter((n) => !only.length || only.includes(n)).join(', ') : 'none'})`);
process.exit(errors.length || unknown.length ? 1 : 0);
