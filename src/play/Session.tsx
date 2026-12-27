import { useEffect, useRef, useState } from 'react';
import type { Joined } from '../connection';
import { sound, unlock } from '../connection';
import { Cover, Button } from '../App';
import { gameFor, neutral, type Id, type Prompt } from '../shared/catalog';
import { Stage, type Factory } from './stage';
import { coast } from './coast';
import { iron, vault } from './adventure';
import { rally } from './rally';
import { grill, owl } from './party';
import { motor } from './motor';
import { loadRoad } from './motor/world';
import { relay, tide } from './tactics';

const heroes = 'Knight Barbarian Rogue_Hooded Mage';
const forest =
  'tree_single_A tree_single_B trees_A_medium rock_single_A hills_A_trees mountain_A_grass_trees';
const content: Record<Id, [Factory, string]> = {
  apex: [motor, 'GT GTLow'],
  summit: [motor, ''],
  coast: [
    coast,
    'race cloud_big ' + forest + ' building_home_A_red building_home_A_blue building_windmill_blue',
  ],
  iron: [
    iron,
    heroes +
      ' wall_archedwindow_open wall_cracked pillar_decorated torch_mounted banner_red banner_blue barrel_small_stack torch_lit',
  ],
  vault: [
    vault,
    heroes +
      ' ' +
      forest +
      ' chest_gold column wall_pillar wall_broken floor_tile_small_weeds_A floor_tile_small_broken_A cloud_big',
  ],
  grill: [
    grill,
    'plate pan_A stove_multi_decorated wall_orderwindow_decorated oven kitchencounter_straight_A_decorated food_burger crate_steak crate_lettuce crate_tomatoes crate_cheese food_ingredient_bun_bottom food_ingredient_bun_top food_ingredient_burger_cooked food_ingredient_cheese_slice food_ingredient_lettuce food_ingredient_tomato_slice',
  ],
  rally: [rally, 'tree_single_A tree_single_B'],
  relay: [relay, 'cargo_A lights roofmodule_solarpanels structure_low'],
  tide: [
    tide,
    'hex_grass hex_coast_A trees_A_medium building_castle_red building_castle_blue building_tower_A_blue building_watermill_blue building_home_A_red building_home_A_blue',
  ],
  owl: [owl, 'candle_triple'],
};
export default function Session({
  link,
  quality,
  motion,
}: {
  link: Joined;
  quality: string;
  motion: boolean;
}) {
  const { room, send, inputs } = link,
    g = gameFor(room.game);
  const stage = useRef<HTMLDivElement>(null),
    labels = useRef<HTMLDivElement>(null),
    current = useRef(link);
  current.current = link;
  const [hud, update] = useState<Prompt>();
  const [loaded, setLoaded] = useState(0),
    [error, setError] = useState(''),
    [focus, ready] = useState(false);
  const [players, setPlayers] = useState(room.roster);
  const [count, setCount] = useState(3);
  const [retry, reset] = useState(0);
  useEffect(() => {
    let closed = false,
      frame = 0,
      game: Stage | undefined;
    const keys = new Set<string>(),
      p = neutral();
    const driving = g.id === 'apex' || g.id === 'summit';
    const grid = g.id === 'relay' || g.id === 'tide';
    const pending = new Set<string>();
    const desk = room.roster.find((s) => s.id === 'desk');
    const codes =
      g.pad === 'choices'
        ? [
            ['Digit1', 'KeyJ'],
            ['Digit2', 'KeyK'],
            ['Digit3', 'KeyL'],
            ['Digit4', 'Semicolon'],
          ]
        : driving
          ? [
              ['ArrowUp', 'KeyW', 'Space'],
              ['ArrowDown', 'KeyS', 'ShiftLeft', 'ShiftRight'],
            ]
          : [
              ['Space', 'KeyJ'],
              ['ShiftLeft', 'ShiftRight', 'KeyK'],
            ];
    const key = (e: KeyboardEvent) => {
      if (closed || current.current.room.phase !== 'running') return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      const down = e.type === 'keydown';
      if (down) {
        keys.add(e.code);
        if (grid && !e.repeat) pending.add(e.code);
        unlock();
      } else keys.delete(e.code);
      codes.forEach((set, i) => {
        if (set.includes(e.code)) {
          if (down && !e.repeat && !p.keys[i]) p.tap[i] = true;
          p.keys[i] = set.some((k) => keys.has(k));
        }
      });
    };
    const clear = () => {
      keys.clear();
      pending.clear();
      Object.assign(p, neutral());
      inputs.current = {};
    };
    const visibility = () => {
      if (document.hidden && current.current.room.phase === 'running') send({ type: 'pause' });
      clear();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', visibility);
    const fail = (e: unknown) => {
      if (closed) return;
      console.error(e);
      setError('Could not load the 3D game. Check WebGL 2 and your connection, then try again.');
    };
    async function init() {
      const s = (game = new Stage(stage.current!, labels.current!, link, quality, motion));
      const [build, assets] = content[g.id];
      s.renderer.domElement.addEventListener('webglcontextlost', () => {
        if (closed) return;
        send({ type: 'pause' });
        fail('WebGL context lost');
      });
      if (driving) {
        let models = assets ? 0 : 1,
          maps = 0;
        const refresh = () => setLoaded(0.36 * models + 0.64 * maps);
        const [textures] = await Promise.all([
          loadRoad(s, g.id === 'summit', (n) => {
            maps = n;
            refresh();
          }),
          assets
            ? s.load(assets.split(' '), (n) => {
                models = n;
                refresh();
              })
            : Promise.resolve(),
        ]);
        s.textures = textures;
      } else await s.load(assets.split(' '), setLoaded);
      if (closed) return;
      const step = build(s);
      step(0, 0);
      setPlayers(s.people.map(({ name, color, id, online }) => ({ name, color, id, online })));
      s.draw(0);
      ready(true);
      let last = performance.now(),
        delay = 3,
        acc = 0,
        previous = 0,
        tillHud = 0;
      const axis = (a: string, b: string) =>
        Number(keys.has(a) || keys.has(b) || pending.has(a) || pending.has(b));
      function loop(now: number) {
        if (closed) return;
        const dt = Math.max(0, Math.min(0.12, (now - last) / 1000));
        last = now;
        if (current.current.room.phase !== 'running' || !current.current.online) {
          clear();
          game?.silence?.();
          frame = requestAnimationFrame(loop);
          return;
        }
        try {
          if (delay > 0) {
            delay = Math.max(0, delay - dt);
            if (previous !== Math.ceil(delay)) {
              previous = Math.ceil(delay);
              setCount(previous);
              if (!delay) {
                pending.clear();
                p.tap.fill(false);
                Object.values(inputs.current).forEach((state) => {
                  state.tap.fill(false);
                  state.nudge = undefined;
                });
                sound('rush');
              }
            }
          } else {
            s.adapt(dt);
            acc += dt;
            while (acc >= 1 / 60 && !s.done) {
              s.time += 1 / 60;
              for (const q of s.people) {
                if (q.cpu) continue;
                const state = inputs.current[q.id] ?? neutral();
                q.input = { ...state, keys: [...state.keys], tap: [...state.tap] };
                state.tap.fill(false);
                if (grid && state.nudge) {
                  if (!q.input.x && !q.input.y) [q.input.x, q.input.y] = state.nudge;
                  state.nudge = undefined;
                }
                if (q.id === desk?.id) {
                  q.input.x = axis('ArrowRight', 'KeyD') - axis('ArrowLeft', 'KeyA') || state.x;
                  q.input.y = axis('ArrowDown', 'KeyS') - axis('ArrowUp', 'KeyW') || state.y;
                  for (let j = 0; j < 4; j++) {
                    q.input.keys[j] ||= p.keys[j];
                    q.input.tap[j] ||= p.tap[j];
                  }
                  p.tap.fill(false);
                }
              }
              pending.clear();
              step(1 / 60, s.time);
              acc -= 1 / 60;
            }
          }
          if (delay === 0 || motion) s.draw(dt);
          if (now >= tillHud) {
            const data = s.hud();
            if (delay > 0) {
              data.headline = 'Get ready · ' + Math.ceil(delay);
              data.personal = s.people.map(() => g.title + ' · ' + g.buttons.join(' / '));
            }
            update(data);
            send({ type: 'hud', data });
            tillHud = now + 95;
          }
          if (s.result) {
            send({ type: 'finish', data: s.result, round: room.round });
            return;
          }
          frame = requestAnimationFrame(loop);
        } catch (e) {
          fail(e);
        }
      }
      frame = requestAnimationFrame(loop);
    }
    init().catch(fail);
    return () => {
      closed = true;
      cancelAnimationFrame(frame);
      game?.dispose();
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [retry]);
  // A screen can finish loading assets while its socket is reconnecting.
  useEffect(() => {
    if (focus && !error && link.online && room.phase === 'loading') {
      send({ type: 'ready', round: room.round });
    }
  }, [focus, error, link.online, room.phase, room.round, send]);
  const seconds = Math.ceil(hud?.progress ?? 0);
  return (
    <div className="match" data-gameplay={g.id}>
      <div className="view" ref={stage} />
      <div className="labels" ref={labels} />
      <div className="hudTop">
        <b>{g.title}</b>
        <strong>{hud?.headline}</strong>
        <span>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </span>
      </div>
      <div className="matchFooter">
        <div className="instruction">{hud?.hint || g.text}</div>
        <div className="scorebar">
          {players.map((p, i) => (
            <div key={p.id} style={{ borderColor: p.color }}>
              <b style={{ color: p.color }}>{p.name}</b>
              <span>{hud?.stats[i]}</span>
            </div>
          ))}
        </div>
      </div>
      {!focus || error ? (
        <div className="loading">
          <div className="detailArt">
            <Cover game={g} />
          </div>
          <h1>{g.title}</h1>
          <p>{error || g.goal}</p>
          {error ? (
            <div className="row">
              <Button
                onClick={() => {
                  if (room.phase !== 'loading') {
                    send({ type: 'start', id: g.id });
                    return;
                  }
                  setError('');
                  ready(false);
                  setCount(3);
                  reset((n) => n + 1);
                }}
              >
                Retry
              </Button>
              <button onClick={() => send({ type: 'lobby' })}>Return to lobby</button>
            </div>
          ) : (
            <progress value={loaded} max={1} />
          )}
        </div>
      ) : (
        count > 0 && (
          <div className="countdown">
            <b>{count}</b>
            <h2>{g.text}</h2>
            <p>
              {room.roster.some((seat) => seat.id !== 'desk') && (
                <span>
                  Phone · {g.pad === 'stick' ? 'Stick + ' : g.pad === 'drive' ? 'Left / Right + ' : ''}
                  {g.buttons.join(' / ')}
                  <br />
                </span>
              )}
              {room.roster.some((seat) => seat.id === 'desk') &&
                (g.id === 'apex' || g.id === 'summit'
                  ? 'A / D to steer · W or ↑ for gas · S or ↓ to brake'
                  : g.pad === 'choices'
                    ? g.buttons.map((b, i) => i + 1 + ' · ' + b).join('     ')
                    : 'Arrows / WASD to move   •   Space to ' +
                      g.buttons[0].toLowerCase() +
                      (g.buttons[1] ? '   •   Shift to ' + g.buttons[1].toLowerCase() : ''))}
            </p>
          </div>
        )
      )}
    </div>
  );
}
