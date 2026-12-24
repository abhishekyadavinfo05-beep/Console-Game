import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Zap,
  Crosshair,
  Target,
  Rocket,
  Footprints,
  Swords,
  Snowflake,
  Hand,
  Gauge,
  CircleStop,
  Paintbrush,
} from 'lucide-react';
import { challenges, isChallenge } from '../shared/festival';
import type {
  ControllerButtonId,
  ControllerHudUpdate,
  ControllerInputPayload,
  GameCatalogItem,
  GameId,
} from '../shared/types';
import './touch-pad.css';

type Action = [ControllerButtonId, string, typeof Zap];
type Layout = { steer?: boolean; actions: Action[] };
const dash: Action = ['BOOST', 'DASH', Zap],
  jump: Action = ['JUMP', 'JUMP', ArrowUp];
const layouts: Partial<Record<GameId, Layout>> = {
  'astro-bumper': { actions: [dash] },
  'laser-maze': { actions: [dash] },
  'sky-strike': { actions: [['FIRE', 'FIRE', Crosshair]] },
  'goal-rush': { actions: [['KICK', 'KICK', Footprints]] },
  'monster-factory': { actions: [['BOOST', 'THROW', Hand]] },
  'kitchen-rush': { actions: [['BOOST', 'ACTION', Hand]] },
  'puck-clash': { actions: [['BOOST', 'SHOT', Target]] },
  'meteor-dodge': { actions: [jump] },
  'smash-volley': { actions: [jump] },
  'sky-bridge': { actions: [jump] },
  'tower-brawl': { actions: [jump, ['ATTACK', 'SMASH', Swords]] },
  'frost-shred': { steer: true, actions: [jump, ['TRICK', 'TRICK', Snowflake]] },
  'kart-blitz': { steer: true, actions: [['USE', 'USE ITEM', Zap]] },
  'gt-horizon': { steer: true, actions: [['NITRO', 'NITRO', Rocket]] },
  'turbo-racer': { steer: true, actions: [['NITRO', 'NITRO', Rocket]] },
  'combat-racer': {
    steer: true,
    actions: [
      ['FIRE1', 'GUN', Crosshair],
      ['FIRE2', 'ROCKET', Rocket],
      ['BRAKE', 'BRAKE', CircleStop],
      ['DRIFT', 'DRIFT', Gauge],
    ],
  },
};
export function touchLayout(id: GameId): Layout | undefined {
  if (!isChallenge(id)) return layouts[id];
  const icon =
    id === 'paint-stampede'
      ? Paintbrush
      : id === 'snow-skirmish'
        ? Snowflake
        : id === 'arrow-woods'
          ? Crosshair
          : id === 'lava-loop'
            ? ArrowUp
            : id === 'pin-strike'
              ? Target
              : Zap;
  return { actions: [['BOOST', challenges[id][4], icon]] };
}
type Props = {
  game: GameCatalogItem;
  layout: Layout;
  color: string;
  hud: ControllerHudUpdate | null;
  emit: (input: ControllerInputPayload) => void;
  paused: boolean;
  vibrate: (duration: number) => void;
};
const neutral = { x: 0, y: 0 };
export function TouchPad({ game, layout, color, hud, emit, paused, vibrate }: Props) {
  const [knob, setKnob] = useState(neutral);
  const [auto, setAuto] = useState(true);
  const [active, setActive] = useState<ControllerButtonId[]>([]);
  const holds = useRef(new Map<number, ControllerButtonId>());
  const pointer = useRef<number | null>(null);
  const axis = useRef(neutral);
  const last = useRef(0);
  const throttle = game.id === 'turbo-racer' || game.id === 'gt-horizon';
  const controls: Action[] = throttle && !auto ? [...layout.actions, ['GAS', 'GAS', Gauge]] : layout.actions;
  const sendAxis = () => {
    if (!layout.steer) {
      emit({ kind: 'analog', dx: axis.current.x, dy: axis.current.y });
      return;
    }
    const held = new Set(holds.current.values());
    emit({
      kind: 'steer',
      steerAngle: Number(held.has('RIGHT')) - Number(held.has('LEFT')),
      gas: auto || held.has('GAS'),
      nitro: held.has('NITRO'),
      brake: held.has('BRAKE'),
      drift: held.has('DRIFT'),
    });
  };
  const release = (id: number) => {
    if (pointer.current === id) {
      pointer.current = null;
      axis.current = neutral;
      setKnob(neutral);
      sendAxis();
    }
    if (holds.current.delete(id)) {
      setActive(Array.from(holds.current.values()));
      if (layout.steer) sendAxis();
    }
  };
  const reset = () => {
    holds.current.clear();
    pointer.current = null;
    axis.current = neutral;
    setActive([]);
    setKnob(neutral);
    if (layout.steer)
      emit({ kind: 'steer', steerAngle: 0, gas: false, nitro: false, brake: false, drift: false });
    else sendAxis();
  };
  // Never retain a depressed button when a finger is interrupted by a call,
  // a tab switch or the controller menu.
  useEffect(() => {
    if (paused) reset();
    else if (layout.steer) sendAxis();
    const visibility = () => {
      if (document.hidden) reset();
      else if (!paused && layout.steer) sendAxis();
    };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [paused, auto, layout.steer, emit]);
  const move = (e: PointerEvent<HTMLDivElement>, force = false) => {
    if (e.pointerId !== pointer.current) return;
    const b = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - b.left - b.width / 2) / (b.width * 0.34),
      y = (e.clientY - b.top - b.height / 2) / (b.height * 0.34);
    const r = Math.hypot(x, y);
    if (r < 0.105) {
      x = 0;
      y = 0;
    } else {
      x /= Math.max(1, r);
      y /= Math.max(1, r);
    }
    axis.current = { x, y };
    setKnob(axis.current);
    if (force || performance.now() - last.current > 12) {
      last.current = performance.now();
      sendAxis();
    }
  };
  const press = ([id, name, Icon]: Action) => {
    const held = active.includes(id);
    return (
      <button
        key={id}
        className="pad-key"
        data-control={id}
        aria-pressed={held}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          if (paused) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          holds.current.set(e.pointerId, id);
          setActive(Array.from(holds.current.values()));
          vibrate(16);
          if (['LEFT', 'RIGHT', 'GAS', 'NITRO', 'BRAKE', 'DRIFT'].includes(id)) sendAxis();
          else emit({ kind: 'button', button: id, pressed: true });
        }}
      >
        <Icon aria-hidden="true" />
        <span>{name}</span>
      </button>
    );
  };
  const energy = Math.max(0, Math.min(1, hud?.cooldownPct ?? 0));
  return (
    <main
      className="play-pad touch-gamepad"
      data-layout={layout.steer ? 'steer' : 'stick'}
      style={{ '--tint': color } as CSSProperties}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="pad-heading">
        <strong>{hud?.promptTitle || game.title}</strong>
        <span>{hud?.promptDetail || game.controllerStyle}</span>
        {hud?.cooldownPct !== undefined && (
          <div className="pad-meter">
            <i style={{ width: (layout.steer ? energy : 1 - energy) * 100 + '%' }} />
          </div>
        )}
      </div>
      {hud?.eliminated ? (
        <div className="m-auto text-center">
          <h2>{game.id === 'sky-strike' ? 'Respawning…' : 'Knocked out'}</h2>Watch the big screen
        </div>
      ) : (
        <div className="pad-hands">
          {layout.steer ? (
            <div className="pad-arrows">
              {press(['LEFT', 'LEFT', ArrowLeft])}
              {press(['RIGHT', 'RIGHT', ArrowRight])}
            </div>
          ) : (
            <div
              data-control="stick"
              className="pad-stick"
              onPointerDown={(e) => {
                e.preventDefault();
                if (pointer.current !== null || paused) return;
                pointer.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                move(e, true);
              }}
              onPointerMove={(e) => move(e)}
            >
              <ArrowLeft />
              <ArrowUp />
              <ArrowRight />
              <ArrowDown />
              <div
                className="pad-thumb"
                style={{ transform: 'translate(' + knob.x * 92 + '%,' + knob.y * 92 + '%)' }}
              />
            </div>
          )}
          <div className="pad-actions" data-count={controls.length}>
            {controls.map(press)}
          </div>
        </div>
      )}
      <div className="pad-bottom">
        <span>{game.title}</span>
        {throttle ? (
          <label>
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => {
                reset();
                setAuto(e.target.checked);
              }}
            />{' '}
            Auto gas
          </label>
        ) : (
          <span>{hud?.roundScore !== undefined ? hud.roundScore + ' pts' : game.controllerStyle}</span>
        )}
      </div>
    </main>
  );
}
