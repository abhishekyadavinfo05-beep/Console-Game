import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1490, height: 920 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.ARCADE_URL || 'http://localhost:3000');
  const link = await page.locator('[data-join-url]').getAttribute('data-join-url');
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('jsqr') });
  const decoded = await page
    .locator('svg[data-join-url]')
    .first()
    .evaluate(async (svg) => {
      const image = new Image();
      image.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 640;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 640, 640);
      ctx.drawImage(image, 64, 64, 512, 512);
      return window.jsQR(ctx.getImageData(0, 0, 640, 640).data, 640, 640)?.data;
    });
  assert.equal(decoded, link);
  console.log('PASS room QR decodes to controller link');
  await page.locator('[data-game="babel-tower"]').click();
  await page.getByText('Start Match', { exact: true }).click();
  const canvas = await page.locator('canvas').first().elementHandle();
  await page.getByText('Phone Pad', { exact: true }).click();
  await page.getByText('CONNECT CONTROLLER', { exact: true }).click();
  await page
    .locator('aside')
    .getByText(/YOUR TURN/)
    .waitFor();
  await page.getByText('DROP BLOCK', { exact: true }).click();
  await page.getByText('WAITING TURN...', { exact: true }).waitFor();
  assert.ok(await canvas.evaluate((c) => c.isConnected));
  assert.deepEqual(errors, []);
  console.log('PASS embedded pad joined after kickoff, played one turn and kept the live canvas');
} finally {
  await browser.close();
}
