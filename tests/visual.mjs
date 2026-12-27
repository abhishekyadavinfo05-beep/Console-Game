// Preserve the real WebGL submissions for sampled frames, accelerate only
// the gaps between them. No game state, score or material is injected.
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
const guests = [];
import { chromium } from 'playwright';
import { existsSync, mkdirSync } from 'node:fs';
const capture = process.env.CAPTURES;
if (capture) mkdirSync(capture, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--no-proxy-server',
  ],
});
try {
  const p = await browser.newPage({ viewport: { width: 1152, height: 720 } });
  // Sample only the inner playfield so the dark HUD cannot mask whiteout.
  async function inspectFrame(id, suffix = '') {
    const screenshot = await p.screenshot(capture ? { path: capture + '/' + id + suffix + '.png' } : {});
    const stats = await p.evaluate(async (encoded) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 224;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 88, 1152, 536, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const n = data.length / 4;
      let sum = 0,
        squares = 0,
        white = 0;
      for (let i = 0; i < data.length; i += 4) {
        const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        sum += luma;
        squares += luma * luma;
        if (luma > 0.97) white++;
      }
      return { mean: sum / n, contrast: Math.sqrt(squares / n - (sum / n) ** 2), white: white / n };
    }, screenshot.toString('base64'));
    const label = id + suffix + ' ' + JSON.stringify(stats);
    assert.ok(stats.mean > 0.08 && stats.mean < 0.8 && stats.contrast > 0.065 && stats.white < 0.035, label);
    return stats;
  }
  const errors = [];
  p.on('pageerror', (e) => {
    console.log('Error', e.message);
    errors.push(e.message);
  });
  p.on('console', (m) => {
    if (/Shader Error|WebGL: INVALID|Uncaught|THREE.WebGLProgram|NaN|ERROR|TypeError/.test(m.text())) {
      console.log('Error', m.text().slice(0, 200));
      errors.push(m.text().slice(0, 140));
    }
  });
  await p.addInitScript((high) => {
    if (high) localStorage.quality = 'High';
    window.framesDrawn = 0;
    let n = 0,
      now = 0,
      request = 0;
    const q = new Map();
    performance.now = () => now;
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => {
      const r = e.detail;
      if (!r.isWebGLRenderer) return;
      const draw = r.render;
      r.render = function (scene, camera) {
        if (this.getRenderTarget()) return draw.call(this, scene, camera);
        if (!window.draw) return;
        draw.call(this, scene, camera);
        window.framesDrawn++;
        window.metrics = { triangles: this.info.render.triangles, draws: this.info.render.calls };
      };
    });
    window.requestAnimationFrame = (f) => {
      q.set(++request, f);
      return request;
    };
    window.cancelAnimationFrame = (id) => q.delete(id);
    window.step = (frames, render = true, events = false) => {
      const key = (code, d) =>
        window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code, bubbles: true }));
      for (let i = 0; i < frames; i++) {
        window.draw = render && i === frames - 1;
        if (events) {
          if (n % 20 === 0) {
            key('Space', true);
            key('Digit' + (((n / 20) % 4) + 1), true);
          }
          if (n % 20 === 4) {
            key('Space', false);
            for (let j = 1; j <= 4; j++) key('Digit' + j, false);
          }
          if (n % 90 === 0) {
            key('ArrowLeft', false);
            key('ArrowRight', true);
          }
          if (n % 90 === 45) {
            key('ArrowRight', false);
            key('ArrowLeft', true);
          }
        }
        n++;
        now += 1000 / 30;
        const tasks = Array.from(q.values());
        q.clear();
        tasks.forEach((f) => f(now));
      }
      window.draw = false;
      return [window.framesDrawn, window.metrics];
    };
  }, !!process.env.HIGH);
  await p.goto(process.env.ARCADE_URL || 'http://localhost:3000');
  const cards = p.locator('[data-game]');
  await cards.first().waitFor();
  const ids = await cards.evaluateAll((c) => c.map((e) => e.dataset.game));
  assert.equal(ids.length, 10);
  if (process.env.PARTY) {
    const seats = process.env.PARTY === 'pair' ? 2 : 8;
    const code = await p.locator('.digits').innerText();
    for (let i = 0; i < seats; i++) {
      const ws = new WebSocket(p.url().replace(/^http/, 'ws').split('?')[0] + 'ws');
      guests.push(ws);
      await once(ws, 'open');
      ws.send(
        JSON.stringify({
          type: 'join',
          token: randomUUID(),
          code,
          name: ['Aurora', 'Flamingo', 'Hiro', 'Edison', 'Asha', 'Jasper', 'Rin', 'Sunny'][i],
        }),
      );
      await once(ws, 'message');
    }
    await p
      .locator('.seat')
      .nth(seats - 1)
      .waitFor();
  }
  for (const id of process.argv.length > 2 ? process.argv.slice(2) : ids) {
    console.log('Starting', id);
    await p.locator('[data-game="' + id + '"]').click();
    await p.locator('dialog .primary').click();
    await p.locator('[data-gameplay="' + id + '"] canvas').waitFor();
    await p.locator('.countdown').waitFor({ timeout: 25000 });
    await p.waitForTimeout(220);
    const count = await p.evaluate(() => window.framesDrawn);
    const driving = id === 'apex' || id === 'summit';
    if (driving && !guests.length) await p.keyboard.down('ArrowUp');
    if (driving && guests.length) {
      for (const ws of guests) ws.send(JSON.stringify({ type: 'pad', keys: [true, false], x: 0 }));
      await p.waitForTimeout(150);
    }
    const [next, metrics] = await p.evaluate(() => window.step(135));
    await p.waitForTimeout(250);
    assert.equal(next, count + (driving && guests.length ? guests.length : 1));
    assert.ok(metrics.triangles > 1000 && metrics.draws > 5);
    assert.equal(await p.locator('.countdown').count(), 0);
    if (driving) {
      const speeds = await p.locator('.tach strong').allTextContents();
      assert.equal(speeds.length, guests.length || 1);
      assert.ok(
        speeds.every((km) => Number(km) > 5),
        speeds.join(','),
      );
      if (guests.length) {
        guests[0].send(JSON.stringify({ type: 'pad', keys: [false, true], x: -0.5 }));
        await p.waitForTimeout(150);
      }
    }
    const first = await inspectFrame(id);
    await p.evaluate(() => window.step(77, true, true));
    if (driving && guests.length) {
      const speeds = (await p.locator('.tach strong').allTextContents()).map(Number);
      assert.ok(speeds[0] < speeds[1], 'Braking and accelerating affect separate players');
    }
    const action = await inspectFrame(id, '-action');
    console.log(
      'Lighting',
      id,
      'peak near-white area (%)',
      (100 * Math.max(first.white, action.white)).toFixed(3),
    );
    if (process.env.FINISH) {
      for (let i = 0; i < 32; i++) {
        await p.evaluate(() => window.step(150, false, true));
        await p.waitForTimeout(60);
        if (await p.locator('.result').isVisible()) break;
      }
      const result = await p.locator('.result').innerText({ timeout: 4000 });
      assert.ok(result && !/NaN|Infinity/.test(result), result);
      console.log('Results', result.split('\n').slice(0, 3).join(' '));
      await p.locator('.result .secondary').click();
    } else {
      await p.locator('[aria-label=Pause]').click();
      await p.locator('.pause .secondary').last().click();
    }
    await p.keyboard.up('ArrowUp');
    await cards.first().waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS', id, metrics);
  }
} finally {
  guests.forEach((s) => s.close());
  await browser.close();
}
