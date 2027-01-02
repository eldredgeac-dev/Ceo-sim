import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';

const start = async (page: Page, seed = 7) => {
  await page.goto(`/?seed=${seed}`);
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await page.getByTestId('accept-job').click();
  await expect(page.getByTestId('quarter-label')).toBeVisible();
};
const playQuarter = async (page: Page) => {
  await page.getByTestId('close-quarter').click();
  await page.getByTestId('deck-skip').click();
  await page.getByTestId('next-quarter').click();
  await expect(page.getByTestId('quarter-label')).toBeVisible();
};
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
/** Put a save where the game looks for its autosave, before the game opens. */
const inject = async (page: Page, json: string) => {
  await page.goto('/icon.svg');
  await page.evaluate(
    (text) =>
      new Promise<void>((done, fail) => {
        const r = indexedDB.open('the-street', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('saves');
        r.onerror = () => fail(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(text, 'current');
          tx.oncomplete = () => (r.result.close(), done());
        };
      }),
    json,
  );
  await page.goto('/');
};
const old = () => gunzipSync(readFileSync(new URL('../tests/fixtures/save-v20.json.gz', import.meta.url))).toString();

test('slots: save with a name, play on, save over with a warning, load the earlier game, delete', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('saved-at')).toHaveText(/^Saved \d+:\d\d [AP]M$/);
  await page.getByTestId('saved-at').click();
  await expect(page.getByTestId('autosave')).toContainText('Saved');
  const slot = (n: number) => page.locator(`[data-slot="slot-${n}"]`);
  await slot(1).getByTestId('slot-save').click();
  await page.getByTestId('slot-name').fill('Day one');
  await page.getByTestId('slot-yes').click();
  await expect(slot(1)).toContainText('Day one');
  await noSideways(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await playQuarter(page);
  await page.getByTestId('saved-at').click();
  await slot(2).getByTestId('slot-save').click();
  await page.getByTestId('slot-yes').click();
  await expect(slot(2)).toContainText('Year 1, Q2');
  // Over the second slot: it warns, and cancelling changes nothing.
  await slot(2).getByTestId('slot-over').click();
  await expect(slot(2)).toContainText('for good');
  await slot(2).getByRole('button', { name: 'Cancel' }).click();
  await expect(slot(2)).toContainText('Year 1, Q2');
  // Load the first: it says what it replaces.
  await slot(1).getByTestId('slot-load').click();
  await expect(slot(1)).toContainText('replaces the game you’re playing');
  await slot(1).getByTestId('slot-yes').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 1, Q1');
  // The slots outlive a reload, and a delete asks first.
  await page.reload();
  await page.getByTestId('open-saves').click();
  await slot(1).getByTestId('slot-delete').click();
  await slot(1).getByTestId('slot-yes').click();
  await expect(slot(1)).toContainText('Slot 1 is empty');
  await expect(slot(2)).toContainText('Year 1, Q2');
});

test('a game goes out as a file and comes back on another device', async ({ page, browser }) => {
  await start(page);
  await playQuarter(page);
  await page.getByTestId('saved-at').click();
  // No share sheet in a test browser: it downloads.
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-now').click()]);
  expect(file.suggestedFilename()).toMatch(/^the-street-.*year-1-q2\.json$/);
  const path = (await file.path())!;
  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await other.goto('/');
  await other.getByTestId('open-saves').click();
  await other.getByTestId('import-file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(other.getByTestId('save-said')).toContainText('isn’t a saved game');
  await other.getByTestId('import-file').setInputFiles(path);
  await other.getByTestId('put-slot-1').click();
  await other.locator('[data-slot="slot-1"]').getByTestId('slot-load').click();
  await expect(other.getByTestId('quarter-label')).toHaveText('Year 1, Q2');
  await other.close();
});

test('a game from before the update carries on, and one that can’t is explained and kept', async ({ page }) => {
  await inject(page, old());
  await page.getByTestId('continue').click();
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 2, Q3');
  await playQuarter(page);
  await expect(page.getByTestId('quarter-label')).toHaveText('Year 2, Q4');
  await inject(page, old().replace('"version":20', '"version":12'));
  await expect(page.getByTestId('lost-save')).toContainText('can’t be continued');
  await expect(page.getByTestId('lost-save')).toContainText('much older version');
  // A new career leaves it alone.
  await page.getByTestId('start').click();
  await page.getByTestId('who-operations').click();
  await page.getByTestId('accept-job').click();
  await page.reload();
  await page.getByTestId('open-saves').click();
  await expect(page.getByTestId('kept-why')).toBeVisible();
  await page.locator('[data-slot^="kept-"]').getByTestId('slot-load').click();
  await page.locator('[data-slot^="kept-"]').getByTestId('slot-yes').click();
  await expect(page.getByTestId('save-said')).toContainText('still kept');
  await noSideways(page);
});

test('where the money goes: every line opens, compares three ways, and shows each bond', async ({ page }) => {
  await start(page);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await expect(page.getByTestId('costs-link')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Briefing' }).click();
  await page.getByTestId('close-quarter').click();
  // EPS on the slides is EPS on the statement.
  const slide = await page.locator('[data-testid="slide"]').allTextContents();
  await page.getByTestId('deck-skip').click();
  await page.getByTestId('next-quarter').click();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Company' }).click();
  await page.getByTestId('costs-link').click();
  const eps = (await page.getByTestId('line-eps').locator('.line-now b').textContent())!;
  expect(slide.join(' ')).toContain(eps);
  for (const against of ['quarter', 'year', 'rivals']) {
    await page.getByTestId(`against-${against}`).click();
    for (const id of ['sales', 'cogs', 'gross', 'sga', 'rd', 'depreciation', 'operating', 'interest', 'tax', 'profit', 'eps']) {
      await page.getByTestId(`line-${id}`).click();
      await expect(page.getByTestId('line-detail')).toHaveAttribute('data-line', id);
      await noSideways(page);
    }
  }
  await page.getByTestId('line-interest').click();
  await expect(page.getByTestId('interest-debt').locator('tbody tr')).toHaveCount(6);
  await expect(page.getByTestId('interest-debt')).toContainText('fixed');
  await expect(page.getByTestId('interest-debt')).toContainText('floating');
});
