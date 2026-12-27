import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Crown,
  Expand,
  Home,
  Pause,
  Play,
  Settings2,
  Users,
} from 'lucide-react';
import { Brand, Cover, Dialog, Button, Results } from './App';
import { buzz, fullscreen, useLink, type Joined } from './connection';
import { games, gameFor } from './shared/catalog';

export default function Phone() {
  const initial = new URLSearchParams(location.search).get('room')?.replace(/\D/g, '').slice(0, 4) || '';
  const [code, setCode] = useState(initial);
  const link = useLink(true, initial);
  const [name, rename] = useState(localStorage.getItem('pc-name') || '');
  if (!link.room)
    return (
      <div className="joinScreen center">
        <Brand />
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem('pc-name', name);
            if (code.length === 4) location.assign('/?room=' + code);
          }}
        >
          <h2>{initial && !link.error ? 'Connecting…' : 'Join a party'}</h2>
          <p>{link.error || 'Enter the four digits shown on your TV or PC.'}</p>
          <input
            inputMode="numeric"
            aria-label="Room code"
            placeholder="0000"
            className="roomfield"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          <input
            maxLength={16}
            value={name}
            aria-label="Name"
            onChange={(e) => rename(e.target.value)}
            placeholder="Your name (optional)"
          />
          <Button disabled={code.length !== 4}>Join room</Button>
        </form>
      </div>
    );
  return <Hand link={{ ...link, room: link.room }} />;
}
function Hand({ link }: { link: Joined }) {
  const { id, room, send, online } = link;
  const me = room.guests.find((p) => p.id === id),
    lead = room.leader === id,
    g = gameFor(room.game);
  const [menu, show] = useState(false);
  const [name, edit] = useState('');
  const [vibe, toggle] = useState(localStorage.haptics !== 'off');
  useEffect(() => {
    let active = true,
      lock: WakeLockSentinel | undefined;
    const request = async () => {
      if (document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (!active) void lock.release();
      } catch {}
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      active = false;
      void lock?.release();
      document.removeEventListener('visibilitychange', request);
    };
  }, []);
  if (!me) return <div className="center">Reconnecting…</div>;
  const playing = room.phase === 'running';
  return (
    <main className="hand" data-phase={room.phase} style={{ '--tint': me.color } as CSSProperties}>
      <header className="row">
        <button
          className="icon"
          aria-label="Controller settings"
          onClick={() => {
            show(true);
            edit(me.name);
          }}
        >
          <Settings2 />
        </button>
        <i />
        {me.name}
        {lead && <Crown />}
        <small>#{room.code}</small>
        <button className="icon" aria-label="Fullscreen" onClick={fullscreen}>
          <Expand />
        </button>
        {lead && playing && (
          <button className="icon" aria-label="Pause" onClick={() => send({ type: 'pause' })}>
            <Pause />
          </button>
        )}
      </header>
      {!online || !room.online ? (
        <div className="center">Waiting for your screen…</div>
      ) : room.phase === 'lobby' ? (
        <>
          <div className="mobileLobby">
            <div className="spread row">
              <h2>{lead ? 'Choose a game' : 'Your party'}</h2>
              <span className="row">
                <Users />
                {room.guests.filter((p) => p.online).length}/8
              </span>
            </div>
            <div className="mobileFeature">
              <Cover game={g} />
              <b>{g.title}</b>
            </div>
            <p>{g.goal}</p>
            {lead ? (
              <div className="mobileCards">
                {games.map((v) => (
                  <button
                    data-select={v.id}
                    key={v.id}
                    aria-pressed={v === g}
                    onClick={() => {
                      buzz();
                      send({ type: 'select', id: v.id });
                    }}
                  >
                    <Cover game={v} />
                    <strong>{v.title}</strong>
                  </button>
                ))}
              </div>
            ) : (
              <div className="partyNames">
                {room.guests
                  .filter((p) => p.online)
                  .map((p) => (
                    <span style={{ color: p.color }} key={p.id}>
                      {p.name}
                      {p.id === room.leader ? ' · Leader' : ''}
                    </span>
                  ))}
              </div>
            )}
          </div>
          <footer>
            {lead ? (
              <Button
                onClick={() => {
                  buzz(28);
                  send({ type: 'start', id: g.id });
                }}
              >
                <Play fill="currentColor" />
                Play {g.title}
              </Button>
            ) : (
              <p>Waiting for the party leader to start</p>
            )}
          </footer>
        </>
      ) : room.phase === 'results' ? (
        <Results room={room} send={send} can={lead} />
      ) : room.phase === 'paused' ? (
        <div className="center">
          <h1>Paused</h1>
          <p>{g.goal}</p>
          {lead ? (
            <>
              <Button onClick={() => send({ type: 'resume' })}>Resume</Button>
              <button className="secondary" onClick={() => send({ type: 'lobby' })}>
                <Home />
                Return to lobby
              </button>
            </>
          ) : (
            <p>Waiting for the party leader</p>
          )}
        </div>
      ) : room.phase === 'loading' ? (
        <div className="center">
          <h2>{g.title}</h2>
          <p>{g.goal}</p>Loading on the big screen…
        </div>
      ) : room.roster.some((p) => p.id === id) ? (
        <Controls key={room.round} link={link} disabled={menu} />
      ) : (
        <div className="center">
          <h2>You’re in the room</h2>
          <p>You'll play next round. The current match has already started.</p>
        </div>
      )}
      {menu && (
        <Dialog title="Controller" close={() => show(false)}>
          <input
            aria-label="Player name"
            maxLength={16}
            value={name}
            onChange={(e) => edit(e.target.value)}
          />
          <label>
            Vibration
            <input
              type="checkbox"
              checked={vibe}
              onChange={() => {
                localStorage.haptics = vibe ? 'off' : 'on';
                toggle(!vibe);
                buzz();
              }}
            />
          </label>
          <Button
            onClick={() => {
              localStorage.setItem('pc-name', name);
              send({ type: 'profile', name });
              show(false);
            }}
          >
            Save
          </Button>
          <button
            className="secondary"
            onClick={() => {
              send({ type: 'leave' });
              location.replace('/?mode=controller');
            }}
          >
            Leave room
          </button>
        </Dialog>
      )}
    </main>
  );
}
function Controls({ link, disabled }: { link: Joined; disabled: boolean }) {
  const { room, hud, id, send } = link,
    g = gameFor(room.game);
  const seat = room.roster.findIndex((p) => p.id === id);
  const state = useRef({ keys: new Map<number, number>(), stick: -1, x: 0, y: 0 });
  const thumb = useRef<HTMLDivElement>(null);
  const [pressed, set] = useState<boolean[]>([]);
  const publish = () => {
    const { keys, x, y } = state.current,
      k = new Set(keys.values());
    const buttons = [0, 1, 2, 3].map((i) => k.has(i));
    send({ type: 'pad', x: g.pad === 'drive' ? Number(k.has(5)) - Number(k.has(4)) : x, y, keys: buttons });
    if (thumb.current) thumb.current.style.transform = 'translate(' + x * 83 + '%,' + y * 83 + '%)';
  };
  function release(n: number) {
    const s = state.current;
    const stick = s.stick === n;
    if (!s.keys.delete(n) && !stick) return;
    if (stick) {
      s.stick = -1;
      s.x = s.y = 0;
    }
    set(Array.from({ length: 6 }, (_, i) => [...s.keys.values()].includes(i)));
    publish();
  }
  function reset() {
    state.current = { keys: new Map(), stick: -1, x: 0, y: 0 };
    set([]);
    publish();
  }
  useEffect(() => {
    if (disabled) reset();
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', reset);
      reset();
    };
  }, [disabled]);
  function drag(e: PointerEvent<HTMLDivElement>) {
    const s = state.current;
    if (s.stick !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect(),
      x = (e.clientX - r.left - r.width / 2) / (0.34 * r.width),
      y = (e.clientY - r.top - r.height / 2) / (0.34 * r.height),
      d = Math.hypot(x, y);
    s.x = d < 0.13 ? 0 : x / Math.max(1, d);
    s.y = d < 0.13 ? 0 : y / Math.max(1, d);
    publish();
  }
  const button = (label: React.ReactNode, i: number) => (
    <button
      key={i}
      className="padBtn"
      data-key={i}
      aria-pressed={!!pressed[i]}
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        state.current.keys.set(e.pointerId, i);
        set((p) => {
          const q = [...p];
          q[i] = true;
          return q;
        });
        publish();
        buzz();
      }}
    >
      {label}
    </button>
  );
  return (
    <div
      className="controls"
      onContextMenu={(e) => e.preventDefault()}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onPointerUp={(e) => release(e.pointerId)}
    >
      <div className="padInfo">
        <strong>{hud?.headline || g.title}</strong>
        <span>{hud?.personal?.[seat] || hud?.hint || g.text}</span>
      </div>
      <div className={'hands ' + (g.pad === 'stick' ? 'analog' : g.pad)}>
        {g.pad === 'stick' && (
          <div
            className="stick"
            data-stick="true"
            onPointerDown={(e) => {
              if (disabled || state.current.stick !== -1) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              state.current.stick = e.pointerId;
              drag(e);
            }}
            onPointerMove={drag}
          >
            <ArrowUp />
            <ArrowLeft />
            <ArrowDown />
            <ArrowRight />
            <div ref={thumb} />
          </div>
        )}
        {g.pad === 'drive' && (
          <div className="arrows">
            {button(<ArrowLeft />, 4)}
            {button(<ArrowRight />, 5)}
          </div>
        )}
        <div className={'keys k' + g.buttons.length}>{g.buttons.map(button)}</div>
      </div>
      <div className="padBottom spread row">
        <b>{g.title}</b>
        <strong>{hud?.stats?.[seat]}</strong>
      </div>
    </div>
  );
}
