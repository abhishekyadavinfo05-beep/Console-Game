import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
const capture = process.env.CAPTURES;
if (capture) mkdirSync(capture, { recursive: true });
const require = createRequire(import.meta.url);
const base = process.env.ARCADE_URL || 'http://localhost:3000';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--no-proxy-server',
  ],
});
const portrait = { width: 375, height: 740 },
  landscape = { width: 740, height: 375 };
const errors = [],
  events = [];
function watch(page) {
  page.on('pageerror', (e) => {
    console.log('Page error', e.message);
    errors.push(e.message);
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function wait(fn, description) {
  for (let i = 0; i < 100; i++) {
    if (fn()) return;
    await sleep(30);
  }
  assert.fail(description + ' ' + JSON.stringify(events.slice(-3)));
}
async function point(loc, id, offset = 0.5) {
  const b = await loc.boundingBox();
  assert.ok(b, 'Button is visible');
  return { x: b.x + b.width * offset, y: b.y + b.height * 0.5, id };
}
try {
  const pc = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(pc);
  pc.on('websocket', (s) =>
    s.on('framereceived', ({ payload }) => {
      const m = JSON.parse(payload);
      if (m.type === 'input') events.push(m);
    }),
  );
  // The render test exercises WebGL. Here keep the real simulation running in
  // real time so we can assert the controls, network and the match HUD together.
  await pc.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => {
      const r = e.detail;
      if (r.isWebGLRenderer) {
        const draw = r.render;
        r.render = function (...args) {
          if (this.getRenderTarget()) return draw.apply(this, args);
        };
      }
    });
  });
  await pc.goto(base);
  await pc.locator('[data-join-url]').waitFor();
  if ((await (await pc.request.get(base + '/api/pairing')).json()).origins.length)
    await pc.waitForFunction(
      () => !document.querySelector('[data-join-url]').dataset.joinUrl.includes('localhost'),
    );
  await pc.addScriptTag({ path: require.resolve('jsqr') });
  const join = await pc.locator('[data-join-url]').evaluate(async (svg) => {
    const img = new Image();
    img.src =
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 480;
    const g = canvas.getContext('2d');
    g.drawImage(img, 0, 0, 480, 480);
    return window.jsQR(g.getImageData(0, 0, 480, 480).data, 480, 480)?.data;
  });
  assert.equal(join, await pc.locator('[data-join-url]').getAttribute('data-join-url'));
  const code = new URL(join).searchParams.get('room');
  assert.match(code, /^\d{4}$/);
  const phone = async (viewport) => {
    const p = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
    watch(p);
    return p;
  };
  const a = await phone(portrait),
    b = await phone(landscape);
  const session = await a.context().newCDPSession(a);
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const phase = (p, v) => p.locator('main[data-phase="' + v + '"]').waitFor();
  await a.goto(join);
  await phase(a, 'lobby');
  await b.goto(new URL(join).origin + '/?mode=controller');
  await b.getByLabel('Room code').fill(code);
  await b.getByLabel('Name', { exact: true }).fill('Rhea');
  await b.getByRole('button', { name: 'Join room' }).tap();
  await phase(b, 'lobby');
  await pc.locator('.seat', { hasText: 'Rhea' }).waitFor();
  await pc.getByRole('button', { name: 'Search games' }).click();
  await pc.locator('.search input').fill('puzzle');
  await pc.locator('[data-game=relay]').waitFor();
  assert.equal(await pc.locator('[data-game]').count(), 1);
  await pc.locator('nav').getByText('Discover').click();
  if (capture) await a.screenshot({ path: capture + '/lobby.png' });
  console.log('PASS QR decode, advertised URL, manual pairing, search');
  const ids = await a.locator('[data-select]').evaluateAll((nodes) => nodes.map((n) => n.dataset.select));
  assert.equal(ids.length, 10);
  for (const id of ids) {
    console.log('Playing', id);
    const select = a.locator('[data-select="' + id + '"]');
    await select.tap();
    await a.locator('[data-select="' + id + '"][aria-pressed=true]').waitFor();
    await a.locator('footer button').tap();
    await Promise.all([phase(a, 'running'), phase(b, 'running')]);
    await pc.locator('[data-gameplay="' + id + '"]').waitFor();
    await pc.locator('.countdown').waitFor({ state: 'hidden' });
    await sleep(140);
    for (const [p, name] of [
      [a, 'portrait'],
      [b, 'landscape'],
    ]) {
      if (capture) await p.screenshot({ path: capture + '/' + id + '-' + name + '.png' });
      const invalid = await p.locator('[data-key],[data-stick]').evaluateAll((controls) =>
        controls
          .filter((el) => {
            const b = el.getBoundingClientRect();
            return (
              b.x < -1 ||
              b.right > innerWidth + 1 ||
              b.y < -1 ||
              b.bottom > innerHeight + 1 ||
              b.width < 42 ||
              b.height < 42
            );
          })
          .map((c) => c.outerHTML.slice(0, 84)),
      );
      assert.deepEqual(invalid, [], id + ' ' + name + ' ' + invalid);
    }
    events.length = 0;
    const movement = a.locator('[data-key="4"],[data-stick]');
    const isStick = await a.locator('[data-stick]').count();
    const key = await point(a.locator('[data-key="0"]'), 2);
    const moving = await movement.count();
    if (moving) {
      const left = await point(movement, 1, isStick ? 0.18 : 0.5);
      await touch('touchStart', left);
      await touch('touchStart', left, key);
    } else await touch('touchStart', key);
    await wait(() => events.some((e) => e.keys[0] && (!moving || e.x < -0.75)), id + ' pressed');
    const idA = events.find((e) => e.keys[0]).id;
    if (id === 'apex' || id === 'summit') {
      const clocks = pc.locator('.tach strong');
      assert.equal(await clocks.count(), 2);
      await pc.waitForFunction(() => Number(document.querySelector('.tach strong')?.textContent) > 1);
      assert.equal(await clocks.nth(1).textContent(), '0', 'The second driver stays stopped');
    }
    await touch('touchCancel');
    await wait(() => events.at(-1).x === 0 && events.at(-1).keys.every((k) => !k), id + ' neutral');
    await b.locator('[data-key="0"]').tap();
    await wait(() => events.some((e) => e.id !== idA && e.keys[0]), id + ' second player input');
    if (id === 'grill') {
      await a.locator('.padInfo span', { hasText: /Patty|Cheese/ }).waitFor({ timeout: 3500 });
      for (const k of (await a.locator('.padInfo span').innerText()).includes('Patty') ? [0, 1, 2] : [1, 2]) {
        await a.locator('[data-key="' + k + '"]').tap();
        await sleep(105);
      }
      await a.getByText('1 served', { exact: true }).waitFor({ timeout: 2400 });
    }
    if (id === 'coast') {
      await b.reload();
      await phase(b, 'paused');
      await phase(a, 'paused');
      await a.getByText('Resume', { exact: true }).tap();
      await phase(b, 'running');
      assert.equal(await pc.locator('.scorebar>div').count(), 4);
    }
    await a.getByLabel('Pause', { exact: true }).tap();
    await phase(b, 'paused');
    await a.getByText('Return to lobby').tap();
    await phase(b, 'lobby');
    console.log('PASS', id, 'touch and reset, two seats, both orientations');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
