import { lazy, Suspense, useState, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import motorCredits from '../notices/motor.txt?raw';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  Copy,
  Crown,
  Expand,
  Grid2x2,
  Home,
  Info,
  Keyboard,
  Maximize,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Smartphone,
  Star,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { gameFor, games, type Game, type Room, type Result } from './shared/catalog';
import { useLink, unlock, fullscreen, type Joined } from './connection';
import Phone from './Phone';
const Session = lazy(() => import('./play/Session'));
const params = new URLSearchParams(location.search);
const phone =
  params.get('mode') !== 'screen' &&
  (params.has('room') ||
    params.get('mode') === 'controller' ||
    (matchMedia('(pointer:coarse)').matches && Math.min(innerHeight, innerWidth) < 620));
export default function App() {
  if (phone) return <Phone />;
  return <Console />;
}
export const Brand = () => (
  <span className="brand">
    <img src="/mark.svg" />
    PlayCast
  </span>
);
export function Cover({ game: g }: { game: Game }) {
  if (g.id === 'apex' || g.id === 'summit')
    return (
      <div className="art" aria-hidden="true">
        <div
          style={{
            backgroundImage: 'url(/art/' + g.id + '.jpg)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      </div>
    );
  const n = games.indexOf(g) - 2;
  return (
    <div className="art" aria-hidden="true">
      <div
        style={{
          backgroundImage: 'url(/art/' + (n < 4 ? 'sun' : 'moon') + '.png)',
          backgroundPosition: (n % 2 ? 'right' : 'left') + ' ' + (n % 4 >= 2 ? 'bottom' : 'top'),
        }}
      />
    </div>
  );
}
export function Button({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={'primary ' + (props.className || '')}>
      {children}
    </button>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={title}
    >
      <section>
        <div className="row spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
const filters = [
  'All games',
  'Versus',
  'Co-op',
  'Teams',
  'Racing',
  'Sports',
  'Adventure',
  'Platformers',
  'Party',
  'Puzzle',
  'Cooking',
  'Fighting',
  'Strategy',
];
export function matches(game: Game, query: string, category = 'All games') {
  return (
    (category === 'All games' ||
      category === game.genre ||
      category === game.mode ||
      (category === 'Platformers' && game.id === 'vault')) &&
    [
      game.title,
      game.subtitle,
      game.genre,
      game.mode,
      game.id === 'vault' ? 'platformer' : game.genre === 'Racing' ? 'car racing cars' : '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim())
  );
}
export function Badge({ game }: { game: Game }) {
  return (
    <div className="meta">
      <span>{game.genre}</span>
      <span>
        <Users />
        1–8
      </span>
      <span>
        <Clock3 />
        {game.length}
      </span>
    </div>
  );
}
function Hero({
  game: g,
  start,
  detail,
  choose,
}: {
  game: Game;
  start: () => void;
  detail: () => void;
  choose: (g: Game) => void;
}) {
  const ix = games.indexOf(g);
  return (
    <article className="hero" data-feature={g.id}>
      <div className="poster" key={g.id}>
        <Cover game={g} />
      </div>
      <div className="heroCopy">
        <div className="kicker">
          <Star size={14} fill="currentColor" />
          Featured game
        </div>
        <div className="wordmark" key={ix}>
          <h1>{g.title}</h1>
          <span style={{ color: g.accent }}>{g.subtitle}</span>
        </div>
        <Badge game={g} />
        <p>{g.text}</p>
        <div className="row">
          <Button onClick={start} data-action="play">
            <Play fill="currentColor" />
            Play now
          </Button>
          <button className="secondary" onClick={detail}>
            <Info />
            How to play
          </button>
        </div>
      </div>
      <div className="slider row">
        {games.map((game) => (
          <button
            key={game.id}
            aria-label={'Feature ' + game.title}
            className={game === g ? 'current' : ''}
            onClick={() => choose(game)}
          />
        ))}
      </div>
      <div className="heroNav row">
        {[-1, 1].map((d) => (
          <button
            className="glass icon"
            key={d}
            aria-label={d < 0 ? 'Previous game' : 'Next game'}
            onClick={() => choose(games[(ix + d + games.length) % games.length])}
          >
            {d < 0 ? <ChevronLeft /> : <ChevronRight />}
          </button>
        ))}
      </div>
    </article>
  );
}
function Party({ link, large = false }: { link: Joined; large?: boolean }) {
  const { room, send } = link;
  const [addresses, setAddresses] = useState<string[]>([]);
  const [origin, setOrigin] = useState(location.origin);
  const [copied, copy] = useState(false);
  const [zoom, setZoom] = useState(false);
  const players = room.guests.filter((g) => g.online);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  useEffect(() => {
    if (!local) return;
    const update = () =>
      fetch('/api/pairing')
        .then((r) => r.json())
        .then(({ origins }) => {
          setAddresses(origins);
          setOrigin(
            origins.includes(localStorage.getItem('adapter'))
              ? localStorage.getItem('adapter')!
              : origins[0] || location.origin,
          );
        })
        .catch(() => {});
    update();
    window.addEventListener('focus', update);
    return () => window.removeEventListener('focus', update);
  }, []);
  const url = origin + '/?room=' + room.code;
  const qr = (
    <QRCodeSVG
      fgColor="#0e1020"
      level="M"
      value={url}
      data-join-url={url}
      size={large ? 200 : 140}
      marginSize={3}
    />
  );
  const share = async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy(true);
      setTimeout(() => copy(false), 1700);
    } catch {
      prompt('Controller link', url);
    }
  };
  return (
    <aside className={'party ' + (large ? 'large' : '')}>
      <div className="spread row">
        <h2>Your party</h2>
        <div className={'live ' + (!link.online ? 'lost' : '')}>
          <i />
          {link.online ? 'Live' : 'Offline'}
        </div>
      </div>
      <div className="join">
        <button className="qr" aria-label="Enlarge QR code" onClick={() => setZoom(true)}>
          {qr}
          <Expand />
        </button>
        <div className="code">
          <strong>Scan to join</strong>
          <p>Use your phone as a controller</p>
          <small>Room code</small>
          <button className="digits row" onClick={share} aria-label="Copy controller link">
            {room.code}
            {copied ? <Check /> : <Copy />}
          </button>
        </div>
      </div>
      <div className="roomList">
        <div className="row spread">
          <strong>Players</strong>
          <small>{players.length + (room.keyboard && players.length < 8 ? 1 : 0)} / 8</small>
        </div>
        {players.map((p) => (
          <div key={p.id} className="seat row" style={{ '--tint': p.color } as CSSProperties}>
            <b>{p.name[0]}</b>
            {p.name}
            {room.leader === p.id && <Crown size={15} />}
            <Smartphone />
          </div>
        ))}
        {room.keyboard && players.length < 8 ? (
          <div className="seat row">
            <Keyboard />
            PC keyboard
            <button
              className="icon"
              aria-label="Remove keyboard"
              onClick={() => send({ type: 'keyboard', on: false })}
            >
              <X />
            </button>
          </div>
        ) : players.length < 8 ? (
          <button className="joinKeyboard" onClick={() => send({ type: 'keyboard', on: true })}>
            <Keyboard />
            {players.length ? 'Add keyboard player' : 'Play with keyboard'}
            <Plus />
          </button>
        ) : null}
      </div>
      <div className="network">
        <button onClick={() => setZoom(true)}>
          <Wifi />
          Connection help
        </button>
        <a href={url} target="_blank" rel="noreferrer" title="Open controller in a tab">
          <Smartphone />
          Open pad
        </a>
      </div>
      {zoom && (
        <Dialog title="Connect your phone" close={() => setZoom(false)}>
          <div className="bigQr">
            {qr}
            <h1>{room.code}</h1>
          </div>
          <p>
            {location.hostname.endsWith('preview.chatgpt.site')
              ? 'This preview needs the same signed-in account on each device. Use the local PC package for guests.'
              : local && addresses.length === 0
                ? 'Connect your PC to Wi-Fi and refresh. A phone cannot reach localhost.'
                : 'Connect to the same Wi-Fi and scan the QR code or open the address below on your phone.'}
          </p>
          <p>
            For manual pairing, open <strong className="url">{origin}/?mode=controller</strong> on your phone
            and enter {room.code}.
          </p>
          <a className="url" href={url} target="_blank" rel="noreferrer">
            {url}
          </a>
          {addresses.length > 1 && (
            <label>
              PC network{' '}
              <select
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value);
                  localStorage.setItem('adapter', e.target.value);
                }}
              >
                {addresses.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
          )}
          <Button onClick={share}>{copied ? 'Copied' : 'Copy link'}</Button>
        </Dialog>
      )}
    </aside>
  );
}
export function Results({ room, send, can = true }: { room: Room; send: Joined['send']; can?: boolean }) {
  const r = room.result!;
  return (
    <div className="result panel">
      <div className="trophy">
        <Trophy />
      </div>
      <div className="kicker">{gameFor(room.game).title} · Results</div>
      <h1>{r.title}</h1>
      {r.scores.map((s, i) => (
        <div key={s.id} className="row rank">
          <small>{i + 1}</small>
          <i style={{ background: s.color }} />
          {s.name}
          <strong>{s.stat}</strong>
        </div>
      ))}
      {can ? (
        <div className="row">
          <Button onClick={() => send({ type: 'start' })}>
            <RotateCcw />
            Play again
          </Button>
          <button className="secondary" onClick={() => send({ type: 'lobby' })}>
            Lobby
          </button>
        </div>
      ) : (
        <p>Waiting for your party leader</p>
      )}
    </div>
  );
}
function Console() {
  const link = useLink(false, '');
  const { room, send } = link;
  const [tab, go] = useState('Discover'),
    [modal, setModal] = useState(''),
    [category, filter] = useState('All games'),
    [query, search] = useState(''),
    [board, setBoard] = useState<string>('apex');
  const [audio, setAudio] = useState(localStorage.audio !== 'off');
  const [quality, setQuality] = useState(localStorage.quality || 'Auto');
  const [motion, setMotion] = useState(localStorage.motion !== 'off');
  const [scores, setScores] = useState<Record<string, Result['scores']>>(() =>
    JSON.parse(localStorage.matches || '{}'),
  );
  const box = useRef<HTMLInputElement>(null);
  const g = gameFor(modal.startsWith('details-') ? modal.slice(8) : room?.game || 'apex');
  const live = room && ['loading', 'running', 'paused'].includes(room.phase);
  const pick = (v: Game) => send({ type: 'select', id: v.id });
  const launch = (v: Game) => {
    unlock();
    setModal('');
    send({ type: 'start', id: v.id });
  };
  const toggleSound = () => {
    unlock();
    localStorage.audio = audio ? 'off' : 'on';
    setAudio(!audio);
  };
  useEffect(() => {
    document.body.classList.toggle('still', !motion);
  }, [motion]);
  useEffect(() => {
    if (!room) return;
    setModal('');
    window.scrollTo(0, 0);
    if (room.phase === 'results' && room.result && localStorage.last !== room.code + '-' + room.round) {
      localStorage.last = room.code + '-' + room.round;
      const next = {
        ...scores,
        [room.game]: [
          ...(scores[room.game] || []),
          ...room.result.scores.filter((p) => !p.id.startsWith('cpu')),
        ]
          .sort((a, b) => b.points - a.points)
          .slice(0, 10),
      };
      localStorage.matches = JSON.stringify(next);
      setScores(next);
      setBoard(room.game);
    }
  }, [room?.phase, room?.round]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Escape') {
          search('');
          e.target.blur();
        }
        return;
      }
      if (modal) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (room?.phase === 'running') send({ type: 'pause' });
        else if (room?.phase === 'paused') send({ type: 'resume' });
      }
      if (room?.phase !== 'lobby') return;
      if (e.key === '/') {
        e.preventDefault();
        go('Library');
        setTimeout(() => box.current?.focus(), 25);
      }
      if (e.key === 'Home') go('Discover');
      if (tab === 'Discover' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))
        pick(games[(games.indexOf(g) + (e.key === 'ArrowLeft' ? games.length - 1 : 1)) % games.length]);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [room, modal, tab, g]);
  if (!room)
    return (
      <main className="center">
        <Brand />
        <p>Connecting to your console…</p>
      </main>
    );
  const joined = { ...link, room };
  const filtered = games.filter((v) => matches(v, query, category));
  const soundIcon = (
    <button className="icon" aria-label={audio ? 'Mute sound' : 'Enable sound'} onClick={toggleSound}>
      {audio ? <Volume2 /> : <VolumeX />}
    </button>
  );
  const full = (
    <button className="icon" aria-label="Fullscreen" onClick={fullscreen}>
      <Maximize />
    </button>
  );
  return (
    <>
      {live ? (
        <div className="liveGame">
          <Suspense fallback={<div className="center">Loading {g.title}…</div>}>
            <Session key={room.round} link={joined} quality={quality} motion={motion} />
          </Suspense>
          <div className="gameTools row">
            {soundIcon}
            {full}
            <button aria-label="Pause" className="icon" onClick={() => send({ type: 'pause' })}>
              <Pause fill="currentColor" />
            </button>
          </div>
          {room.phase === 'paused' && (
            <div className="overlay">
              <section className="panel pause">
                <div className="kicker">{g.title}</div>
                <h1>Paused</h1>
                <p>
                  {room.roster.some(
                    (p) => p.id !== 'desk' && !room.guests.some((m) => m.id === p.id && m.online),
                  )
                    ? 'A controller disconnected. Rejoin from the same phone or restart with the current party.'
                    : g.goal}
                </p>
                <Button onClick={() => send({ type: 'resume' })}>
                  <Play />
                  Resume
                </Button>
                <button className="secondary" onClick={() => launch(g)}>
                  <RotateCcw />
                  Restart
                </button>
                <button className="secondary" onClick={() => send({ type: 'lobby' })}>
                  <Home />
                  Return to lobby
                </button>
              </section>
            </div>
          )}
        </div>
      ) : (
        <>
          <header className="top">
            <div className="shell row">
              <button
                onClick={() => {
                  go('Discover');
                  search('');
                  send({ type: 'lobby' });
                }}
              >
                <Brand />
              </button>
              <nav>
                {['Discover', 'Library', 'Leaderboard'].map((t, i) => {
                  const I = [Home, Grid2x2, Trophy][i];
                  return (
                    <button
                      key={t}
                      aria-current={tab === t && room.phase === 'lobby'}
                      onClick={() => {
                        go(t);
                        search('');
                        filter('All games');
                        if (room.phase !== 'lobby') send({ type: 'lobby' });
                      }}
                    >
                      <I />
                      {t}
                    </button>
                  );
                })}
              </nav>
              <div className="actions row">
                <button
                  className="icon"
                  aria-label="Search games"
                  onClick={() => {
                    send({ type: 'lobby' });
                    go('Library');
                    setTimeout(() => box.current?.focus(), 40);
                  }}
                >
                  <Search />
                </button>
                {soundIcon}
                {full}
                <button className="icon" aria-label="Settings" onClick={() => setModal('settings')}>
                  <Settings2 />
                </button>
              </div>
            </div>
          </header>
          {room.phase === 'results' ? (
            <main className="center">
              <Results room={room} send={send} />
            </main>
          ) : (
            <main className="shell lobby" key={tab}>
              {tab === 'Discover' && (
                <div className="headline">
                  <Hero game={g} choose={pick} start={() => launch(g)} detail={() => setModal('details')} />
                  <Party link={joined} />
                </div>
              )}
              {tab === 'Leaderboard' ? (
                <div className="board panel">
                  <div className="row spread">
                    <h1>Leaderboard</h1>
                    <Trophy />
                  </div>
                  <p>Best results on this screen</p>
                  <select
                    aria-label="Leaderboard game"
                    value={board}
                    onChange={(e) => setBoard(e.target.value)}
                  >
                    {games.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                  {scores[board]?.length ? (
                    scores[board].map((s, i) => (
                      <div className="rank row" key={i}>
                        <small>{i + 1}</small>
                        <i style={{ background: s.color }} />
                        {s.name}
                        <strong>{s.stat}</strong>
                      </div>
                    ))
                  ) : (
                    <div className="empty">Finish a round to record your first score.</div>
                  )}
                  <Button onClick={() => launch(gameFor(board))}>Play {gameFor(board).title}</Button>
                </div>
              ) : (
                <section className="shelf">
                  <div className="row spread">
                    <h2>
                      {tab === 'Library' ? 'Game library' : 'All games'} <small>{filtered.length}</small>
                    </h2>
                    {tab === 'Library' ? (
                      <label className="search row">
                        <Search />
                        <input
                          autoComplete="off"
                          value={query}
                          onChange={(e) => search(e.target.value)}
                          ref={box}
                          placeholder="Search games or genres"
                        />
                        {query && (
                          <button aria-label="Clear" onClick={() => search('')}>
                            <X />
                          </button>
                        )}
                      </label>
                    ) : (
                      <button className="all row" onClick={() => go('Library')}>
                        View library <ArrowRight size={17} />
                      </button>
                    )}
                  </div>
                  <div className="filters">
                    {filters.slice(0, tab === 'Library' ? filters.length : 4).map((c) => (
                      <button aria-pressed={category === c} key={c} onClick={() => filter(c)}>
                        {c === 'All games' ? <Grid2x2 /> : c === 'Versus' ? <Zap /> : <Users />}
                        {c === 'Versus' ? 'Competitive' : c}
                      </button>
                    ))}
                  </div>
                  <div className="library">
                    {filtered.map((v) => (
                      <button
                        className="card"
                        key={v.id}
                        data-game={v.id}
                        onClick={() => {
                          pick(v);
                          setModal('details-' + v.id);
                        }}
                      >
                        <div className="cardArt">
                          <Cover game={v} />
                          <span>
                            <Users /> 1–8
                          </span>
                          <b>
                            <Play fill="currentColor" />
                          </b>
                        </div>
                        <div className="cardInfo">
                          <strong>{v.title}</strong>
                          <small>
                            {v.genre} <em>•</em> {v.mode}
                          </small>
                        </div>
                      </button>
                    ))}
                  </div>
                  {!filtered.length && (
                    <div className="empty">
                      No matching games.{' '}
                      <button
                        onClick={() => {
                          filter('All games');
                          search('');
                        }}
                      >
                        Show all games
                      </button>
                    </div>
                  )}
                </section>
              )}
            </main>
          )}
        </>
      )}
      {modal.startsWith('details') && (
        <Dialog title={g.title} close={() => setModal('')}>
          <div className="detailArt">
            <Cover game={g} />
          </div>
          <Badge game={g} />
          <p>{g.goal}</p>
          <div className="how">
            <Keyboard />
            {g.id === 'apex' || g.id === 'summit'
              ? 'A / D to steer · W or ↑ for gas · S or ↓ to brake'
              : g.pad === 'choices'
                ? '1, 2, 3, 4  ·  ' + g.buttons.join(' / ')
                : 'Arrows or WASD  ·  Space to ' +
                  g.buttons[0].toLowerCase() +
                  (g.buttons[1] ? '  ·  Shift to ' + g.buttons[1].toLowerCase() : '')}
          </div>
          <Button onClick={() => launch(g)}>
            <Play fill="currentColor" />
            Play {g.title}
          </Button>
          {(g.id === 'apex' || g.id === 'summit') && (
            <details className="credits">
              <summary>Vehicle and scenery credits</summary>
              <p>{motorCredits}</p>
            </details>
          )}
        </Dialog>
      )}
      {modal === 'settings' && (
        <Dialog title="Settings" close={() => setModal('')}>
          <label>
            Graphics
            <select
              value={quality}
              onChange={(e) => {
                localStorage.quality = e.target.value;
                setQuality(e.target.value);
              }}
            >
              {['Auto', 'Performance', 'High'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Sound effects
            <input type="checkbox" checked={audio} onChange={toggleSound} />
          </label>
          <label>
            Camera motion
            <input
              type="checkbox"
              checked={motion}
              onChange={() => {
                localStorage.motion = motion ? 'off' : 'on';
                setMotion(!motion);
              }}
            />
          </label>
          <label>
            AI rivals in multiplayer
            <input
              type="checkbox"
              checked={room.bots}
              onChange={() => send({ type: 'bots', on: !room.bots })}
            />
          </label>
          <p>
            Apex GT supports solo laps with AI turned off. Summit Rally is a time trial. Sports teams are
            balanced automatically. Press P or Esc to pause a game.
          </p>
          <Button onClick={() => setModal('')}>Done</Button>
        </Dialog>
      )}
      {!link.online && <div className="toast">Reconnecting to the room…</div>}
    </>
  );
}
