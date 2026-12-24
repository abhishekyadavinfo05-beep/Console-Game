// Run against a built console with its real HTTP and WebSocket server.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
const base = process.env.ARCADE_URL || 'http://localhost:3000';
const software = process.env.SOFTWARE_GL === '1';
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: software
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage']
    : [],
});
const errors = [];
const events = [];
function watch(page, label) {
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(label + ' ' + e.stack));
  page.on('console', (msg) => {
    if (/Shader Error|WebGL: INVALID|Uncaught|THREE.WebGLProgram/.test(msg.text()))
      errors.push(label + ' ' + msg.text());
  });
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string' && payload.startsWith('{'))
        events.push({ label, ...JSON.parse(payload) });
    }),
  );
}
try {
  const host = await browser.newPage({ viewport: { width: 1120, height: 746 } });
  watch(host, 'host');
  // Track submissions from the current context, not just canvas creation.
  await host.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const clear = gl.clear;
    gl.clear = function (...args) {
      if (this.canvas.isConnected && !this.isContextLost()) {
        const counter = Number(this.canvas.dataset.frames || 0);
        this.canvas.dataset.frames = String(counter + 1);
      }
      return clear.apply(this, args);
    };
  });
  await host.goto(base);
  const catalog = host.locator('[data-game]');
  await catalog.first().waitFor();
  const ids = await catalog.evaluateAll((items) => [...new Set(items.map((e) => e.dataset.game))]);
  assert.equal(ids.length, 33);
  const filter = process.argv.slice(2);
  const selected = filter.length ? filter : ids;
  const phones = [];
  if (!process.env.SOLO) {
    const url = await host.locator('a[href*="?room="]').first().getAttribute('href');
    assert.match(url, /\?room=\d+/);
    for (const name of ['Coral', 'Mint']) {
      const pad = await browser.newPage({
        viewport: { width: 844, height: 390 },
        isMobile: true,
        hasTouch: true,
      });
      watch(pad, name);
      await pad.addInitScript((n) => localStorage.setItem('playcast_name', n), name);
      await pad.goto(url);
      await pad.locator('[data-controller-phase="LOBBY"]').waitFor();
      phones.push(pad);
    }
    await host.getByText('2 / 8 Joined').first().waitFor();
    assert.equal(events.filter((e) => e.type === 'controller:joined').length, 2);
    console.log('PASS paired two touch controllers over WebSocket');
  }
  for (const id of selected) {
    console.log('Starting', id);
    assert.ok(ids.includes(id), id);
    events.length = 0;
    await host
      .locator('[data-game="' + id + '"]')
      .first()
      .click();
    for (const pad of phones) await pad.locator('[data-controller-game="' + id + '"]').waitFor();
    await host.getByText('Start Match', { exact: true }).click();
    await host.locator('main h1').first().waitFor();
    for (const pad of phones)
      await pad.locator('[data-controller-phase="PLAYING"][data-controller-game="' + id + '"]').waitFor();
    await host.waitForFunction(() =>
      [...document.querySelectorAll('canvas')].some(
        (c) => Number(c.dataset.frames) >= 2 && c.getBoundingClientRect().width > 120 && c.height > 50,
      ),
    );
    if (id === 'goal-rush' && phones.length) {
      for (const pad of phones) await pad.getByText('KICK', { exact: true }).first().tap();
      await host.waitForTimeout(300);
      const kicks = events.filter(
        (e) => e.type === 'host:player_input' && e.input.button === 'KICK' && e.input.pressed,
      );
      assert.equal(new Set(kicks.map((e) => e.playerId)).size, 2);
    }
    const frames = await host.locator('canvas[data-frames]').first().getAttribute('data-frames');
    await host.keyboard.down('ArrowRight');
    await host.keyboard.press('Space');
    await host.keyboard.press('1');
    await host.waitForFunction(
      (previous) => Number(document.querySelector('canvas[data-frames]')?.dataset.frames) >= previous + 2,
      Number(frames),
    );
    await host.keyboard.up('ArrowRight');
    if (process.env.CAPTURES) await host.screenshot({ path: process.env.CAPTURES + '/' + id + '.png' });
    assert.deepEqual(errors, []);
    await host.getByText('Lobby', { exact: true }).first().click();
    await catalog.first().waitFor();
    for (const pad of phones) await pad.locator('[data-controller-phase="LOBBY"]').waitFor();
    await host.locator('canvas[data-frames]').first().waitFor({ state: 'detached' });
    console.log('PASS', id);
  }
  assert.deepEqual(errors, []);
  console.log('PASS', selected.length, 'matches');
} catch (e) {
  console.error(errors.slice(0, 4));
  throw e;
} finally {
  await browser.close();
}
