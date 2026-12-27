import { clamp } from '../stage';
import type { Driver, Race } from './physics';

// The circuit shows the whole field. The gravel stage is too long to read
// at circuit scale, so rotate just the next section into the driver's view.
export function routeMap(panel: HTMLElement, race: Race, driver: Driver) {
  const ns = 'http://www.w3.org/2000/svg',
    road = race.road;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 180 180');
  svg.setAttribute('class', 'course');
  svg.setAttribute('aria-hidden', 'true');
  panel.append(svg);
  function path(color: string, width: number) {
    const el = document.createElementNS(ns, 'path');
    el.setAttribute('stroke', color);
    el.setAttribute('stroke-width', '' + width);
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke-linejoin', 'round');
    el.setAttribute('stroke-linecap', 'round');
    svg.append(el);
    return el;
  }
  const border = path('#090c1f', 11),
    route = path('#eeeefe', 6),
    marker = path('#ff6d24', 6);
  function trace(d: string) {
    border.setAttribute('d', d);
    route.setAttribute('d', d);
  }
  const drivers = road.dirt ? [driver] : [...race.field.filter((d) => d !== driver), driver];
  const icons = drivers.map((d) => {
    const icon = document.createElementNS(ns, 'circle');
    icon.setAttribute('r', d === driver ? '9' : '6');
    icon.setAttribute('stroke', '#0d0e17');
    icon.setAttribute('stroke-width', '3');
    icon.setAttribute('fill', d.player.color);
    svg.append(icon);
    return (x: number, y: number) => {
      icon.setAttribute('cx', x.toFixed(1));
      icon.setAttribute('cy', y.toFixed(1));
    };
  });
  if (!road.dirt) {
    const sample = Array.from({ length: 200 }, (_, i) => road.point((i * road.length) / 200));
    const xs = sample.map((pt) => pt.x),
      zs = sample.map((pt) => pt.z);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2,
      mz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const scale = 146 / Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    const project = (q: (typeof sample)[number]) =>
      [90 + (mx - q.x) * scale, 90 + (mz - q.z) * scale] as const;
    trace('M' + sample.map((q) => project(q).join(',')).join('L') + 'Z');
    const [x, y] = project(sample[0]);
    marker.setAttribute('d', 'M' + (x - 6) + ',' + y + 'h12');
    return () => drivers.forEach((d, i) => icons[i](...project(road.point(d.s, d.x))));
  }
  return () => {
    const origin = road.point(driver.s);
    const sin = Math.sin(origin.yaw),
      cos = Math.cos(origin.yaw);
    const project = (s: number, x = 0) => {
      const p = road.point(s, x);
      const dx = p.x - origin.x,
        dz = p.z - origin.z;
      return [90 + (dz * sin - dx * cos), 146 - (dx * sin + dz * cos)] as const;
    };
    let track = 'M90,146';
    const end = clamp(road.finish - driver.s, 0, 128);
    for (let n = 4; n <= end; n += 4)
      track +=
        'L' +
        project(driver.s + n)
          .map((v) => v.toFixed(1))
          .join(',');
    trace(track);
    const gate = road.gates[driver.gate];
    const at = gate?.s ?? road.finish;
    marker.setAttribute(
      'd',
      at - driver.s <= end
        ? 'M' + project(at, (gate?.x || 0) - 7).join(',') + 'L' + project(at, (gate?.x || 0) + 7).join(',')
        : '',
    );
    icons[0](...project(driver.s, driver.x));
  };
}
