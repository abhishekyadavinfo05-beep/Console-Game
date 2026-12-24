import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as T from 'three';
import { stageFor, type Stage } from './stage';
import { grid } from './tables';
import { ring } from './arcade';
import land from '../land.json';

type Pin = { x: number; y: number };
type PlayerPin = { name: string; color: string; pin: Pin | null };
export function ReliefMap({ players, target }: { players: PlayerPin[]; target?: Pin & { city: string } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ players, target });
  live.current = { players, target };
  useEffect(() => {
    const s = stageFor(ref.current, 'night');
    if (!s) return;
    grid(s, 50);
    const outlines = land.map(
      (path) =>
        new T.Shape(
          path.split(' ').map((pair) => {
            const [x, y] = pair.split(',').map(Number);
            return new T.Vector2(x, -s.z(y));
          }),
        ),
    );
    const geo = new T.ExtrudeGeometry(outlines, { depth: 10, bevelEnabled: false });
    const relief = new T.Mesh(geo, [s.mat(0x329175, 0.15, 0.8), s.mat(0x1d5066)]);
    relief.rotation.x = -Math.PI / 2;
    relief.position.z = (10 * s.cos) / s.sin;
    relief.receiveShadow = relief.castShadow = true;
    s.scene.add(relief);
    const pin = (key: string, p: Pin, name: string, color: string) => {
      const x = p.x * 1000,
        y = p.y * 500,
        z = s.z(y) + (10 * s.cos) / s.sin;
      s.prop(key, 'drum', 0xe2ecf9, x, 28, z, 3, 40, 3);
      s.prop('head' + key, 'orb', s.mat(color, 0.5, 0.18, 0.35), x, 50, z, 19);
      ring(s, 'ring' + key, { x, y: y + 10 * s.cos }, 13 + Math.sin(s.time * 4) * 4, color, 11);
      s.tag(name, x, y - 42, '#ffffff', 12);
    };
    let raf = 0;
    function draw(now: number) {
      if (!s) return;
      s.begin(now);
      const { target, players } = live.current;
      if (target) {
        players.forEach((p, i) => {
          if (!p.pin) return;
          pin('guess' + i, p.pin, p.name, p.color);
          for (let j = 0; j < 28; j++) {
            const t = j / 28;
            const x = T.MathUtils.lerp(p.pin.x, target.x, t) * 1000,
              y = T.MathUtils.lerp(p.pin.y, target.y, t) * 500;
            s.dot(x, 14 + Math.sin(Math.PI * t) * 40, s.z(y) + 7, 3, p.color);
          }
        });
        pin('target', target, target.city, '#ffb725');
      }
      for (let i = 0; i < 120; i++)
        s.dot((i * 131 + now * 0.012) % 1000, 2, ((i * 109) % 600) - 300, 1.7, 0x319dbc);
      s.draw();
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      s.dispose();
    };
  }, []);
  return (
    <div className="absolute inset-0 pointer-events-none">
      <canvas className="block w-full h-full" width={1000} height={500} ref={ref} />
    </div>
  );
}

type Option = {
  label: string;
  title: string;
  color: string;
  raised?: boolean;
  dim?: boolean;
  detail?: string;
};
type Props = {
  kind: 'quiz' | 'bluff' | 'reflex';
  items: Option[];
  children?: ReactNode;
  interactive?: boolean;
  round: string;
};
function studio(s: Stage) {
  const deck = s.decor;
  s.part(deck, 'box', s.surface(0x161a3b, 0.17, 0.42, 0.28), 600, -26, 0, 1350, 50, 800);
  for (let i = 0; i < 32; i++) {
    const x = 13 + i * 38;
    const z = -227 + Math.cos(i * 0.2) * 18;
    const m = i % 3 === 0 ? 0xa737f0 : 0x12cced;
    s.part(deck, 'soft', s.mat(m, 0.65, 0.38, 0.42), x, 23, z, 12, 70 + (i % 5) * 16, 17);
    s.part(deck, 'box', s.mat(m, 0.45, 0.36, 0.28), x, 1, 0, 1, 1, 470);
  }
  for (const x of [19, 1181])
    for (let j = -3; j <= 3; j++)
      s.part(deck, 'orb', s.neon(j % 2 ? 0x8838ff : 0x057fff), x, 11, j * 62, 17);
}
function option(s: Stage, kind: Props['kind'], p: Option, i: number, count: number, enter: number) {
  const cols = Math.min(count, 4),
    rows = Math.ceil(count / 4);
  const w = 1096 / cols,
    x = 600 + w * ((i % cols) - (cols - 1) / 2);
  const rowHeight = s.height / rows;
  const y = rowHeight * (Math.floor(i / 4) + 0.5) + 29;
  const z = s.z(y);
  const base = p.dim ? '#263554' : p.color,
    round = kind === 'reflex';
  const h = round ? 146 : rowHeight * 0.69;
  const width = round ? h : w - 23;
  const raised = !!p.raised;
  const lift = raised ? 34 : 0;
  const top = s.prop(
    'top' + i,
    round ? 'drum' : 'soft',
    s.mat(base, 0.44, 0.26, raised ? 0.55 : 0.09),
    x,
    21,
    z,
    width,
    38,
    h / s.sin,
  );
  top.position.y = T.MathUtils.damp(top.userData.lift ?? 0, 22 + lift, 12, s.dt);
  top.userData.lift = top.position.y;
  top.rotation.y = round ? 0 : 0.02 * Math.sin(s.time + i);
  top.rotation.x = (1 - enter) * 0.55;
  const cy = y - s.cos * (top.position.y + 19);
  s.prop('plinth' + i, round ? 'drum' : 'soft', 0x060e21, x, 4, z, width + 11, 19, (h + 12) / s.sin);
  s.prop('light' + i, round ? 'drum' : 'soft', s.neon(base), x, 12, z, width + 5, 6, (h + 6) / s.sin);
  if (!round) {
    const panel = s.prop(
      'panel' + i,
      'soft',
      kind === 'bluff' ? 0xfff3e2 : 0x101b32,
      x,
      top.position.y + 20,
      z,
      width - 13,
      4,
      (h - 13) / s.sin,
    );
    panel.rotation.copy(top.rotation);
  }
  if (raised)
    for (let k = 0; k < 24; k++) {
      const age = (s.time * 1.1 + k / 24) % 1;
      s.dot(
        x + Math.sin(k * 13) * width * 0.47,
        50 + age * 130,
        z + Math.cos(k * 17) * 84,
        5 * (1 - age),
        base,
      );
    }
  const c = s.hud;
  c.save();
  c.globalAlpha = p.dim ? 0.58 : 1;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = kind === 'bluff' ? '#142039' : 'white';
  c.font = round ? '900 50px system-ui' : '800 21px system-ui';
  c.fillText(p.label, x, cy - (round ? 8 : Math.min(60, h * 0.32)), width - 26);
  c.font = 'bold ' + (round ? 15 : 19) + 'px system-ui';
  const lines: string[] = [''];
  for (const word of p.title.split(' ')) {
    const line = lines.length - 1;
    if (c.measureText(lines[line] + ' ' + word).width > width - 38) lines.push(word);
    else lines[line] = (lines[line] + ' ' + word).trim();
  }
  lines.forEach((line, n) =>
    c.fillText(line, x, cy + (round ? 32 : 0) + (n - (lines.length - 1) / 2) * 23, width - 34),
  );
  if (p.detail) s.tag(p.detail, x, cy + Math.min(61, h * 0.34));
  c.restore();
}

export function PartyStage(props: Props) {
  const live = useRef(props);
  live.current = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const rows = Math.max(1, Math.ceil(props.items.length / 4));
  const height = props.kind === 'reflex' ? 238 : rows * 286;
  useEffect(() => {
    const s = stageFor(ref.current, 'night');
    if (!s) return;
    studio(s);
    setReady(true);
    let raf = 0,
      stamp = performance.now(),
      lastRound = '';
    const animate = (now: number) => {
      s.begin(now);
      const { items, kind, round } = live.current;
      if (round !== lastRound) {
        lastRound = round;
        stamp = now;
      }
      const t = Math.min(1, (now - stamp) / 340);
      items.forEach((p, i) => option(s, kind, p, i, items.length, 1 - (1 - t) ** 3));
      s.draw();
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(raf);
      s.dispose();
    };
  }, [height]);
  return (
    <>
      <div
        className="relative w-full overflow-hidden rounded-2xl"
        style={{ display: ready ? 'block' : 'none' }}
      >
        <canvas ref={ref} width={1200} height={height} className="block w-full h-auto" />
        {props.interactive && (
          <div
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: 'repeat(' + Math.min(4, props.items.length) + ',1fr)',
              paddingInline: '4.3%',
            }}
          >
            {props.items.map((item, i) => (
              <button
                key={i}
                className="cursor-pointer hover:bg-white/5 rounded-2xl"
                aria-label={item.label + ' ' + item.title}
                onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: String(i + 1) }))}
              />
            ))}
          </div>
        )}
      </div>
      <div className={ready ? 'sr-only' : ''}>{props.children}</div>
    </>
  );
}
