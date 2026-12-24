import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as T from 'three';
import type { ControllerHudUpdate, ControllerInputPayload, Player } from '../../shared/types';
import { challenges, type ChallengeId } from '../../shared/festival';
import { contact, sparks } from '../../shared/course';
import { explorer } from '../../shared/mascot';
import { sound } from '../../utils/sound';
import type { GameStanding } from '../AstroBumperGame';
import { createWorld, ring } from './world';
import { archery, bowling } from './sports';
import { scramble } from './scramble';
import { advanceTimers, type Runner } from './rules';

type Props = {
  id: ChallengeId;
  players: Player[];
  fillBots: boolean;
  inputsRef: MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (id: string, ms: number) => void;
  onGameOver: (standings: GameStanding[]) => void;
};
const names = ['Pip', 'Milo', 'Juno', 'Sol'],
  colors = ['#00cdff', '#ffc51b', '#e040f2', '#58de78', '#f54075', '#ff7018'];
const intro = 2.8;
export function FestivalGame({ id, players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState({ left: 60, ready: true, scores: [] as GameStanding[] });
  const tiles = id === 'paint-stampede';
  const [title, , , instructions, action, color] = challenges[id];
  useEffect(() => {
    const world = createWorld(mount.current!, id);
    const { scene, camera } = world;
    const effects = sparks(scene);
    const sports = id === 'arrow-woods' || id === 'pin-strike';
    const lineup: GameStanding[] = players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      points: 0,
      detail: '',
      isBot: false,
    }));
    if (fillBots)
      while (lineup.length < 4) {
        const n = lineup.length;
        lineup.push({
          id: 'cpu-' + n,
          name: names[n],
          color: colors.find((c) => !lineup.some((q) => q.color.toLowerCase() === c.toLowerCase()))!,
          points: 0,
          detail: '',
          isBot: true,
        });
      }
    const roster: Runner[] = lineup.map((p, i) => {
      const angle = (2 * Math.PI * i) / lineup.length + Math.PI * 0.25;
      const home = { x: Math.sin(angle) * 7.67, z: Math.cos(angle) * 4.3 };
      const model = explorer(p.color, i),
        marker = new T.Group(),
        tint = new T.Color(p.color).getHex();
      contact(marker, 0.553, 0.463, 0.081);
      if (world.isSoftwareGl) {
        const penumbra = contact(marker, 0.86, 0.406, 0.079);
        penumbra.position.x = 0.512;
        penumbra.position.z = -0.24;
        penumbra.rotation.z = 0.45;
        penumbra.material.opacity = 0.19;
      }
      const mark = ring(marker, 0, 0, 0.68, tint, 0.096);
      mark.position.y = 0.092;
      scene.add(model.group, marker);
      const x = home.x * 0.77,
        z = home.z * 0.86;
      return {
        ...p,
        model,
        marker,
        tint,
        x,
        z,
        y: 0,
        home,
        vx: 0,
        vy: 0,
        vz: 0,
        fx: 0,
        fz: -1,
        aimX: 0,
        aimY: 0,
        carry: 0,
        cooldown: 0,
        delay: 1,
        action: 0,
        stun: 0,
        invulnerable: 0,
        burst: 0,
      };
    });
    const arena = {
      roster,
      scene,
      effects,
      vibrate(p: Runner, ms: number) {
        if (!p.isBot) onVibrate(p.id, ms);
      },
    };
    const rules =
      id === 'arrow-woods' ? archery(arena) : id === 'pin-strike' ? bowling(arena) : scramble(arena, id);
    const keys = new Set<string>();
    let pressed = false;
    const keydown = (e: KeyboardEvent) => {
      if (
        ![
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'KeyW',
          'KeyS',
          'KeyA',
          'KeyD',
          'Space',
        ].includes(e.code)
      )
        return;
      e.preventDefault();
      keys.add(e.code);
      if (e.code === 'Space' && !e.repeat) pressed = true;
    };
    const keyup = (e: KeyboardEvent) => keys.delete(e.code);
    const reset = () => {
      keys.clear();
      pressed = false;
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', reset);
    const score = (): GameStanding[] =>
      roster.map(({ id: seat, name, color, isBot, points }) => ({
        id: seat,
        name,
        color,
        isBot,
        points,
        detail: points + (tiles ? ' tiles' : ' pts'),
      }));
    let time = -intro,
      accumulator = 0,
      hudTime = -intro,
      finished = false;
    if (sports) rules.step(0, 0);
    function step(dt: number) {
      for (const [i, p] of roster.entries()) {
        advanceTimers(p, dt);
        const input = inputsRef.current[p.id];
        const key = (a: string, b: string) => Number(i === 0 && (keys.has(a) || keys.has(b)));
        let x = key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA'),
          z = key('ArrowDown', 'KeyS') - key('ArrowUp', 'KeyW');
        if (!x && !z) {
          x = input?.dx ?? 0;
          z = input?.dy ?? 0;
        }
        const press = !!input?.boostPending || (i === 0 && pressed);
        if (input) input.boostPending = false;
        const k = Math.max(1, Math.hypot(x, z));
        rules.act(p, p.isBot ? rules.bot(p, time, i) : { x: x / k, z: z / k, press }, dt, i);
      }
      pressed = false;
      rules.step(dt, time);
    }
    const hero = roster[0],
      start = new T.Vector3(hero.x - 0.8, 1.82, hero.z + 4.41);
    const end = id === 'arrow-woods' ? new T.Vector3(0, 5.19, 13.96) : new T.Vector3(0, 14.19, 14.87);
    const focus = new T.Vector3(),
      center = new T.Vector3(0, id === 'arrow-woods' ? 2.06 : 0.62, id === 'arrow-woods' ? 0 : -0.25);
    const stop = world.startLoop((dt) => {
      if (finished) return;
      const previous = time;
      time += dt;
      if (time >= 0) {
        if (previous < 0) sound.go();
        accumulator += Math.min(time, dt);
        while (accumulator >= 1 / 60) {
          step(1 / 60);
          accumulator -= 1 / 60;
        }
      }
      for (const p of roster) {
        const group = p.model.group;
        group.position.set(p.x, p.y + 0.044, p.z);
        p.marker.position.set(p.x, 0, p.z);
        const target = time < -0.74 ? -0.17 : Math.atan2(p.fx, p.fz);
        const delta = target - group.rotation.y;
        group.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 14));
        p.model.pose(
          time + intro,
          Math.hypot(p.vx, p.vz) / 5,
          Math.min(1, p.y * 1.89),
          Math.sin((Math.PI * p.action) / 0.39),
          p.stun ? 1 : 0,
        );
      }
      const pullback = T.MathUtils.smootherstep(time, -2.48, -0.16);
      camera.position.lerpVectors(start, end, pullback);
      camera.position.x += Math.sin((time + intro) * 0.61) * 0.18 * (1 - pullback);
      focus.set(hero.x, 1.14, hero.z).lerp(center, pullback);
      camera.lookAt(focus);
      effects.update(dt);
      world.ambient(time, dt);
      if (time >= hudTime) {
        hudTime = time + 0.15;
        setInfo({ scores: score(), ready: time < 0, left: Math.ceil(Math.max(0, 60 - Math.max(time, 0))) });
        for (const p of roster)
          if (!p.isBot)
            onSendHud(
              {
                phase: 'PLAYING',
                activeGame: id,
                roundScore: p.points,
                cooldownPct: p.cooldown / p.delay,
                promptTitle:
                  time < 0
                    ? 'Get ready'
                    : p.stun
                      ? 'Stunned'
                      : action + (p.cooldown > 0 ? ' • ' + p.cooldown.toFixed(1) + 's' : ''),
                promptDetail: rules.status(p),
              },
              p.id,
            );
      }
      if (time >= 60) {
        finished = true;
        sound.victory();
        onGameOver(score().sort((a, b) => b.points - a.points));
      }
    });
    return () => {
      stop();
      world.dispose();
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', reset);
    };
  }, [id, players, fillBots, inputsRef, onGameOver, onSendHud, onVibrate, action]);
  return (
    <div
      className="relative aspect-video w-full rounded-2xl overflow-hidden border border-white/10 bg-slate-950"
      data-festival={id}
    >
      <div className="absolute inset-0" ref={mount} />
      <div className="absolute inset-x-0 top-0 flex gap-1.5 p-2 justify-center bg-gradient-to-b from-black/60 to-transparent items-center pointer-events-none">
        <span
          className="px-3 py-1.5 text-sm font-black rounded-lg bg-slate-950/90 tabular-nums"
          style={{ color: info.left <= 10 ? '#ff7162' : 'white' }}
        >
          {info.left}s
        </span>
        {info.scores.map((p) => (
          <span
            key={p.id}
            className="flex min-w-0 gap-1.5 items-center px-2 py-1 bg-slate-950/85 rounded-md border-b-[3px] text-xs"
            style={{ borderColor: p.color }}
          >
            <span className="truncate">{p.name}</span>
            <b className="text-sm tabular-nums" style={{ color: p.color }}>
              {p.points}
            </b>
          </span>
        ))}
      </div>
      {info.ready && (
        <div className="absolute bottom-0 inset-x-0 text-center pt-8 pb-4 px-4 bg-gradient-to-t from-black/90 to-transparent pointer-events-none">
          <strong className="text-xl font-black" style={{ color }}>
            {title}
          </strong>
          <p className="text-sm font-semibold text-white">{instructions}</p>
        </div>
      )}
    </div>
  );
}
