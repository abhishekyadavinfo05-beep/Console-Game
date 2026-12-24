// Simulation pass. The separate arcade test checks live GPU frames and paired
// controllers. Here we advance a fixed browser clock and skip GPU submissions
// to exercise whole matches on a CPU-only runner.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 760 } });
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => {
      if (e.detail.isWebGLRenderer) e.detail.render = () => {};
    });
    const pending = new Map();
    let now = 0,
      idx = 0;
    window.requestAnimationFrame = (callback) => {
      pending.set(++idx, callback);
      return idx;
    };
    window.cancelAnimationFrame = (id) => pending.delete(id);
    performance.now = () => now;
    // Supply repeatable input and bot choices. No scores or game state are injected.
    let seed = 123;
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    function key(code, down) {
      const key = code === 'Space' ? ' ' : code.replace('Digit', '');
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key }));
    }
    window.simulate = (id, frame) => {
      const canvas = document.querySelector('canvas:not([data-arcade])');
      const box = canvas?.getBoundingClientRect();
      for (let i = frame; i < frame + 150; i++) {
        now += 1000 / 30;
        if (i % 32 === 0) {
          key('Space', true);
          key('Digit' + (((i / 32) % 4) + 1), true);
          key('ArrowRight', i % 128 === 0);
          key('ArrowLeft', i % 128 === 64);
          if (id === 'castle-siege' && canvas) {
            const drag = (type) =>
              canvas.dispatchEvent(
                new PointerEvent(type, {
                  bubbles: true,
                  clientX: box.x + box.width * (type === 'pointerdown' ? 0.53 : 0.45),
                  clientY: box.y + box.height * (type === 'pointerdown' ? 0.5 : 0.62),
                }),
              );
            drag('pointerdown');
            drag('pointerup');
          }
        }
        if (i % 32 === 23) key('Space', false);
        const batch = Array.from(pending.values());
        pending.clear();
        for (const cb of batch) cb(now);
        if (!pending.size) break;
      }
    };
  });
  await page.goto(process.env.ARCADE_URL || 'http://localhost:3000');
  const catalog = page.locator('[data-game]');
  await catalog.first().waitFor();
  const ids =
    process.argv.length > 2
      ? process.argv.slice(2)
      : await catalog.evaluateAll((items) => [...new Set(items.map((e) => e.dataset.game))]);
  const failures = [];
  for (const id of ids) {
    await page
      .locator('[data-game="' + id + '"]')
      .first()
      .click();
    await page.getByText('Start Match', { exact: true }).click();
    await page.locator('canvas').first().waitFor();
    await page.waitForTimeout(50);
    const done = page.getByText('Play Again', { exact: true });
    for (let frame = 0; frame < (id === 'castle-siege' ? 18000 : 9000); frame += 150) {
      await page.evaluate(([id, f]) => window.simulate(id, f), [id, frame]);
      await page.waitForTimeout(10);
      if ((await done.isVisible()) || errors.length) break;
    }
    const status = await page.locator('main').innerText();
    if (
      !(await done.isVisible()) ||
      !status.includes('Player 1') ||
      /NaN|Infinity/.test(status) ||
      errors.length
    ) {
      console.error('FAIL', id, status.slice(0, 300), errors.splice(0, 3));
      failures.push(id);
    } else console.log('PASS', id, status.split('Final Results').at(-1).trim().split('\n')[0]);
    await page.getByText('Lobby', { exact: true }).first().click();
    await catalog.first().waitFor();
  }
  assert.deepEqual(failures, []);
  console.log('PASS', ids.length, 'completed matches');
} finally {
  await browser.close();
}
