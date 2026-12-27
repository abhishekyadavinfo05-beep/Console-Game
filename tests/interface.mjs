import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = process.env.ARCADE_URL || 'http://localhost:3000';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--no-proxy-server', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(root + '/?mode=screen');
  const cards = page.locator('[data-game]');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 10);
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 768 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      'overflow at ' + width,
    );
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await button('Next game').click();
  await page.locator('[data-feature=summit]').waitFor();
  await button('How to play').click();
  await page.getByRole('dialog', { name: 'Summit Rally' }).waitFor();
  await page.locator('.credits summary').click();
  assert.match(await page.locator('.credits p').innerText(), /CC BY 4.0/);
  await page.keyboard.press('Escape');
  await button('Connection help').click();
  assert.match(await page.locator('dialog').innerText(), /mode=controller/);
  await button('Close').click();
  await button('Settings').click();
  await page.getByLabel('Graphics').selectOption('Performance');
  await page.getByLabel('Sound effects').uncheck();
  await page.getByLabel('Camera motion').uncheck();
  await button('Done').click();
  await page.reload();
  await button('Settings').click();
  assert.equal(await page.getByLabel('Graphics').inputValue(), 'Performance');
  assert.equal(await page.getByLabel('Camera motion').isChecked(), false);
  assert.equal(await page.getByLabel('Sound effects').isChecked(), false);
  await button('Done').click();
  await button('Library').click();
  await button('Racing').click();
  assert.deepEqual(await cards.evaluateAll((nodes) => nodes.map((n) => n.dataset.game)), [
    'apex',
    'summit',
    'coast',
  ]);
  await button('Co-op').click();
  assert.equal(await cards.count(), 3);
  await button('Platformers').click();
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.first().getAttribute('data-game'), 'vault');
  await button('All games').click();
  await page.getByPlaceholder('Search games or genres').fill('no such game');
  await button('Show all games').click();
  assert.equal(await cards.count(), 10);
  await button('Leaderboard').click();
  await page.getByLabel('Leaderboard game').selectOption('owl');
  await button('Play Hocus Focus').waitFor();
  await button('Discover').click();
  await button('Play with keyboard').click();
  await button('Remove keyboard').click();
  await button('Play with keyboard').waitFor();
  await button('Fullscreen').click();
  await page.waitForFunction(() => !!document.fullscreenElement);
  await button('Fullscreen').click();
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.deepEqual(errors, []);
  console.log(
    'PASS console layout, featured game, instructions, pairing help, persisted settings, category filters, empty search, leaderboard, keyboard seat and fullscreen',
  );
} finally {
  await browser.close();
}
