import * as T from 'three';
import { type Stage, clamp } from '../stage';
import { sound } from '../../connection';
import { Race, Driver, clock } from './physics';
import { powertrain } from './engine';
import { landscape, labelMap } from './world';
import { routeMap } from './map';
import { vehicle } from './car';

function dashboard(
  s: Stage,
  race: Race,
  d: Driver,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  const panel = document.createElement('div');
  panel.className = 'telemetry';
  Object.assign(panel.style, {
    left: left * 100 + '%',
    top: top * 100 + '%',
    width: width * 100 + '%',
    height: height * 100 + '%',
  });
  panel.style.setProperty('--driver', d.player.color);
  panel.innerHTML =
    '<div class="motorName"><b></b><small></small></div><div class="pace"></div><div class="tach"><strong></strong> <em>KM/H</em> <b></b><div><i></i></div></div>';
  const name = panel.querySelector('b')!,
    time = panel.querySelector('small')!,
    nav = panel.querySelector('.pace')!,
    speed = panel.querySelector('strong')!,
    gear = panel.querySelector('.tach b')!,
    rpm = panel.querySelector('i')!;
  s.labels.append(panel);
  const put = (node: Element, str: string) => {
    if (node.textContent !== str) node.textContent = str;
  };
  const plot = s.room.roster.length <= 2 ? routeMap(panel, race, d) : null;
  return (t: number) => {
    plot?.();
    const rms = Math.round(d.speed * 3.6);
    const next = race.road.gates[d.gate];
    put(
      name,
      d.player.name +
        '  /  ' +
        (race.road.dirt ? d.hits + ' clear' : 'P' + d.place + ' of ' + race.field.length),
    );
    put(
      time,
      clock((d.finish || t) + d.penalty) +
        (race.road.dirt ? '  +' + d.penalty + 's' : '   LAP ' + d.lap + ' / 2'),
    );
    put(speed, '' + rms);
    put(gear, '' + d.gear);
    rpm.style.transform = 'scaleX(' + clamp(d.rpm / 8100, 0, 1).toFixed(2) + ')';
    const warning = d.advice + 2 < d.speed;
    nav.classList.toggle('slow', warning && !d.finish);
    const note = d.finish
      ? 'Finished  ' + clock(d.finish + d.penalty)
      : d.flashUntil > t
        ? d.flash
        : rms < 2
          ? 'Hold Gas'
          : warning
            ? 'Brake  ' + (d.turn > 0 ? '↱' : '↰') + '  ' + Math.round(d.advice * 3.6)
            : next
              ? (next.x > 0 ? 'Gate  →' : '←  Gate') + '   ' + Math.max(0, Math.round(next.s - d.s)) + ' m'
              : Math.abs(d.turn) > 0.009
                ? d.turn > 0
                  ? '↱  Right'
                  : '↰  Left'
                : '';
    put(nav, note);
  };
}
export function motor(s: Stage) {
  const dirt = s.game.id === 'summit';
  if (!dirt) s.bots(5, 1);
  const race = new Race(dirt ? 'summit' : 'apex', s.people, (d, type) => {
    const p = race.road.point(d.s, d.x);
    if (type === 'contact') s.burst(p.x, p.y + 0.37, p.z, dirt ? 0x9d7250 : 0xffbf52, 18, 7);
    if (d.player.cpu) return;
    s.buzz(d.player);
    sound(
      type === 'contact'
        ? 'crash'
        : type === 'miss'
          ? 'hit'
          : type === 'finish'
            ? 'crowd'
            : type === 'gate'
              ? 'turn'
              : 'rush',
    );
  });
  const { road } = race;
  s.seconds = race.cutoff;
  landscape(s, road, s.textures);
  const motorSound = powertrain(s, dirt);
  const cars = race.field.map((d) => vehicle(s, d, road));
  const count = s.room.roster.length;
  const columns = count <= 1 ? 1 : count <= 4 ? 2 : count <= 6 ? 3 : 4,
    rows = Math.ceil(count / columns);
  const views = race.field
    .filter((d) => !d.player.cpu)
    .map((d, i) => {
      const row = Math.floor(i / columns),
        col = i % columns;
      const n = Math.min(columns, count - row * columns);
      const left = col / n,
        top = row / rows,
        width = 1 / n,
        height = 1 / rows;
      return {
        d,
        cam: new T.PerspectiveCamera(56, ((16 / 9) * width) / height, 0.12, 490),
        left,
        top,
        width,
        height,
        display: dashboard(s, race, d, left, top, width, height),
        look: new T.Vector3(),
        first: true,
      };
    });
  if (count > 2) s.renderer.shadowMap.enabled = false;
  const pos = new T.Vector3(),
    target = new T.Vector3(),
    extent = new T.Vector2();
  const dustMap = labelMap(96, 96, (g) => {
    const opacity = g.createRadialGradient(48, 48, 0, 48, 48, 47);
    opacity.addColorStop(0, '#ffffffa8');
    opacity.addColorStop(1, '#ffffff00');
    g.fillStyle = opacity;
    g.fillRect(0, 0, 96, 96);
  });
  const clouds = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: dirt ? 0xceaa7f : 0xb1bac5,
      map: dustMap,
      transparent: true,
      opacity: dirt ? 0.34 : 0.27,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    24,
  );
  clouds.frustumCulled = false;
  s.scene.add(clouds);
  const m = new T.Matrix4();
  const sun = new T.Vector3(-16, 23, -13);
  let lastDisplay = -1;
  s.renderViews = (dt) => {
    motorSound(race.field[0]);
    const r = s.renderer;
    const refresh = s.time - lastDisplay > 0.055 || s.time === 0;
    if (refresh) lastDisplay = s.time;
    r.getSize(extent);
    if (count > 1) r.setScissorTest(true);
    for (const view of views) {
      const { d, cam, look, left, top, width, height } = view;
      if (refresh) view.display(s.time);
      const behind = road.point(d.s - (dirt ? 6.85 : 6.52), d.x * 0.9),
        ahead = road.point(d.s + 7.4, d.x * 0.48);
      const smooth = view.first || !s.motion ? 1 : 1 - Math.exp(-dt * 19);
      pos.set(behind.x, behind.y + (dirt ? 2.73 : 2.19), behind.z);
      target.set(ahead.x, ahead.y + (dirt ? 0.51 : 0.44), ahead.z);
      cam.position.lerp(pos, smooth);
      look.lerp(target, smooth);
      cam.lookAt(look);
      cam.fov = (cam.aspect < 1.25 ? 67 : 52) + (s.motion ? Math.min(9, d.speed * 0.16) : 0);
      cam.updateProjectionMatrix();
      view.first = false;
      s.key.target.position.copy(target);
      s.key.position.copy(target).add(sun);
      // The time trial uses independent runs. In the circuit a car behind
      // the driver must never fill the driver's camera during an overtake.
      cars.forEach(({ root }, i) => {
        const other = race.field[i],
          gap = other.s - d.s;
        root.visible = d === other || (!dirt && (gap > -1.7 || Math.abs(other.x - d.x) > 2.16 || gap < -9));
      });
      clouds.count = 0;
      if (d.speed > 6 && (dirt || Math.abs(d.side) > 5.7 || (d.braking && d.speed > 30))) {
        for (let i = 0; i < 24; i++) {
          const progress = (i / 24 + s.time * 2) % 1;
          const side = i % 2 ? -1 : 1;
          const q = road.point(d.s - 1.8 - progress * 3.1, d.x + side * (0.85 + progress * 0.51));
          const size = (0.57 + progress * 1.62) * (1 - progress * 0.64);
          m.makeRotationY(q.yaw)
            .scale(pos.set(size, size, 1))
            .setPosition(q.x, q.y + 0.14 + progress * 0.42, q.z);
          clouds.setMatrixAt(clouds.count++, m);
        }
        clouds.instanceMatrix.needsUpdate = true;
      }
      if (count > 1) {
        const x = left * extent.x,
          y = (1 - top - height) * extent.y,
          w = width * extent.x,
          h = height * extent.y;
        r.setViewport(x, y, w, h);
        r.setScissor(x, y, w, h);
      }
      r.render(s.scene, cam);
    }
    if (count > 1) {
      r.setScissorTest(false);
      r.setViewport(0, 0, extent.x, extent.y);
    }
  };
  return (dt: number, t: number) => {
    race.step(dt, t);
    for (let i = 0; i < cars.length; i++) cars[i].update(t);
    const leading = race.field.find((d) => d.place === 1)!;
    s.seconds = race.cutoff;
    s.headline = dirt
      ? 'Alpine Pass  ·  ' + Math.floor(Math.min(1, leading.s / road.finish) * 100) + '%'
      : 'Lap ' + leading.lap + ' / 2';
    s.hint =
      t < 6
        ? s.room.roster.some((p) => p.id === 'desk')
          ? 'Hold Gas (W / ↑)   ·   Steer with A / D   ·   Brake with S / ↓'
          : 'Hold Gas and steer  ·  Brake before sharp turns'
        : dirt
          ? 'Aim between orange flags  ·  Miss +2s  ·  Edge +1s'
          : 'Brake before the bend  ·  Accelerate out of the corner';
    if (race.over) {
      if (!leading.finish) s.finish('Time up · No finishers', false);
      else if (race.field.length === 1)
        s.finish((dirt ? 'Stage complete · ' : 'Race complete · ') + clock(leading.finish + leading.penalty));
      else s.finish();
    }
  };
}
