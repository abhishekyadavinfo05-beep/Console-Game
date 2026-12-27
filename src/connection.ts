import { useCallback, useEffect, useRef, useState } from 'react';
import { neutral, type Room, type Prompt, type Pad } from './shared/catalog';
export function useLink(phone: boolean, code: string) {
  const [room, setRoom] = useState<Room>();
  const [id, setId] = useState('');
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');
  const [hud, setHud] = useState<Prompt>();
  const socket = useRef<WebSocket | null>(null);
  const inputs = useRef<Record<string, Pad>>({});
  const send = useCallback((msg: object) => {
    if (socket.current?.readyState === 1) socket.current.send(JSON.stringify(msg));
  }, []);
  useEffect(() => {
    if (phone && !code) return;
    const key = phone ? 'hand-' + code : 'screen-id';
    const token = sessionStorage.getItem(key) || [...crypto.getRandomValues(new Uint32Array(5))].join('-');
    sessionStorage.setItem(key, token);
    let running = true,
      timer: number,
      fresh = true,
      failedJoins = 0,
      phase = '';
    function connect() {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      socket.current = ws;
      ws.onopen = () => {
        if (!running) return ws.close();
        send(
          phone
            ? { type: 'join', code, name: localStorage.getItem('pc-name'), token }
            : { type: 'host', code: sessionStorage.getItem('screen-code'), token, fresh },
        );
      };
      ws.onmessage = (e) => {
        if (!running) return;
        const m = JSON.parse(e.data);
        switch (m.type) {
          case 'hello':
            fresh = false;
            failedJoins = 0;
            setError('');
            setOnline(true);
            setId(m.id);
            if (!phone) sessionStorage.setItem('screen-code', m.code);
            break;
          case 'error':
            // If the network dropped on both devices, the phone can get back
            // before the screen. Rejoin with the same token once it is back.
            if (phone && !fresh && failedJoins++ < 15) {
              ws.close();
            } else {
              setOnline(false);
              setRoom(undefined);
              setError(m.message);
            }
            break;
          case 'room':
            if (phase !== m.room.phase) {
              phase = m.room.phase;
              inputs.current = {};
              if (['lobby', 'loading'].includes(phase)) setHud(undefined);
            }
            setRoom(m.room);
            break;
          case 'input': {
            const p = inputs.current[m.id] ?? neutral();
            m.keys.forEach((v: boolean, i: number) => {
              if (v && !p.keys[i]) p.tap[i] = true;
            });
            if (Math.hypot(p.x, p.y) < 0.36 && Math.hypot(m.x, m.y) >= 0.36) p.nudge = [m.x, m.y];
            Object.assign(p, { x: m.x, y: m.y, keys: m.keys });
            inputs.current[m.id] = p;
            break;
          }
          case 'hud':
            setHud(m.data);
            break;
          case 'buzz':
            buzz(36);
            break;
        }
      };
      ws.onclose = () => {
        if (!running) return;
        setOnline(false);
        inputs.current = {};
        timer = window.setTimeout(connect, 1100);
      };
    }
    connect();
    return () => {
      running = false;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, [phone, code, send]);
  return { room, id, online, error, hud, send, inputs };
}
export type Link = ReturnType<typeof useLink>;
export type Joined = Link & { room: Room };
export function buzz(n = 14) {
  if (localStorage.getItem('haptics') !== 'off') navigator.vibrate?.(n);
}
export function fullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
const fx = new Map<string, HTMLAudioElement>();
const sounds = ['kick', 'rush', 'crash', 'hit', 'crowd', 'return', 'turn', 'clink'] as const;
export function unlock() {
  for (const key of sounds)
    if (!fx.has(key)) {
      const audio = new Audio('/fx/' + key + '.mp3');
      audio.preload = 'auto';
      fx.set(key, audio);
    }
}
export function sound(key: (typeof sounds)[number]) {
  if (localStorage.getItem('audio') === 'off') return;
  unlock();
  const a = fx.get(key)!;
  if (!a.paused && a.currentTime < 0.11) return;
  a.currentTime = 0;
  a.volume = key === 'crowd' ? 0.32 : 0.55;
  void a.play().catch(() => {});
}
