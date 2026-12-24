// One local PC, one phone at the address advertised by its QR, and a real
// socket reconnect. Rendering is covered by the separate arcade test.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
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
  const base = process.env.ARCADE_URL || 'http://localhost:3000';
  const host = await browser.newPage({ viewport: { width: 1400, height: 890 } });
  const pad = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  for (const page of [host, pad]) page.on('pageerror', (e) => errors.push(e.message));
  await host.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => {
      if (e.detail.isWebGLRenderer) e.detail.render = () => {};
    });
    window.events = [];
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', (e) => {
          const msg = JSON.parse(e.data);
          if (msg.type === 'host:player_input') window.events.push(msg);
        });
      }
    };
  });
  await pad.addInitScript(() => {
    window.seats = [];
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        window.padSocket = this;
        this.addEventListener('message', (e) => {
          const msg = JSON.parse(e.data);
          if (msg.type === 'controller:joined') window.seats.push(msg.player.id);
        });
      }
    };
  });
  await host.goto(base);
  const origins = (await (await host.request.get(base + '/api/pairing')).json()).origins;
  if (origins.length)
    await host.waitForFunction(
      (origin) => document.querySelector('[data-join-url]')?.dataset.joinUrl.startsWith(origin + '/'),
      origins[0],
    );
  const url = await host.locator('svg[data-join-url]').getAttribute('data-join-url');
  const phoneOrigin = new URL(url).origin;
  if (origins.length) {
    assert.equal(phoneOrigin, origins[0]);
    assert.deepEqual((await (await host.request.get(phoneOrigin + '/api/pairing')).json()).origins, []);
  }
  await pad.goto(url);
  await pad.locator('[data-controller-phase="LOBBY"]').waitFor();
  assert.equal(await pad.locator('[data-select-game]').count(), 33);
  assert.equal(await pad.locator('canvas').count(), 0);
  console.log('PASS automatic join and game list over', origins.length ? 'LAN' : 'same origin');
  const capture = async (name, page = pad) => {
    if (process.env.CAPTURES) await page.screenshot({ path: process.env.CAPTURES + '/' + name + '.png' });
  };
  await capture('pc', host);
  await capture('leader');
  await pad.locator('[data-select-game="paint-stampede"]').tap();
  await pad.getByText('START PAINT STAMPEDE', { exact: true }).tap();
  await host.locator('[data-festival="paint-stampede"] canvas').waitFor();
  await pad.locator('[data-controller-phase="PLAYING"]').waitFor();
  const stick = pad.locator('[data-control="stick"]'),
    splash = pad.locator('[data-control="BOOST"]');
  await stick.waitFor();
  await splash.waitFor();
  await capture('vertical');
  const checkBounds = async () => {
    for (const control of [stick, splash]) {
      const box = await control.boundingBox(),
        size = pad.viewportSize();
      assert.ok(
        box.width >= 96 &&
          box.height >= 96 &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= size.width &&
          box.y + box.height <= size.height,
        JSON.stringify(box),
      );
    }
  };
  await checkBounds();
  await pad.setViewportSize({ width: 844, height: 390 });
  await pad.waitForTimeout(300);
  await checkBounds();
  await capture('landscape');
  const client = await pad.context().newCDPSession(pad);
  const a = await stick.boundingBox(),
    b = await splash.boundingBox();
  const finger = { x: a.x + a.width * 0.85, y: a.y + a.height * 0.5, id: 1 };
  const thumb = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 2 };
  const dispatch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  await dispatch('touchStart', [finger]);
  await dispatch('touchStart', [finger, thumb]);
  await host.waitForFunction(
    () =>
      window.events.some((e) => e.input.dx > 0.85) && window.events.some((e) => e.input.button === 'BOOST'),
  );
  await dispatch('touchCancel', []);
  await host.waitForFunction(() => window.events.at(-1)?.input.dx === 0);
  console.log('PASS portrait and landscape, two simultaneous fingers, cancel release');
  const canvas = await host.locator('canvas').first().elementHandle();
  await pad.evaluate(() => window.padSocket.close());
  await pad.waitForFunction(() => window.seats.length === 2);
  const ids = await pad.evaluate(() => window.seats);
  assert.equal(ids[0], ids[1]);
  await pad.reload();
  await pad.locator('[data-controller-phase="PLAYING"]').waitFor();
  assert.equal(await pad.evaluate(() => window.seats[0]), ids[0]);
  assert.ok(await canvas.evaluate((c) => c.isConnected));
  await pad.getByLabel('Controller Menu').tap();
  await pad.getByText('Change Game (Lobby)').tap();
  await host.locator('[data-game]').first().waitFor();
  await pad.locator('[data-controller-phase="LOBBY"]').waitFor();
  await pad.locator('[data-select-game="gt-horizon"]').tap();
  await pad.getByText(/^START GT HORIZON/).tap();
  const left = pad.locator('[data-control="LEFT"]'),
    nitro = pad.locator('[data-control="NITRO"]');
  await left.waitFor();
  await nitro.waitFor();
  await capture('race');
  const point = async (el, id) => {
    const b = await el.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  };
  const steering = await point(left, 1),
    boost = await point(nitro, 2);
  await dispatch('touchStart', [steering]);
  await dispatch('touchStart', [steering, boost]);
  await host.waitForFunction(() =>
    window.events.some(({ input }) => input.steerAngle === -1 && input.gas && input.nitro),
  );
  await dispatch('touchEnd', []);
  await host.waitForFunction(
    () => window.events.at(-1)?.input.steerAngle === 0 && !window.events.at(-1)?.input.nitro,
  );
  await pad.getByLabel('Controller Menu').tap();
  await pad.getByText('Change Game (Lobby)').tap();
  await pad.locator('[data-controller-phase="LOBBY"]').waitFor();
  console.log('PASS simultaneous auto gas, steering and nitro, then release');
  await pad.getByLabel('Controller Menu').tap();
  await pad.getByText('Leave Room', { exact: true }).tap();
  await host.getByText('0 / 8 Joined', { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'PASS reconnect and reload restored same player and match, leader returned everyone to lobby and left',
  );
} finally {
  await browser.close();
}
