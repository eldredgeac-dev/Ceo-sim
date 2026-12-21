import { expect, test, type Page } from '@playwright/test';

const start = async (page: Page, seed = 7) => {
  await page.goto(`/?seed=${seed}`);
  await page.getByTestId('start').click();
  await expect(page.getByTestId('quarter-label')).toBeVisible();
};

/** Close the quarter on autopilot and go through the call and results. */
const playQuarter = async (page: Page) => {
  await page.getByTestId('close-quarter').click();
  await page.getByTestId('answer').click();
  await page.getByTestId('next-quarter').click();
};

const noSideways = async (page: Page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
};

test('briefing shows the price, chart, Street view and 3 decision cards', async ({ page }) => {
  await start(page);
  await expect(page.getByText('Minnesota Coatings & Adhesives')).toBeVisible();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
  await expect(page.getByTestId('share-price')).toHaveText(/^\$\d+\.\d{2}$/);
  const chart = page.getByTestId('price-chart');
  await expect(chart).toBeVisible();
  expect(await chart.locator('[data-candle]').count()).toBeGreaterThanOrEqual(25);
  await expect(chart.locator('[data-earnings]').first()).toBeAttached();
  await expect(page.getByTestId('street-eps')).toHaveText(/^\$\d+\.\d{2}$/);
  await expect(page.getByTestId('decision-card')).toHaveCount(3);
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button')).toHaveCount(5);
  await noSideways(page);
});

test('chart ranges switch granularity', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  const chart = page.getByTestId('price-chart');
  await page.getByRole('button', { name: '1M' }).click();
  await expect(page.getByRole('button', { name: '1M' })).toHaveAttribute('aria-pressed', 'true');
  await expect(chart.locator('[data-candle]')).toHaveCount(21);
  await expect(page.getByText('Daily')).toBeVisible();
  await page.getByRole('button', { name: 'Tenure' }).click();
  await expect(chart.locator('[data-candle]')).toHaveCount(13);
});

test('a decision card previews its effect and records the choice', async ({ page }) => {
  await start(page);
  const first = page.getByTestId('decision-card').first();
  const title = (await first.locator('.t').textContent())!;
  await first.click();
  await expect(page.getByText('Decision 1 of 3')).toBeVisible();
  await expect(page.getByTestId('impact')).toContainText('EPS, next 4 quarters');
  await expect(page.getByTestId('impact')).toContainText('Likely Street reaction');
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

test('the quarter plays through the earnings call and "What moved the stock"', async ({ page }) => {
  await start(page);
  await page.getByTestId('close-quarter').click();
  await expect(page.getByText('Q1 earnings call')).toBeVisible();
  await expect(page.getByTestId('call-eps')).toContainText(/beat|miss/);
  await noSideways(page);
  await page.getByTestId('answer').click();
  await expect(page.getByText('Q1 results are in')).toBeVisible();
  // The rows add up to the total, and the total is the headline move.
  const pts = await page.locator('[data-testid=move-row] strong').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-pts'))));
  expect(pts.length).toBeGreaterThanOrEqual(2);
  const total = (await page.getByTestId('move-total').textContent())!.replace('−', '-');
  expect(pts.reduce((a, b) => a + b, 0) * 100).toBeCloseTo(Number(total), 0);
  const headline = (await page.getByTestId('big-move').textContent())!.replace('−', '-').replace('%', '');
  expect(Number(headline)).toBeCloseTo(Number(total), 1);
  await noSideways(page);
  await page.getByTestId('next-quarter').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q2');
});

test('a saved game resumes after a reload', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  const price = await page.getByTestId('share-price').textContent();
  await page.reload();
  await expect(page.getByTestId('continue')).toHaveText('Continue: Year 1, Q2');
  await page.getByTestId('continue').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q2');
  await expect(page.getByTestId('share-price')).toHaveText(price!);
});

test('a reload during the results picks up at "What moved the stock"', async ({ page }) => {
  await start(page);
  await page.getByTestId('close-quarter').click();
  await expect(page.getByText('Q1 earnings call')).toBeVisible();
  await page.reload();
  await page.getByTestId('continue').click();
  await expect(page.getByText('Q1 results are in')).toBeVisible();
  await page.getByTestId('next-quarter').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q2');
});

test('tabs open, and Team can start a new game', async ({ page }) => {
  await start(page);
  const nav = page.getByRole('navigation', { name: 'Sections' });
  for (const [tab, text] of [
    ['Decisions', 'Standing orders on autopilot'],
    ['Company', 'Balance sheet'],
    ['Street', 'Earnings record'],
    ['Team', 'Your executive team'],
  ] as const) {
    await nav.getByRole('button', { name: tab }).click();
    await expect(page.getByText(text)).toBeVisible();
    await noSideways(page);
  }
  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('new-game')).toContainText('Tap again');
  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('start')).toHaveText('Start as CEO');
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

test('a full 5-year tenure ends in a review', async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, 3);
  for (let q = 0; q < 20; q++) await playQuarter(page);
  await expect(page.getByText('Tenure review')).toBeVisible();
  await expect(page.getByTestId('tenure-tsr')).toHaveText(/%$/);
  await page.getByTestId('play-again').click();
  await expect(page.getByTestId('start')).toHaveText('Start as CEO');
});

test('the briefing leads with three headlines, and the chart draws the rivals', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('headline')).toHaveCount(3);
  await expect(page.getByTestId('headline').nth(0)).toContainText('Economy');
  await expect(page.getByTestId('headline').nth(1)).toContainText('Rivals');
  await expect(page.getByTestId('headline').nth(2)).toContainText('Sector');
  await expect(page.getByTestId('price-chart').locator('[data-rival]')).toHaveCount(3);
  for (const t of ['VTRL', 'OSTR', 'BRWL']) await expect(page.locator('.legend').getByText(t)).toBeVisible();
});

test('the Street tab shows the peer group and what the rivals did', async ({ page }) => {
  await start(page);
  await playQuarter(page);
  await playQuarter(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Street' }).click();
  const peers = page.getByTestId('peers');
  await expect(peers.locator('tbody tr')).toHaveCount(4);
  await expect(peers).toContainText('MCAX');
  await expect(peers).toContainText('BRWL');
  await expect(page.getByText('Vantrell Industries', { exact: true })).toBeVisible();
  await noSideways(page);
});

test('an earlier choice comes back, naming the decision', async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, 11);
  // Take the first option on every situation until something comes back.
  for (let q = 0; q < 12; q++) {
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
