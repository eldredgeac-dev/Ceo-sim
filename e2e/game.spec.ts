import { expect, test, type Page } from '@playwright/test';

/** Games on autopilot that end with a renewal every time, and with the sack. */
const KEPT_SEED = 46;
const FIRED_SEED = 17;

/** What the team can handle waits behind one tap on the briefing. */
const openTeam = async (page: Page) => {
  const fold = page.getByTestId('team-fold');
  if ((await fold.count()) && !(await fold.evaluate((e) => (e as HTMLDetailsElement).open))) await fold.locator('> summary').click();
};

const start = async (page: Page, seed = 7) => {
  await page.goto(`/?seed=${seed}`);
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await page.getByTestId('accept-job').click();
  await expect(page.getByTestId('quarter-label')).toBeVisible();
  await openTeam(page);
};

/** Past the slides, straight to how the stock, the analysts and the board took the quarter. */
const throughCall = async (page: Page) => {
  await page.getByTestId('deck-skip').click();
  await expect(page.getByTestId('price-split')).toBeVisible();
};

/** From there to whatever is next. */
const toNext = async (page: Page) => {
  await page.getByTestId('next-quarter').click();
  await expect(page.getByTestId('quarter-label').or(page.getByTestId('board-verdict')).or(page.getByTestId('career-score')).first()).toBeVisible();
  await openTeam(page);
};

/** Open everything that waits behind a tap, so a test can read all of a screen. */
const openAll = async (page: Page) => {
  const folds = page.locator('details:not([open]) > summary:visible');
  while (await folds.count()) await folds.first().click();
};

/** The strategy menu shows the three best of each kind; the rest are a tap away. */
const openPrograms = async (page: Page) => {
  for (const m of await page.getByTestId('menu-more').all()) await m.locator('> summary').click();
};

/** From the reaction page to what each choice did. */
const toChoices = async (page: Page) => {
  await page.getByTestId('open-choices').click();
  await expect(page.getByTestId('recap-item').first()).toBeVisible();
  await openAll(page);
};

/** Close the quarter on autopilot and go through the results. */
const playQuarter = async (page: Page) => {
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await toNext(page);
};

/** Pick an answer on an open decision card, then confirm with its one button. */
const answer = async (page: Page, label: string | RegExp) => {
  await page.locator('.seg').filter({ hasText: label }).click();
  await page.getByTestId('commit').click();
};

/** In Y1 Q2, keep the R&D bet yourself: on autopilot, many execs trim it. */
const keepTheBet = async (page: Page) => {
  await page.getByTestId('decision-card').filter({ hasText: 'The R&D you inherited' }).click();
  await answer(page, 'Keep the bet');
};

/** The briefing shows three news lines; the rest are behind "more". */
const allNews = async (page: Page) => {
  const more = page.getByTestId('news-more');
  if ((await more.count()) > 0) await more.click();
};

/** The phase of the saved game in IndexedDB (saves are async; wait for one to land before reloading). */
const savedPhase = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const req = indexedDB.open('the-street', 1);
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('saves', 'readonly').objectStore('saves').get('current');
          get.onsuccess = () => {
            db.close();
            resolve(get.result ? (JSON.parse(get.result as string) as { phase: string }).phase : null);
          };
          get.onerror = () => resolve(null);
        };
      }),
  );

const noSideways = async (page: Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
};

/** How many closes the stock's line runs through. */
const points = async (page: Page) => (await page.getByTestId('price-chart').locator('[data-line="stock"]').getAttribute('points'))!.split(' ').length;

test('briefing shows the price, chart, Street view and the slots: strategy plus 1 decision card in Q1, 2 after', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('img', { name: 'Lakemont Products' })).toBeVisible();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
  await expect(page.getByTestId('share-price')).toHaveText(/^\$\d+\.\d{2}$/);
  const chart = page.getByTestId('price-chart');
  await expect(chart).toBeVisible();
  await expect(chart.locator('polyline')).toHaveCount(2);
  expect(await points(page)).toBeGreaterThanOrEqual(25);
  await expect(chart.locator('[data-earnings]').first()).toBeAttached();
  await expect(page.getByTestId('street-eps')).toHaveText(/^\$\d+\.\d{2}$/);
  await expect(page.getByTestId('strategy-card')).toBeVisible();
  // Year 1, Q1 has the unit review too, so it deals one card. The people plan runs quietly: nothing needs you.
  await expect(page.getByTestId('units-card')).toBeVisible();
  await expect(page.getByTestId('plan-card')).toHaveCount(0);
  await expect(page.getByTestId('plan-quiet')).toContainText('runs this year unless you change it');
  await expect(page.getByTestId('decision-card')).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button')).toHaveCount(5);
  await noSideways(page);
  await playQuarter(page);
  await expect(page.getByTestId('units-card')).toHaveCount(0);
  await expect(page.getByTestId('plan-quiet')).toHaveCount(0);
  await expect(page.getByTestId('decision-card')).toHaveCount(2);
});

test('a new game opens with who you are, what is wrong and how you win, once', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('welcome')).toContainText('To win:');
  await expect(page.getByTestId('year-card')).toContainText('Start here');
  await expect(page.getByText('Start here')).toHaveCount(1);
  await noSideways(page);
  await playQuarter(page);
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  await expect(page.getByText('Start here')).toHaveCount(0);
});

test('the news is 3 lines with "more", and the decisions sit right under it, above the price', async ({ page }) => {
  await start(page);
  const top = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y;
  await expect(page.locator('.news-row')).toHaveCount(3);
  await expect(page.getByTestId('news-more')).toHaveCount(0);
  expect(await top(page.getByTestId('year-card'))).toBeLessThan(600); // on the first screen
  expect(await top(page.getByTestId('units-card'))).toBeLessThan(700);
  expect(await top(page.getByTestId('decision-card').first())).toBeLessThan(await top(page.getByTestId('share-price')));
  await playQuarter(page); // Q2 adds the R&D opening line
  await expect(page.locator('.news-row')).toHaveCount(3);
  const more = page.getByTestId('news-more');
  await expect(more).toHaveText(/^\d+ more$/);
  expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await more.click();
  expect(await page.locator('.news-row').count()).toBeGreaterThan(3);
  await more.click();
  await expect(page.locator('.news-row')).toHaveCount(3);
  await noSideways(page);
});

test('the Y1 Q2 briefing opens on the R&D you inherited, and the scoreboard names the call', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('opening-brief')).toHaveCount(0);
  await playQuarter(page);
  await expect(page.getByTestId('opening-brief')).toContainText(/R&D runs at \d\.\d% of revenue, above the 2\.0%–4\.5% industrial range/);
  const card = page.getByTestId('decision-card').filter({ hasText: 'The R&D you inherited' });
  await card.click();
  // Two changes and keeping it, all in the same row.
  await expect(page.locator('.seg')).toHaveCount(4);
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  await keepTheBet(page);
  await playQuarter(page);
  await allNews(page);
  await expect(page.getByTestId('opening-brief')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await openAll(page);
  await expect(page.getByTestId('kpi-flag').filter({ hasText: 'R&D' })).toContainText('Your call in Y1 Q2');
});

test('chart ranges switch granularity', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  await page.getByRole('button', { name: '1M' }).click();
  await expect(page.getByRole('button', { name: '1M' })).toHaveAttribute('aria-pressed', 'true');
  expect(await points(page)).toBe(21);
  await expect(page.getByText('Daily')).toBeVisible();
  await expect(page.getByTestId('chart-result')).toContainText('Past month: LKMP');
  await page.getByRole('button', { name: 'Tenure' }).click();
  expect(await points(page)).toBe(14);
});

test('a decision card previews its effect and records the choice', async ({ page }) => {
  await start(page);
  const first = page.getByTestId('decision-card').first();
  const title = (await first.locator('.t').textContent())!;
  await first.click();
  await expect(page.getByText('Decision 5 of 5')).toBeVisible();
  await expect(page.getByTestId('impact')).toContainText('EPS, next 4 quarters');
  await expect(page.getByTestId('impact')).not.toContainText('Street reaction');
  await expect(page.getByTestId('tradeoff')).toContainText('3 years');
  await expect(page.getByTestId('value-y3')).toHaveText(/%/);
  // The rest of the numbers are a tap away.
  await expect(page.getByTestId('long-view')).toBeHidden();
  await page.getByTestId('all-numbers').locator('> summary').click();
  for (const t of ['3-year view', 'Revenue', 'EPS']) await expect(page.getByTestId('long-view')).toContainText(t);
  const options = page.locator('.seg');
  expect(await options.count()).toBeGreaterThanOrEqual(2);
  await options.nth(1).click();
  await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true');
  const action = (await page.getByTestId('commit').textContent())!;
  await noSideways(page);
  await page.getByTestId('commit').click();
  const card = page.getByTestId('decision-card').filter({ hasText: title });
  await expect(card.locator('.s')).toHaveText(action);
});

test('the year ahead: goals with the board and one guide, then keep, raise or cut', async ({ page }) => {
  await start(page);
  await page.getByTestId('year-card').click();
  // Agreed as they stand unless you open them.
  await expect(page.getByTestId('ask-sales-more')).toBeHidden();
  await page.getByTestId('goals-fold').locator('> summary').click();
  await expect(page.getByTestId('goal')).toHaveCount(4);
  const aim = page.getByTestId('aim-sales');
  const agreed = parseFloat((await aim.textContent())!);
  await page.getByTestId('ask-sales-more').click();
  expect(parseFloat((await aim.textContent())!)).toBeGreaterThan(agreed);
  await expect(page.getByTestId('ask-cost')).toContainText('+2');
  await expect(page.getByTestId('guide-cautious')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('guide-plan').click();
  const said = /\$\d\.\d\d/.exec((await page.getByTestId('guide-plan').textContent())!)![0];
  await noSideways(page);
  await page.getByTestId('year-done').click();
  await expect(page.getByTestId('year-card')).toContainText(`Guide ${said}`);
  await playQuarter(page);
  // No guidance screen again: a small panel that keeps the guide unless you touch it.
  await openAll(page);
  await expect(page.getByTestId('guide-check')).toContainText(`You told the Street ${said} for the year`);
  await expect(page.getByTestId('guide-keep')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('guide-cut').click();
  await expect(page.getByTestId('your-guide')).not.toHaveText(said);
  await page.getByTestId('guide-keep').click();
  await expect(page.getByTestId('your-guide')).toHaveText(said);
});

test('the board warns you, puts you on probation with a number to hit, then fires you mid-contract', async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, FIRED_SEED);
  const seen: string[] = [];
  for (let q = 0; q < 16 && !seen.includes('The board fires you'); q++) {
    await page.getByTestId('close-quarter').click();
    await throughCall(page);
    const head = (await page.getByTestId('board-head').textContent())!;
    if (await page.getByTestId('board-note').count()) seen.push(head);
    // The reasons add up to the move, every quarter.
    const c = page.getByTestId('confidence');
    const move = Number(await c.getAttribute('data-to')) - Number(await c.getAttribute('data-from'));
    const points = await page.locator('[data-testid=board-points] .points-line:not(.muted):not(.total) strong').allTextContents();
    expect(points.reduce((a, x) => a + Number(x.replace('−', '-')), 0)).toBe(move);
    await noSideways(page);
    await page.getByTestId('next-quarter').click();
    if (head === 'You are on probation' && !(await page.getByTestId('board-verdict').count())) await expect(page.getByTestId('board-strip')).toContainText('or you are fired');
  }
  expect(seen[0]).toBe('The board warns you');
  expect(seen).toContain('You are on probation');
  expect(seen.at(-1)).toBe('The board fires you');
  await expect(page.getByTestId('board-verdict')).toHaveText('You lost your job');
  await expect(page.getByTestId('stay')).toHaveCount(0);
  // A rival will still have you, from the new year.
  await page.getByTestId('take-job').first().click();
  await page.getByTestId('take-job').first().click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
});

test('the results are slides you can swipe or skip, then one page on how it was taken', async ({ page }) => {
  await start(page);
  await page.getByTestId('close-quarter').click();
  // As many as before; the three groups share one slide, which makes room for the products and the costs.
  const slides = page.getByTestId('slide');
  const order = () => slides.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
  // An ordinary quarter is a few slides. The rest slide in around the one you are on.
  expect(await order()).toEqual(['cover', 'products', 'groups', 'earnings']);
  for (const id of ['products', 'groups']) {
    await page.getByTestId('slide-next').click();
    await expect(page.locator(`[data-testid=slide][data-id=${id}]`)).toBeInViewport({ ratio: 0.9 });
  }
  await expect(page.locator('[data-testid=slide][data-id=groups]')).toBeInViewport({ ratio: 0.9 });
  await page.getByTestId('all-slides').click();
  await expect(page.locator('[data-testid=slide][data-id=groups]')).toBeInViewport({ ratio: 0.9 });
  await expect(page.getByTestId('all-slides')).toHaveCount(0);
  for (const id of ['products', 'sales', 'highlights', 'cover']) {
    await page.getByRole('button', { name: 'Previous slide' }).click();
    await expect(page.locator(`[data-testid=slide][data-id=${id}]`)).toBeInViewport({ ratio: 0.9 });
  }
  const ids = await order();
  expect(ids).toEqual(['cover', 'highlights', 'sales', 'products', 'groups', 'earnings', 'costs', 'cash', 'outlook']);
  const cents = (s: string | null) => Math.round(100 * Number(s!.replace(/[$+]/g, '').replace('−', '-')));
  for (const id of ids) {
    const slide = page.locator(`[data-testid=slide][data-id=${id}]`);
    await expect(slide).toBeInViewport({ ratio: 0.9 });
    expect(await slide.evaluate((e) => (e.firstElementChild?.scrollWidth ?? 0) - e.clientWidth)).toBeLessThanOrEqual(id === 'cover' ? 400 : 0);
    if (id === 'earnings') {
      // The bars on screen add up to the change in EPS.
      const ends = await slide.locator('.earn-end strong:first-of-type').allTextContents();
      const rows = await page.getByTestId('earn-row').evaluateAll((els) => els.map((e) => Math.round(100 * Number((e as HTMLElement).dataset.eps))));
      expect(rows.reduce((a, x) => a + x, 0)).toBe(cents(ends[1]!) - cents(ends[0]!));
    }
    await page.getByTestId('slide-next').click();
  }
  await expect(page.getByTestId('big-move')).toBeVisible();
  await expect(page.getByTestId('move-story')).toContainText('The P/E');
  await expect(page.getByTestId('pe-against')).toBeHidden();
  await expect(page.getByTestId('analyst-story')).toContainText('Average target');
  await expect(page.getByTestId('board-story')).toContainText('Confidence');
  await expect(page.getByTestId('summary-numbers')).toContainText('Sales');
  await openAll(page);
  await expect(page.getByTestId('goal-row')).toHaveCount(4);
  await noSideways(page);
  // Each choice in sales, margins, EPS and cash; the guide moves the P/E, so it isn't among them.
  await toChoices(page);
  await expect(page.getByTestId('choices-you')).toHaveText(/\$\d\.\d{2}/);
  await expect(page.getByTestId('marks').first()).toContainText(/Sales.*Gross m\..*Op\. m\..*EPS.*Cash/);
  await expect(page.getByTestId('recap-item').filter({ hasText: 'Guidance' })).toHaveCount(0);
  await noSideways(page);
  await page.getByRole('button', { name: /back/i }).first().click();
  // The slides are a tap away again, and stay on the Company tab.
  await page.getByTestId('open-slides').click();
  await page.getByTestId('deck-skip').click();
  await toNext(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await page.getByTestId('past-decks').locator('> summary').click();
  await page.getByTestId('past-deck').first().click();
  await expect(slides).toHaveCount(9);
  await page.getByTestId('deck-skip').click();
  await expect(page.getByTestId('past-decks')).toBeVisible();
  // And the numbers with your own effect on them.
  await page.getByTestId('numbers-link').click();
  for (const id of ['total', 'volume', 'price', 'gross', 'operating', 'eps', 'cash', 'orders']) await expect(page.locator(`[data-testid=business-row][data-id=${id}]`)).toBeVisible();
  await noSideways(page);
});

test('Year 2 opens with three decisions, and the rest already have your team’s pick', async ({ page }) => {
  await start(page);
  for (let q = 0; q < 4; q++) await playQuarter(page);
  const first = page.getByTestId('first-decisions').locator('.card-link, .guide-option:first-child');
  await expect(page.getByTestId('team-fold').locator('> summary')).toContainText('Your team can handle');
  expect(await first.count()).toBeLessThanOrEqual(3);
  const team = page.getByTestId('team-decisions');
  expect(await team.locator('.card-link').count()).toBeGreaterThanOrEqual(3);
  await expect(team).toContainText(/pick:|decides unless you do/);
  await noSideways(page);
});

test('tips show once, and can be turned off and on again', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('tip')).toHaveAttribute('data-id', 'briefing');
  await page.getByTestId('decision-card').first().click();
  await expect(page.getByTestId('tip')).toHaveAttribute('data-id', 'decision');
  await noSideways(page);
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  // Seen once: gone, here and after a reload.
  await expect(page.getByTestId('quarter-label')).toBeVisible();
  await expect(page.getByTestId('tip')).toHaveCount(0);
  await page.getByTestId('year-card').click();
  await page.getByTestId('tips-off').click();
  await expect(page.getByTestId('tip')).toHaveCount(0);
  await page.getByTestId('year-done').click();
  await page.getByTestId('units-card').click();
  await expect(page.getByTestId('tip')).toHaveCount(0);
  await page.getByRole('button', { name: /back/i }).first().click();
  const tab = (name: string) => page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name }).click();
  await tab('Team');
  await page.getByTestId('tip-switch').click();
  await tab('Briefing');
  await expect(page.getByTestId('tip')).toHaveAttribute('data-id', 'briefing');
});

test('a saved game resumes after a reload', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  const price = await page.getByTestId('share-price').textContent();
  await expect.poll(() => savedPhase(page)).toBe('briefing');
  await page.reload();
  await expect(page.getByTestId('continue')).toHaveText('Continue: Year 1, Q2');
  await page.getByTestId('continue').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q2');
  await expect(page.getByTestId('share-price')).toHaveText(price!);
});

test('a reload on the results picks up there', async ({ page }) => {
  await start(page);
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await expect.poll(() => savedPhase(page)).toBe('results');
  await page.reload();
  await page.getByTestId('continue').click();
  await throughCall(page);
  await toNext(page);
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q2');
});

test('tabs open, and Team can start a new game', async ({ page }) => {
  await start(page);
  const nav = page.getByRole('navigation', { name: 'Sections' });
  for (const [tab, text] of [
    ['Decisions', 'Standing orders on autopilot'],
    ['Company', 'Debt and dividend'],
    ['Street', 'What analysts say'],
    ['Team', 'Your leaders'],
  ] as const) {
    await nav.getByRole('button', { name: tab }).click();
    await expect(page.getByText(text)).toBeVisible();
    await noSideways(page);
  }
  await page.getByTestId('new-game').click();
  // The game stays until another takes its place, and that asks first.
  await expect(page.getByTestId('continue')).toHaveText('Continue: Year 1, Q1');
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await page.getByTestId('accept-job').click();
  await expect(page.getByTestId('replace')).toContainText('You have a game under way');
  await page.getByTestId('keep-and-start').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
  await page.getByTestId('saved-at').click();
  await expect(page.locator('[data-slot="slot-1"]')).toContainText('Year 1, Q1');
});

test('touch targets are at least 44px', async ({ page }) => {
  await start(page);
  const small = await page.locator('.card-link, .nav button, .btn').evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect()).filter((r) => r.height < 44 || r.width < 44).length,
  );
  expect(small).toBe(0);
  await page.getByTestId('decision-card').first().click();
  const seg = await page.locator('.seg, .btn, .iconbtn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.min(...seg)).toBeGreaterThanOrEqual(44);
});

test('the year’s controls are at least 44px', async ({ page }) => {
  await start(page);
  await page.getByTestId('year-card').click();
  const remarks = await page.locator('.seg, .guide-option, .btn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.min(...remarks)).toBeGreaterThanOrEqual(44);
});

/** Play to the next year-end that is about your own job, or the end of the career. */
const toTheBoard = async (page: Page) => {
  for (let q = 0; q < 40; q++) {
    await playQuarter(page);
    if ((await page.getByTestId('board-verdict').count()) || (await page.getByTestId('career-score').count())) return;
  }
};

test('a ten-year career: the board renews you, and it ends in a score and a résumé', async ({ page }) => {
  test.setTimeout(150_000);
  await start(page, KEPT_SEED);
  // The contract is one tap from the briefing.
  await expect(page.getByTestId('career-link')).toContainText('Your contract runs 4 years');
  await page.getByTestId('career-link').click();
  await expect(page.getByTestId('resume-job')).toHaveCount(1);
  await noSideways(page);
  await page.getByRole('button', { name: /back/i }).first().click();
  for (;;) {
    await toTheBoard(page);
    if (await page.getByTestId('career-score').count()) break;
    await expect(page.getByTestId('board-verdict')).toBeVisible();
    await noSideways(page);
    // The full review of the job is one tap away, and comes back.
    await page.getByTestId('job-review').click();
    await expect(page.getByTestId('tenure-tsr')).toHaveText(/%$/);
    for (const id of ['review-team', 'review-trust', 'review-shape']) await expect(page.getByTestId(id).first()).toBeVisible();
    await noSideways(page);
    await page.getByTestId('review-back').click();
    await page.getByTestId('stay').click();
    await expect(page.getByTestId('quarter-label')).toHaveText(/Q1$/);
  }
  const score = (await page.getByTestId('career-score').textContent())!;
  expect(Number(score)).toBeGreaterThanOrEqual(0);
  await expect(page.getByTestId('resume-job')).toHaveCount(1);
  await noSideways(page);
  await page.getByTestId('job-review').click();
  await expect(page.getByTestId('bridge-part')).toHaveCount(4);
  // Up to three each way: a quiet career can have fewer that cost anything.
  expect(await page.getByTestId('review-decision').count()).toBeGreaterThanOrEqual(4);
  await page.getByTestId('review-back').click();
  await expect.poll(() => savedPhase(page)).toBe('ended');
  // The career survives a reload...
  await page.reload();
  await expect(page.getByTestId('career-score')).toHaveText(score);
  // ...and stays one tap away on the start screen until a new game starts.
  await page.getByTestId('play-again').click();
  await expect(page.getByTestId('start')).toHaveText('See the job on offer');
  await expect(page.getByText('small, mid-size or large')).toBeVisible();
  await noSideways(page);
  await page.getByTestId('last-review').click();
  await expect(page.getByTestId('career-score')).toHaveText(score);
  await page.getByTestId('play-again').click();
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await page.getByTestId('accept-job').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
  await expect.poll(() => savedPhase(page)).toBe('briefing');
  await page.reload();
  await expect(page.getByTestId('continue')).toBeVisible();
  await expect(page.getByTestId('last-review')).toHaveCount(0);
});

test('a rival hires you away: two taps, their company, and the one you left as a rival', async ({ page }) => {
  test.setTimeout(150_000);
  await start(page, 12);
  const home = (await page.getByText(/^[A-Z]{4} share price$/).first().textContent())!.slice(0, 4);
  await toTheBoard(page);
  while (!(await page.getByTestId('job-offer').count())) {
    await page.getByTestId('stay').click();
    await toTheBoard(page);
  }
  const name = (await page.getByTestId('job-offer').first().getAttribute('aria-label'))!;
  await page.getByTestId('take-job').first().click();
  await expect(page.getByTestId('take-job').first()).toContainText('Tap again');
  await noSideways(page);
  await page.getByTestId('take-job').first().click();
  await expect(page.getByTestId('welcome')).toContainText(name);
  await expect(page.getByTestId('welcome')).toContainText(`${home} is now a rival`);
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
  await noSideways(page);
  const tabs = page.getByRole('navigation', { name: 'Sections' });
  for (const t of ['Decisions', 'Company', 'Street', 'Team', 'Briefing']) {
    await tabs.getByRole('button', { name: t }).click();
    await noSideways(page);
  }
  await playQuarter(page);
  await page.getByTestId('career-link').click();
  await expect(page.getByTestId('resume-job')).toHaveCount(2);
});

test('a group president runs each business, and you can replace one', async ({ page }) => {
  await start(page);
  const team = page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Team' });
  await team.click();
  await expect(page.getByTestId('president-card')).toHaveCount(3);
  const consumer = page.locator('[data-testid=president-card][data-unit=consumer]');
  await consumer.getByTestId('open-card').click();
  await consumer.getByTestId('replace-president').click();
  expect(await page.getByTestId('president-candidate').count()).toBeGreaterThanOrEqual(2);
  await noSideways(page);
  const name = (await page.getByTestId('president-candidate').first().locator('.n').textContent())!;
  await page.getByTestId('hire-president').first().click();
  await expect(consumer.getByTestId('pending-president')).toContainText(name);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  await playQuarter(page);
  await team.click();
  await expect(consumer).toContainText(name);
});

test('the briefing leads with three headlines, and the chart draws the rivals’ average', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('headline')).toHaveCount(3);
  await expect(page.getByTestId('headline').nth(0)).toContainText('Economy');
  await expect(page.getByTestId('headline').nth(1)).toContainText('Rivals');
  await expect(page.getByTestId('headline').nth(2)).toContainText('Sector');
  await expect(page.getByTestId('price-chart').locator('[data-line="rivals"]')).toHaveCount(1);
  await expect(page.locator('.legend').getByText('Rivals’ average', { exact: true })).toBeVisible();
});

test('the Street tab opens the rivals: their CEOs, history and market share', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  await playQuarter(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Street' }).click();
  await openAll(page);
  await page.getByTestId('rivals-open').click();
  // Who runs each of the three, how they play, what they did last, and who sells how much where.
  const rivals = page.getByTestId('rival');
  await expect(rivals).toHaveCount(3);
  for (const id of ['rival-boss', 'rival-style', 'rival-latest', 'rival-history']) await expect(rivals.first().getByTestId(id)).toBeVisible();
  await expect(page.getByTestId('rival-hint')).toBeVisible();
  await expect(page.getByTestId('market-share').first()).toContainText('You');
  await noSideways(page);
  await page.getByRole('button', { name: /back/i }).first().click();
  await expect(page.getByTestId('rivals-open')).toBeVisible();
});

test('an earlier choice comes back, naming the decision', async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, 11);
  // Take the first option on every situation until something comes back.
  for (let q = 0; q < 12; q++) {
    await allNews(page);
    if ((await page.getByTestId('comes-back').count()) > 0 || (await page.locator('.tag-back').count()) > 0) break;
    const cards = page.getByTestId('decision-card');
    const n = await cards.count();
    for (let i = 0; i < n; i++) {
      await cards.nth(i).click();
      await page.getByTestId('commit').click();
    }
    await playQuarter(page);
  }
  const note = page.getByTestId('comes-back').first();
  const tag = page.locator('.tag-back').first();
  if ((await page.getByTestId('comes-back').count()) > 0) await expect(note).toContainText(/From Year \d, Q\d: /);
  else await expect(tag.locator('xpath=../..')).toContainText(/From Year \d, Q\d: /);
  await noSideways(page);
});

test('the strategy slot starts an initiative, the briefing tracks it, and the recap measures it', async ({ page }) => {
  await start(page, 5);
  await page.getByTestId('strategy-card').click();
  await expect(page.getByRole('heading', { name: 'Strategy' })).toBeVisible();
  await expect(page.getByTestId('strategy-menu-item')).toHaveCount(16);
  // Each row leads with what the program should earn.
  await expect(page.getByTestId('program-payoff')).toHaveCount(16);
  await expect(page.getByTestId('program-payoff').first()).toHaveText(/^[+−]?\$\d+\.\d\d EPS in all, if it works/);
  await expect(page.getByTestId('program-case')).toHaveCount(16);
  await expect(page.getByTestId('program-case').first()).toContainText(/By |Not within your tenure/);
  await openPrograms(page);
  const pricing = page.getByTestId('strategy-menu-item').filter({ hasText: 'Pricing excellence' });
  await pricing.locator('summary').click();
  await pricing.getByTestId('start-initiative').click();
  await expect(page.getByTestId('initiative-running')).toHaveCount(1);
  await expect(page.getByTestId('bandwidth')).toContainText('1 of 2');
  await noSideways(page);
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  await expect(page.getByTestId('strategy-card')).toContainText('Start pricing excellence');
  const bar = page.getByTestId('initiative-progress');
  await expect(bar).toContainText('Pricing excellence');
  await expect(bar).toContainText('Next: Deal desk set up');
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await toChoices(page);
  const item = page.getByTestId('recap-item').filter({ hasText: 'Pricing excellence' });
  await expect(item).toContainText(/Plan: .* by now, payback due Y\d Q\d/);
  await expect(item).toContainText('Running');
  await noSideways(page);
  await page.getByRole('button', { name: /back/i }).first().click();
  await toNext(page);
  await expect(page.getByTestId('initiative-progress')).toContainText('1 of 4 qtrs');
});

test('Investor Day: targets with the CFO’s odds, then tracked on the briefing and the Company tab', async ({ page }) => {
  test.setTimeout(90_000);
  await start(page, 5);
  await expect(page.getByTestId('day-card')).toHaveCount(0);
  await page.getByTestId('strategy-card').click();
  await expect(page.getByTestId('integration-meter')).toContainText('Integration load');
  await expect(page.getByTestId('freshness-detail')).toHaveCount(16);
  await expect(page.getByTestId('freshness-detail').first()).toContainText('100%');
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  for (let q = 0; q < 4; q++) await playQuarter(page);
  await page.getByTestId('day-card').click();
  await expect(page.getByTestId('day-metric')).toHaveCount(6);
  await expect(page.getByTestId('day-margin-base')).toContainText(/%.*% odds/);
  await page.getByTestId('day-margin-base').click();
  await page.getByTestId('day-fcf-conservative').click();
  await page.getByTestId('day-roic-base').click();
  // Three is the most: the rest lock.
  await expect(page.getByTestId('day-eps-base')).toBeDisabled();
  await expect(page.getByTestId('day-stakes')).toContainText('If you miss them all');
  await expect(page.getByTestId('day-done')).toHaveText('Announce 3 targets');
  await noSideways(page);
  await page.getByTestId('day-done').click();
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await page.getByTestId('stock-more').locator('> summary').click();
  await expect(page.locator('[data-testid=move-row][data-id=investorDay]')).toBeVisible();
  await noSideways(page);
  await toNext(page);
  await expect(page.getByTestId('day-row')).toHaveCount(3);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await openAll(page);
  await expect(page.getByTestId('day-track')).toContainText('CFO’s odds');
  await noSideways(page);
});

test('the Company tab is an operating scoreboard with trends and flags', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  await keepTheBet(page);
  for (let q = 1; q < 3; q++) await playQuarter(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await openAll(page);
  await expect(page.getByTestId('kpi')).toHaveCount(15);
  await expect(page.locator('[data-metric=rdPct]')).toContainText('R&D % of revenue');
  for (const m of ['morale', 'attrition', 'headcount', 'sbc', 'dilution']) await expect(page.locator(`[data-metric=${m}]`)).toBeVisible();
  expect(await page.locator('.spark polyline').count()).toBe(15);
  await expect(page.getByTestId('workforce')).toBeVisible();
  // The inherited bet runs above the industrial R&D range, so the scoreboard flags it.
  await expect(page.getByTestId('kpi-flag').filter({ hasText: 'R&D at' })).toContainText('above the 2–4.5% industrial range');
  await expect(page.getByTestId('rd-projects').locator('tbody tr').first()).toBeVisible();
  await noSideways(page);
});

test('the annual plan defaults to the CHRO’s, takes a change in under a minute, and the recap measures it', async ({ page }) => {
  await start(page);
  await openAll(page);
  await expect(page.getByTestId('people-stats')).toBeVisible();
  await page.getByTestId('plan-quiet').click();
  await expect(page.getByRole('heading', { name: 'Year 1 people plan' })).toBeVisible();
  await expect(page.getByText(/headcount/i)).toHaveCount(0);
  await expect(page.getByTestId('plan-default')).toBeDisabled();
  await expect(page.getByTestId('plan-impact')).toContainText('Same');
  // A bigger raise and the top equity pool: costs more, dilutes more.
  await page.getByTestId('plan-raise').getByRole('button', { name: 'More raise' }).click();
  await page.getByTestId('plan-equity').locator('.seg').last().click();
  await expect(page.getByTestId('plan-impact')).toContainText('a year');
  await expect(page.getByTestId('plan-default')).toBeEnabled();
  await noSideways(page);
  await page.getByTestId('plan-lock').click();
  await expect(page.getByTestId('plan-quiet')).toContainText('Your people plan');
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await toChoices(page);
  await expect(page.getByTestId('recap-item').filter({ hasText: 'Annual plan' })).toBeVisible();
});

test('the capital plan opens on the CFO’s draft, shows where the cash goes, and a quarter can change its pace', async ({ page }) => {
  await start(page);
  await page.getByTestId('capital-card').click();
  await expect(page.getByTestId('sources-uses')).toContainText('From operations');
  await expect(page.getByTestId('maturity-ladder')).toContainText('Y2 Q2');
  await expect(page.getByTestId('capital-default')).toBeDisabled();
  // Selling stock while buying it back: the Street says so. Then for deals instead.
  await page.getByTestId('cap-equity').getByRole('button', { name: /More/ }).click();
  await expect(page.getByTestId('sale-read')).toHaveAttribute('data-id', 'puzzle');
  await expect(page.getByTestId('flows-in')).toContainText('Stock sold');
  await page.getByTestId('capital-default').click();
  await page.getByTestId('cap-dividend').getByRole('button', { name: /Less/ }).click();
  await page.getByTestId('cap-dividend').getByRole('button', { name: /Less/ }).click();
  await page.getByTestId('cap-dividend').getByRole('button', { name: /Less/ }).click();
  await expect(page.getByTestId('cut-warning')).toBeVisible();
  await page.getByTestId('capital-default').click();
  await page.getByTestId('cap-buyback').getByRole('button', { name: /Less/ }).click();
  await noSideways(page);
  await page.getByTestId('capital-lock').click();
  await expect(page.getByTestId('capital-card')).toContainText('Your plan');
  await playQuarter(page);
  await openAll(page);
  // One tap keeps the plan. Changing it happens on its own screen.
  await expect(page.getByTestId('auth-text')).toContainText(/used of \$/);
  await page.getByTestId('check-keep').click();
  await expect(page.getByTestId('check-keep')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('capital-open').click();
  await page.getByTestId('check-skip').click();
  await expect(page.getByTestId('check-skip')).toHaveAttribute('aria-pressed', 'true');
  // More from the board: the likely answer first, then the answer itself, and the bar follows.
  await page.getByTestId('ask-open').click();
  await expect(page.getByTestId('ask-likely')).toBeVisible();
  await page.getByTestId('ask-send').click();
  await expect(page.getByTestId('auth-answer')).toContainText('The board');
  await noSideways(page);
  await expect(page.getByTestId('agency-note')).toContainText('Harbor Ratings');
  await page.getByTestId('capital-done').click();
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await toChoices(page);
  await expect(page.getByTestId('recap-item').filter({ hasText: 'skipped the buyback' })).toBeVisible();
});

test('a decision card shows the exec’s forecast as a range, their confidence and recommendations', async ({ page }) => {
  await start(page);
  await page.getByTestId('decision-card').first().click();
  await expect(page.getByTestId('forecast-by')).toContainText(/Forecast by .+(High|Medium|Low) confidence/);
  await expect(page.getByTestId('impact')).toContainText(' to ');
  await expect(page.getByTestId('risks')).toBeVisible();
  const recs = page.getByTestId('recs').locator('.rec');
  expect(await recs.count()).toBeGreaterThanOrEqual(1);
  expect(await recs.count()).toBeLessThanOrEqual(2);
  // Each recommendation comes with that exec's own words.
  await expect(page.getByTestId('rec-quote')).toHaveCount(await recs.count());
  // Each says what they leave out, and the team's pick waits behind a tap.
  await expect(page.getByTestId('blind-spot')).toHaveCount(await recs.count());
  const pick = page.getByTestId('team-pick');
  await expect(pick.locator('.fold-body')).toBeHidden();
  await pick.locator('summary').click();
  await expect(pick.locator('.fold-body')).toBeVisible();
  await noSideways(page);
});

test('the Team tab shows six execs; a hire from the market joins the next quarter', async ({ page }) => {
  await start(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Team' }).click();
  await expect(page.getByTestId('exec-card')).toHaveCount(6);
  await expect(page.getByTestId('team-cost')).toContainText('Team pay');
  await expect(page.getByTestId('ovr').first()).toContainText(/\d/);
  await noSideways(page);
  const cmo = page.locator('[data-testid=exec-card][data-role=cmo]');
  await cmo.getByTestId('open-card').click();
  await cmo.getByTestId('replace').click();
  // Three from the market, sometimes a rival’s, and your own people with a sales background.
  expect(await page.getByTestId('candidate').count()).toBeGreaterThanOrEqual(3);
  await noSideways(page);
  const name = (await page.getByTestId('candidate').first().locator('.n').textContent())!;
  await page.getByTestId('hire').first().click();
  await expect(cmo.getByTestId('pending-hire')).toContainText(name);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  await playQuarter(page);
  await allNews(page);
  await expect(page.getByTestId('team-news').filter({ hasText: name })).toBeVisible();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Team' }).click();
  await expect(page.locator('[data-testid=exec-card][data-role=cmo]')).toContainText(name);
  await page.locator('[data-testid=exec-card][data-role=cfo]').getByTestId('open-card').click();
  await expect(page.getByTestId('track').first()).toContainText('in range');
});

test('the Team tab shows each exec’s forecast against what happened, and the results name autopilot calls', async ({ page }) => {
  await start(page, 26); // a world where an exec acts on an undecided card in Q1

  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await toChoices(page);
  await expect(page.getByTestId('recap-item').filter({ hasText: 'on autopilot' }).first()).toBeVisible();
  await page.getByRole('button', { name: /back/i }).first().click();
  await toNext(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Team' }).click();
  await expect(page.getByTestId('forecast-row')).toHaveCount(6);
  await noSideways(page);
});

test('the growth bridges add up on screen, over all three periods', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await page.getByTestId('bridges-link').click();
  const num = (s: string | null) => Number(s!.replace(/[$,M+]/g, '').replace('−', '-'));
  for (const period of ['quarter', 'year', 'tenure']) {
    await page.getByTestId(`period-${period}`).click();
    await expect(page.getByTestId(`period-${period}`)).toHaveAttribute('aria-pressed', 'true');
    for (const id of ['eps-bridge', 'unit-bridge', 'driver-bridge']) {
      const bars = await page.getByTestId(`${id}-row`).locator('strong').allTextContents();
      const from = num(await page.getByTestId(`${id}-from`).textContent());
      const to = num(await page.getByTestId(`${id}-to`).textContent());
      expect(bars.map(num).reduce((a, x) => a + x, 0)).toBeCloseTo(to - from, 6);
      expect(num(await page.getByTestId(`${id}-total`).textContent())).toBeCloseTo(to - from, 6);
    }
    await noSideways(page);
  }
  await expect(page.getByTestId('unit-bridge-row')).toHaveCount(3);
  await expect(page.getByTestId('eps-split')).toContainText(/financial engineering/i);
});

test('EPS by choice, then the stock as EPS x P/E: everything adds up, and bars open', async ({ page }) => {
  await start(page, 6);
  await page.getByTestId('strategy-card').click();
  await openPrograms(page);
  const pricing = page.getByTestId('strategy-menu-item').filter({ hasText: 'Pricing excellence' });
  await pricing.locator('summary').click();
  await pricing.getByTestId('start-initiative').click();
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  for (let q = 0; q < 4; q++) await playQuarter(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await page.getByTestId('bridges-link').click();
  const values = (l: ReturnType<Page['locator']>) => l.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.value)));
  const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
  const num = (s: string | null) => Number(s!.replace(/[$+]/g, '').replace('−', '-'));
  for (const period of ['quarter', 'tenure', 'year']) {
    await page.getByTestId(`period-${period}`).click();
    const change = num(await page.getByTestId('choices-to').textContent()) - num(await page.getByTestId('choices-from').textContent());
    expect(sum(await values(page.getByTestId('choices-row')))).toBeCloseTo(change, 6);
    expect(num(await page.getByTestId('choices-total').textContent())).toBeCloseTo(change, 6);
    await noSideways(page);
  }
  // The market and luck are labeled; the pricing program has its own bar, and opens to its path to EPS.
  for (const id of ['market', 'luck']) await expect(page.locator(`[data-testid=choices-row][data-id=${id}]`)).toContainText('not you');
  const bar = page.locator('[data-testid=choices-row][data-id="0-pricing-industrial"]');
  await bar.click();
  await expect(page.getByTestId('detail-revenue')).toContainText('price +$');
  for (const line of ['volume', 'price', 'grossMargin', 'sga', 'rd', 'interest']) await expect(page.locator(`[data-testid=path-line][data-id=${line}]`)).toBeVisible();
  expect(sum(await values(page.getByTestId('path-line')))).toBeCloseTo(Number(await bar.getAttribute('data-value')), 6);
  await noSideways(page);

  await page.getByRole('button', { name: 'Back to company' }).click();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await page.getByTestId('stock-more').locator('> summary').click();
  const pts = async (id: string) => Number(await page.getByTestId(id).getAttribute('data-pts'));
  expect((await pts('eps-part')) + (await pts('pe-part'))).toBeCloseTo(await pts('big-move'), 6);
  expect(sum(await values(page.getByTestId('move-pe').getByTestId('move-row')))).toBeCloseTo(await pts('pe-part'), 6);
  // This is Year 2 Q1, so Investor Day (left to the CFO) is one cause, and the market is two. One of the nine moved nothing here, so it isn't shown.
  // The dividend raise in the CFO's plan is your own news.
  await expect(page.getByTestId('move-pe').getByTestId('move-row')).toHaveCount(8);
  await expect(page.getByTestId('move-pe').locator('[data-testid=move-row][data-id=ownNews]')).toBeVisible();
  await page.locator('[data-testid=move-row][data-id=credibility]').click();
  await expect(page.getByTestId('move-detail')).toContainText('Guidance');
  await noSideways(page);
  await toNext(page);

  // The Company tab: the same choice, to date.
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await openAll(page);
  await expect(page.getByTestId('score-total')).toBeVisible();
  for (const b of await page.getByRole('button', { name: /^Show all/ }).all()) await b.click();
  await expect(page.locator('[data-testid=score-line][data-id="0-pricing-industrial"]')).toContainText(/\$[\d.,]+[MB].*pt.*pt.*\$\d\.\d{2}/);
  await noSideways(page);
});

test('the annual unit review sets postures, and the unit cards show them', async ({ page }) => {
  await start(page);
  await page.getByTestId('units-card').click();
  await expect(page.getByTestId('review-unit')).toHaveCount(3);
  const unit = page.locator('[data-testid="review-unit"][data-unit="electronics"]');
  await expect(unit.getByTestId('posture-maintain')).toHaveAttribute('aria-pressed', 'true');
  await unit.getByTestId('posture-invest').click();
  await expect(unit.getByTestId('posture-invest')).toHaveAttribute('aria-pressed', 'true');
  await expect(unit.getByTestId('budget-shift')).toContainText(/R&D \+\$\d+M/);
  await expect(page.getByTestId('review-eps')).toContainText('−');
  // The screen says when a posture pays, and leaves whether it fits this unit to you.
  await expect(unit.getByTestId('posture-fit')).toContainText('Pays if');
  const mature = page.locator('[data-testid="review-unit"][data-unit="industrial"]');
  await mature.getByTestId('posture-harvest').click();
  await expect(mature.getByTestId('posture-fit')).not.toContainText(/Fits here|Poor fit/);
  await mature.getByTestId('posture-maintain').click();
  await noSideways(page);
  await page.getByTestId('review-done').click();
  await expect(page.getByTestId('units-card')).toContainText('Electronics: invest');
  await playQuarter(page);
  // The review comes once a year.
  await expect(page.getByTestId('units-card')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await expect(page.getByTestId('bu-card')).toHaveCount(3);
  await expect(page.locator('[data-testid="bu-card"][data-unit="electronics"]').getByTestId('bu-posture')).toHaveText('Invest');
  await expect(page.locator('[data-testid="bu-card"][data-unit="consumer"]').getByTestId('bu-stage')).toHaveText('Emerging');
  await noSideways(page);
  await page.getByTestId('bridges-link').click();
  await expect(page.getByTestId('eps-bridge')).toBeVisible();
});

test('a company for sale: read it, change the bid and the payment, and hear how it went', async ({ page }) => {
  await start(page);
  for (let q = 0; q < 2; q++) await playQuarter(page);
  await page.getByTestId('deal-card').click();
  await expect(page.getByTestId('worth-bar')).toBeVisible();
  await expect(page.getByTestId('diligence')).toContainText('Hidden problems');
  await page.getByTestId('bid-top').click();
  await expect(page.getByTestId('pay-stock')).toBeHidden();
  await page.getByTestId('pay-fold').locator('> summary').click();
  const debt = await page.getByTestId('pay-debt').textContent();
  await page.getByTestId('more-stock').click();
  await expect(page.getByTestId('pay-stock')).toHaveText('10%');
  await expect(page.getByTestId('pay-debt')).not.toHaveText(debt!);
  await expect(page.getByTestId('payment-words')).toContainText('more shares');
  await noSideways(page);
  await page.getByTestId('deal-done').click();
  await expect(page.getByTestId('deal-card')).toContainText('Your bid is');
  await playQuarter(page);
  await allNews(page);
  await expect(page.getByTestId('deal-news')).toBeVisible();
});

test('Exit on the unit review sells the unit, and the game goes on without it', async ({ page }) => {
  await start(page);
  await page.getByTestId('units-card').click();
  const unit = page.locator('[data-testid="review-unit"][data-unit="consumer"]');
  await unit.getByTestId('posture-exit').click();
  await expect(page.getByTestId('review-done')).toHaveText('Lock in for the year');
  await unit.getByTestId('exit-sell').click();
  await expect(unit.getByTestId('exit-read')).toBeVisible();
  await expect(page.getByTestId('review-done')).toHaveText('Lock in, and sell Consumer');
  await noSideways(page);
  await page.getByTestId('review-done').click();
  await playQuarter(page);
  await allNews(page);
  await expect(page.getByTestId('deal-news')).toContainText('Consumer sold for');
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await expect(page.getByTestId('bu-card')).toHaveCount(2);
  await expect(page.getByTestId('exits-done')).toContainText('Consumer sold for');
  await noSideways(page);
});

test('a bond comes due in Year 2, Q2: the card quotes the rate, and the Company tab shows the debt', async ({ page }) => {
  await start(page, 5);
  const company = () => page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await company();
  await openAll(page);
  await expect(page.getByTestId('debt-stack')).toContainText('$545M bond');
  await expect(page.getByTestId('debt-stack')).toContainText('Y2 Q2');
  await noSideways(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  for (let q = 0; q < 5; q++) await playQuarter(page);
  await page.getByTestId('decision-card').filter({ hasText: 'of bonds come due' }).click();
  await expect(page.getByText(/New bond at \d\.\d%/).first()).toBeVisible();
  await noSideways(page);
  await answer(page, /New bond at/);
  await playQuarter(page);
  await company();
  await openAll(page);
  await expect(page.getByTestId('debt-stack')).toContainText('After your term');
});

test('doing nothing is an answer with the rest, and the results compare you with rivals', async ({ page }) => {
  await start(page);
  await page.getByTestId('decision-card').first().click();
  await expect(page.locator('.btn')).toHaveCount(1);
  await page.locator('.seg').last().click();
  const nothing = (await page.locator('.seg').last().textContent())!;
  await expect(page.getByTestId('commit')).toHaveText(nothing);
  await expect(page.getByTestId('tradeoff')).toContainText('The yardstick');
  await page.getByTestId('commit').click();
  await page.getByTestId('decision-card').first().click();
  await expect(page.locator('.seg').last()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back to briefing' }).click();

  await page.getByTestId('close-quarter').click();
  await throughCall(page);
  await openAll(page);
  await expect(page.getByTestId('peers').getByTestId('peer-row')).toHaveCount(4);
  await expect(page.getByTestId('trust-change')).toBeVisible();
  await noSideways(page);
});

test('a new venture: the odds and the cost, its trial, the launch, and a fourth unit', async ({ page }) => {
  await start(page, 22);
  await page.getByTestId('strategy-card').click();
  await expect(page.getByTestId('venture-idea')).toHaveCount(3);
  const idea = page.getByTestId('venture-idea').first();
  await idea.locator('> summary').click();
  await expect(idea).toContainText('If it fails');
  await expect(idea.getByTestId('venture-odds')).toContainText('%');
  await idea.getByTestId('start-venture').click();
  await expect(page.getByTestId('initiative-running')).toContainText('New venture: Battery Materials');
  await expect(page.getByTestId('venture-idea')).toHaveCount(2);
  await noSideways(page);
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  await expect(page.getByTestId('strategy-card')).toContainText('Start battery materials');
  for (let q = 0; q < 6; q++) await playQuarter(page);
  await page.getByTestId('launch-card').click();
  await page.getByTestId('launch-license').click();
  await expect(page.getByTestId('launch-done')).toHaveText('License it out');
  await page.getByTestId('launch-own').click();
  await noSideways(page);
  await page.getByTestId('launch-done').click();
  await expect(page.getByTestId('launch-card')).toContainText('Its own unit');
  await playQuarter(page);
  await expect(page.getByTestId('launch-card')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await expect(page.locator('[data-testid="bu-card"][data-unit="battery"]')).toContainText('New');
  await noSideways(page);
});

test('a venture’s trial: test now, keep to the plan or pay for one more quarter', async ({ page }) => {
  await start(page, 8);
  await page.getByTestId('strategy-card').click();
  const idea = page.getByTestId('venture-idea').first();
  await idea.locator('> summary').click();
  await idea.getByTestId('start-venture').click();
  await page.getByRole('button', { name: 'Back to briefing' }).click();
  for (let q = 0; q < 2; q++) {
    await expect(page.getByTestId('trial-card')).toHaveCount(0);
    await playQuarter(page);
  }
  await page.getByTestId('trial-card').click();
  await expect(page.getByTestId('trial-read')).toContainText('If it fails');
  await page.getByTestId('trial-early').click();
  await expect(page.getByTestId('trial-read')).toContainText('This quarter');
  await page.getByTestId('trial-late').click();
  await expect(page.getByTestId('trial-done')).toContainText('and wait');
  await noSideways(page);
  await page.getByTestId('trial-done').click();
  await expect(page.getByTestId('trial-card')).toContainText('One more quarter');
  await expect(page.getByTestId('initiative-progress').filter({ hasText: 'Battery' })).toContainText('of 7 qtrs');
  await playQuarter(page);
  await expect(page.getByTestId('trial-card')).toHaveCount(0);
});

test('markets: take a bet off, lock it in, and the briefing marks your bets', async ({ page }) => {
  await start(page);
  await page.getByTestId('markets-card').click();
  const on = page.getByTestId('bet').filter({ hasText: 'Betting' });
  const n = await on.count();
  expect(n).toBeGreaterThan(0);
  await on.first().click();
  await expect(on).toHaveCount(n - 1);
  await noSideways(page);
  await page.getByTestId('bets-lock').click();
  await expect(page.getByTestId('markets-card')).toContainText('Your bets');
  await playQuarter(page);
  await openAll(page);
  await expect(page.getByTestId('market-row')).toHaveCount(5);
  await expect(page.getByTestId('market-table').getByText('Bet', { exact: true })).toHaveCount(n - 1);
  await expect(page.getByTestId('talent')).toContainText('One more point adds');
});

test('leaders: tapping a rating or a trait explains it; a president can be promoted and kept', async ({ page }) => {
  await start(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Team' }).click();
  const card = page.getByTestId('president-card').first();
  // One number first, and the seven skills behind it on tap.
  await expect(card.getByTestId('ovr')).toContainText('OVR');
  await expect(card.getByTestId('rating')).toHaveCount(0);
  await card.getByTestId('open-card').click();
  await card.getByTestId('skills-toggle').click();
  await expect(card.getByTestId('rating')).toHaveCount(7);
  await card.locator('[data-rating=leadership]').click();
  await expect(card.getByTestId('rating-note')).toContainText('morale');
  await expect(card.getByTestId('fit')).toContainText('background');
  await card.getByTestId('trait').first().click();
  await expect(card.getByTestId('trait-note')).toBeVisible();
  await card.getByTestId('retain-president').click();
  await expect(card).toContainText('Retention grant');
  await card.getByTestId('promote').click();
  // No law degree, no General Counsel: the seat is closed, and it says why.
  await expect(card.getByTestId('promote-seats').getByRole('button', { name: 'General Counsel' })).toHaveCount(0);
  await expect(card.getByTestId('why-blocked')).toContainText('General Counsel');
  const coo = page.locator('[data-testid=exec-card][data-role=coo]');
  const promote = () => card.getByRole('button', { name: /^COO/ }).click();
  await promote();
  // Who takes over the old job comes straight away, with someone from each place to look.
  await expect(page.getByTestId('move-screen')).toContainText('Who takes over');
  for (const from of ['bench', 'leaders', 'outside']) expect(await page.locator(`[data-testid=backfill-candidate][data-source=${from}]`).count()).toBeGreaterThan(0);
  await expect(page.getByTestId('backfill-candidate').first()).toContainText(/Grower|Operator|Fixer/);
  await expect(page.getByTestId('backfill-candidate').first().getByTestId('job-fit')).toContainText(/(Good|Poor) fit/);
  await noSideways(page);
  // Canceling here leaves everything as it was.
  await page.getByTestId('cancel-moves').click();
  await expect(coo.getByTestId('pending-hire')).toHaveCount(0);
  await card.getByTestId('open-card').click();
  await card.getByTestId('promote').click();
  await promote();
  await page.getByTestId('hr-pick').click();
  await expect(page.getByTestId('move-row')).toHaveCount(2);
  await noSideways(page);
  await page.getByTestId('pick-again').click();
  const pick = page.locator('[data-testid=backfill-candidate][data-source=outside]').first();
  const name = (await pick.locator('.n').textContent())!;
  await pick.getByTestId('backfill').click();
  await page.getByTestId('confirm-moves').click();
  await expect(page.getByTestId('moves-set')).toContainText(name);
  await expect(coo.getByTestId('pending-hire')).toContainText('Promoting');
  await noSideways(page);
  // And one tap takes both back.
  await page.getByTestId('cancel-chain').click();
  await expect(page.getByTestId('moves-set')).toHaveCount(0);
  await expect(coo.getByTestId('pending-hire')).toHaveCount(0);
});

for (const size of ['small', 'large'] as const) {
  test(`amounts under $10M at a ${size} company show ${size === 'small' ? 'tenths of a million' : 'whole millions'}`, async ({ page }) => {
    await page.goto('/?seed=3');
    await page.getByTestId('start').click();
    await page.getByTestId('who-operations').click();
    await page.getByTestId(`size-${size}`).click();
    await page.getByTestId('accept-job').click();
    await expect(page.getByTestId('quarter-label')).toBeVisible();
    await openTeam(page);
    await page.getByTestId('strategy-card').click();
    const text = await page.locator('.page').innerText();
    if (size === 'small') expect(text).toMatch(/\$\d\.\dM/);
    else expect(text).not.toMatch(/\$\d\.\dM/);
  });
}

test('the bench: coach two people, move one up, and see who grew at the year’s end', async ({ page }) => {
  await start(page);
  const team = () => page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Team' }).click();
  await team();
  const bench = page.getByTestId('bench-card');
  await expect(bench).toHaveCount(4);
  for (const i of [0, 1, 2]) await bench.nth(i).getByTestId('open-card').click();
  await bench.nth(0).getByTestId('coach').click();
  await bench.nth(1).getByTestId('coach').click();
  await expect(page.getByTestId('coaching')).toContainText(' and ');
  await expect(bench.nth(2).getByTestId('coach')).toBeDisabled();
  const name = (await bench.nth(0).locator('.n').textContent())!;
  await bench.nth(0).getByTestId('bench-move').getByRole('button').first().click();
  await page.getByTestId('confirm-moves').click();
  await expect(bench.nth(0).getByTestId('pending-bench')).toContainText('next quarter');
  await noSideways(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  await playQuarter(page);
  await team();
  await expect(bench).toHaveCount(3);
  await expect(page.locator('[data-testid=president-card], [data-testid=exec-card]').filter({ hasText: name })).toHaveCount(1);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  for (let q = 0; q < 3; q++) await playQuarter(page);
  await team();
  await expect(page.getByTestId('year-people')).toContainText('OVR');
  await expect(bench).toHaveCount(4);
});

test('the job on offer: a story, three groups, another company on request, and the same one again for the same game', async ({ page }) => {
  await page.goto('/?seed=7');
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await expect(page.getByTestId('offer-unit')).toHaveCount(3);
  await expect(page.getByTestId('offer-problem')).toContainText('biggest problem');
  const story = await page.getByTestId('offer').getAttribute('data-story');
  await noSideways(page);
  await page.getByTestId('reroll').click();
  await expect(page.getByTestId('offer')).not.toHaveAttribute('data-story', story!);
  // Nothing is saved until you take a job.
  await page.reload();
  await expect(page.getByTestId('continue')).toHaveCount(0);
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await expect(page.getByTestId('offer')).toHaveAttribute('data-story', story!);
  await page.getByTestId('accept-job').click();
  await expect(page.getByTestId('welcome')).toContainText('first day as CEO');
});

test('market cap, total return and your rank agree on every screen', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  const text = async (id: string) => (await page.getByTestId(id).first().textContent())!.trim();
  const cap = await text('market-cap');
  expect(cap).toMatch(/^\$\d+\.\dB$|^\$\d+M$/);
  const shows = page.getByRole('group', { name: 'Chart shows' });
  await shows.getByRole('button', { name: 'Market cap' }).click();
  await expect(page.getByTestId('price-tag')).toHaveText(cap);
  await expect(page.getByTestId('price-chart').locator('polyline')).toHaveCount(4);
  await page.getByRole('button', { name: 'Tenure' }).click();
  await expect(page.getByTestId('chart-result')).toContainText(await text('cap-tenure'));
  await shows.getByRole('button', { name: 'Total return' }).click();
  const total = await text('price-tag');
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Street' }).click();
  await expect(page.getByTestId('market-cap')).toHaveText(cap);
  const me = page.locator('[data-testid="rank-row"][data-id="you"]');
  for (const span of ['Since you took over', 'This year']) {
    await page.getByRole('group', { name: 'Rank over' }).getByRole('button', { name: span }).click();
    await expect(me.getByTestId('rank-cap')).toHaveText(cap);
    await expect(me.getByTestId('rank-return')).toHaveText(total);
    await expect(page.getByTestId('split-total')).toHaveText(total);
  }
  await page.getByTestId('cap-fold').locator('> summary').click();
  await expect(page.getByTestId('cap-why-to')).toHaveText(cap);
  const parts = await page.getByTestId('cap-why-row').evaluateAll((rows) => rows.reduce((a, r) => a + Number(r.getAttribute('data-value')), 0));
  const change = (await text('cap-why-total')).replace('−', '-').replace(/[$,M+]/g, '');
  expect(parts).toBe(Number(change));
  // The page after the next results ranks you as the Street tab does.
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  await page.getByTestId('close-quarter').click();
  await page.getByTestId('deck-skip').click();
  const [note, after] = [await text('rank-note'), await text('market-cap')];
  await page.getByTestId('next-quarter').click();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Street' }).click();
  expect(note.replace(' since you took over.', '')).toContain(await text('rank-line'));
  await expect(page.getByTestId('market-cap')).toHaveText(after);
});

test('a main strategy: pick it in the year ahead, see what works with it and against it, and what it did', async ({ page }) => {
  await start(page);
  await page.getByTestId('year-card').click();
  await expect(page.getByTestId('plan-picture')).toHaveCount(0);
  await page.getByTestId('strategy-lowCost').click();
  await expect(page.getByTestId('strategy-lowCost')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('plan-node')).toHaveCount(6);
  for (const id of ['strongest-link', 'biggest-conflict', 'plan-fix']) await expect(page.getByTestId(id)).toBeVisible();
  await noSideways(page);
  await page.getByTestId('year-done').click();
  await expect(page.getByTestId('year-card')).toContainText('Low-cost producer');
  await page.getByTestId('units-card').click();
  const unit = page.getByTestId('review-unit').first();
  await unit.getByTestId('posture-invest').click();
  await expect(unit.getByTestId('fit-tag')).toContainText('Works against Low-cost producer:');
  await unit.getByTestId('posture-fix').click();
  await expect(unit.getByTestId('fit-tag')).toContainText('Works with Low-cost producer:');
  await noSideways(page);
  await page.getByTestId('review-done').click();
  await page.getByTestId('close-quarter').click();
  await expect(page.getByTestId('earn-fit').or(page.getByTestId('deck-skip')).first()).toBeAttached();
  await page.getByTestId('deck-skip').click();
  await page.getByTestId('open-choices').click();
  await expect(page.getByTestId('strategy-effect')).toContainText('Low-cost producer');
  await noSideways(page);
});

test('you: a background, a page about you, and a perk at the start of the third year', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/?seed=${KEPT_SEED}`);
  await page.getByTestId('start').click();
  await expect(page.locator('.who')).toHaveCount(4);
  await noSideways(page);
  await page.getByTestId('who-engineer').click();
  await expect(page.getByTestId('change-who')).toContainText('engineer by background');
  // Another company, the same you.
  await page.getByTestId('size-mid').click();
  await expect(page.getByTestId('change-who')).toContainText('engineer by background');
  await page.getByTestId('size-large').click();
  await page.getByTestId('accept-job').click();
  await page.getByTestId('career-link').click();
  await expect(page.getByTestId('my-skill')).toHaveCount(4);
  await expect(page.locator('[data-testid=my-skill][data-id=growth]')).toContainText('60');
  await page.getByTestId('part-board').click();
  await expect(page.getByTestId('resume-job')).toHaveCount(0);
  await page.getByRole('button', { name: /back/i }).first().click();
  for (let q = 0; q < 8; q++) await playQuarter(page);
  await page.getByTestId('year-card').click();
  await expect(page.getByTestId('perk')).toHaveCount(3);
  await noSideways(page);
  await page.getByTestId('perk').nth(1).click();
  await expect(page.getByTestId('perk').nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('year-done').click();
  await page.getByTestId('career-link').click();
  await expect(page.getByTestId('my-perk')).toHaveCount(1);
  await page.locator('[data-testid^=raised-]').first().locator('> summary').click();
  await expect(page.getByTestId('raised-line').first()).toBeVisible();
  await noSideways(page);
});
