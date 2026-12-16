import { useEffect, useRef, useState } from 'react';
import { Clock, Compass, MapPin } from 'lucide-react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface MapPinGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface LandmarkTarget {
  city: string;
  country: string;
  clue: string;
  // Normalized equirectangular map positions (0..1)
  x: number;
  y: number;
}

const LANDMARKS: LandmarkTarget[] = [
  { city: 'Paris', country: 'France', clue: 'Home of the Eiffel Tower & Louvre', x: 0.506, y: 0.28 },
  { city: 'New York', country: 'USA', clue: 'Statue of Liberty & Times Square', x: 0.29, y: 0.33 },
  { city: 'Tokyo', country: 'Japan', clue: 'Shibuya Crossing & Mount Fuji nearby', x: 0.855, y: 0.355 },
  { city: 'Cairo', country: 'Egypt', clue: 'Great Pyramids of Giza on the Nile', x: 0.578, y: 0.42 },
  { city: 'Rio de Janeiro', country: 'Brazil', clue: 'Christ the Redeemer & Copacabana', x: 0.37, y: 0.68 },
  { city: 'Sydney', country: 'Australia', clue: 'Iconic white sails of the Opera House', x: 0.895, y: 0.74 },
  { city: 'Mumbai', country: 'India', clue: 'Gateway of India on the Arabian Sea', x: 0.695, y: 0.48 },
];

interface PinPlayer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  score: number;
  pin: { x: number; y: number } | null;
  lastPts: number;
}

const TOTAL_ROUNDS = 6;
const ROUND_MS = 12000;
const REVEAL_MS = 3400;
const BOT_NAMES = ['AtlasAI', 'Magellan', 'Compass', 'Globe'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

export function MapPinGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: MapPinGameProps) {
  const [targets] = useState<LandmarkTarget[]>(() => [...LANDMARKS].slice(0, TOTAL_ROUNDS));
  const [roundIdx, setRoundIdx] = useState(0);
  const [stage, setStage] = useState<'PIN' | 'REVEAL'>('PIN');
  const [timeLeft, setTimeLeft] = useState(12);
  const [roster, setRoster] = useState<PinPlayer[]>([]);

  const stateRef = useRef<{
    roundIdx: number;
    stage: 'PIN' | 'REVEAL';
    stageStart: number;
    deadline: number;
    roster: PinPlayer[];
    botTimers: { id: string; delay: number; done: boolean }[];
    finished: boolean;
  }>({
    roundIdx: 0,
    stage: 'PIN',
    stageStart: 0,
    deadline: 0,
    roster: [],
    botTimers: [],
    finished: false,
  });

  useEffect(() => {
    const connected = players.filter((p) => p.connected);
    const list: PinPlayer[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      score: 0,
      pin: null,
      lastPts: 0,
    }));

    if (fillBots) {
      let b = 0;
      while (list.length < 4 && b < BOT_NAMES.length) {
        list.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          score: 0,
          pin: null,
          lastPts: 0,
        });
        b++;
      }
    } else if (list.length === 0) {
      list.push({
        id: 'local-kb',
        name: 'Host Explorer',
        color: '#3B82F6',
        isBot: false,
        score: 0,
        pin: null,
        lastPts: 0,
      });
    }

    const s = stateRef.current;
    s.roster = list;

    const startRound = (idx: number) => {
      const now = performance.now();
      const target = targets[idx];
      s.roundIdx = idx;
      s.stage = 'PIN';
      s.stageStart = now;
      s.deadline = now + ROUND_MS;
      for (const p of s.roster) {
        p.pin = null;
        p.lastPts = 0;
      }
      s.botTimers = s.roster
        .filter((p) => p.isBot)
        .map((b) => ({
          id: b.id,
          delay: 1800 + Math.random() * 5400,
          done: false,
        }));

      setRoundIdx(idx);
      setStage('PIN');
      setRoster(s.roster.map((p) => ({ ...p })));
      sound.tick();

      onSendHud({
        phase: 'PLAYING',
        activeGame: 'map-pin',
        lockedOut: false,
        promptTitle: `Find ${target.city}, ${target.country}`,
        promptDetail: 'Tap the World Map on your phone to drop your pin!',
      });
    };

    const revealRound = () => {
      const target = targets[s.roundIdx];
      s.stage = 'REVEAL';
      s.deadline = performance.now() + REVEAL_MS;

      for (const p of s.roster) {
        if (!p.pin) {
          p.lastPts = 0;
          continue;
        }
        const dist = Math.hypot(p.pin.x - target.x, p.pin.y - target.y);
        const pts = Math.max(50, Math.round(1000 * Math.exp(-dist * 5.2)));
        p.lastPts = pts;
        p.score += pts;
        if (!p.isBot) onVibrate(p.id, pts > 650 ? [30, 20, 50] : 25);
      }

      sound.success();
      setStage('REVEAL');
      setRoster(s.roster.map((p) => ({ ...p })));
      onSendHud({
        phase: 'PLAYING',
        activeGame: 'map-pin',
        lockedOut: true,
        promptTitle: `${target.city} Revealed!`,
        promptDetail: 'Check your accuracy on the Big Screen',
      });
    };

    startRound(0);

    let rafId = 0;
    const tick = (now: number) => {
      if (s.finished) return;

      if (s.stage === 'PIN') {
        for (const p of s.roster) {
          if (p.isBot || p.pin) continue;
          const inp = inputsRef.current[p.id];
          if (inp && inp.kind === 'pin' && inp.pinX !== undefined && inp.pinY !== undefined) {
            p.pin = {
              x: Math.max(0.02, Math.min(0.98, inp.pinX)),
              y: Math.max(0.04, Math.min(0.96, inp.pinY)),
            };
            inputsRef.current[p.id] = { kind: 'analog', dx: 0, dy: 0 };
            sound.tick();
            onVibrate(p.id, 22);
            onSendHud(
              {
                phase: 'PLAYING',
                activeGame: 'map-pin',
                lockedOut: true,
                promptTitle: 'Pin Dropped!',
                promptDetail: 'Waiting for other explorers...',
              },
              p.id
            );
            setRoster(s.roster.map((pl) => ({ ...pl })));
          }
        }

        const elapsed = now - s.stageStart;
        const target = targets[s.roundIdx];
        let botChanged = false;
        for (const bt of s.botTimers) {
          if (!bt.done && elapsed >= bt.delay) {
            bt.done = true;
            const bot = s.roster.find((p) => p.id === bt.id);
            if (bot) {
              bot.pin = {
                x: Math.max(0.05, Math.min(0.95, target.x + (Math.random() - 0.5) * 0.18)),
                y: Math.max(0.08, Math.min(0.92, target.y + (Math.random() - 0.5) * 0.18)),
              };
              botChanged = true;
            }
          }
        }
        if (botChanged) setRoster(s.roster.map((pl) => ({ ...pl })));

        setTimeLeft(Math.max(0, Math.ceil((s.deadline - now) / 1000)));
        if (s.roster.every((p) => p.pin !== null) || now >= s.deadline) {
          revealRound();
        }
      } else {
        if (now >= s.deadline) {
          if (s.roundIdx + 1 < TOTAL_ROUNDS) {
            startRound(s.roundIdx + 1);
          } else {
            s.finished = true;
            sound.victory();
            const sorted = [...s.roster].sort((a, b) => b.score - a.score);
            onGameOver(
              sorted.map((p) => ({
                id: p.id,
                name: p.name,
                color: p.color,
                isBot: p.isBot,
                points: p.score,
                detail: `${p.score} Geo Pts`,
              }))
            );
            return;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver, targets]);

  const target = targets[roundIdx];

  const handleDesktopMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const s = stateRef.current;
    if (s.stage !== 'PIN') return;
    const firstHuman = s.roster.find((p) => !p.isBot && !p.pin);
    if (!firstHuman) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    firstHuman.pin = { x: nx, y: ny };
    sound.tick();
    setRoster(s.roster.map((pl) => ({ ...pl })));
  };

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-[#0B1221] p-5 md:p-6 space-y-4 shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Compass size={22} className="text-sky-400" />
          <div>
            <h2 className="font-display text-xl md:text-2xl font-bold text-white">
              Locate: {target.city}, {target.country}
            </h2>
            <p className="text-xs text-slate-400">
              Round {roundIdx + 1}/{TOTAL_ROUNDS} · {target.clue}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#161E31] border border-white/10 px-4 py-2 rounded-xl">
          <Clock size={16} className="text-amber-400" />
          <span className="font-mono text-xl font-bold text-white tabular-nums">
            {stage === 'PIN' ? `${timeLeft}s` : 'REVEAL'}
          </span>
        </div>
      </div>

      {/* Interactive Stylized World Map */}
      <div
        onClick={handleDesktopMapClick}
        className="relative aspect-[16/8] w-full rounded-xl overflow-hidden border border-sky-500/25 bg-[#071529] cursor-crosshair"
      >
        <svg viewBox="0 0 1000 500" className="w-full h-full">
          {/* Latitude/Longitude Grid */}
          <g stroke="rgba(56,189,248,0.12)" strokeWidth="1">
            {[100, 200, 300, 400].map((y) => (
              <line key={y} x1="0" y1={y} x2="1000" y2={y} />
            ))}
            {[125, 250, 375, 500, 625, 750, 875].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="500" />
            ))}
          </g>
          {/* Stylized Continents */}
          <g fill="#1D4E5F" stroke="#38BDF8" strokeWidth="1.5" opacity="0.92">
            {/* North America */}
            <polygon points="105,85 275,75 330,150 285,220 225,245 160,185" />
            {/* South America */}
            <polygon points="270,255 365,270 405,345 350,445 305,410 280,320" />
            {/* Europe */}
            <polygon points="460,95 570,85 590,155 515,175 465,155" />
            {/* Africa */}
            <polygon points="465,190 580,195 620,275 565,395 505,365 465,260" />
            {/* Asia */}
            <polygon points="585,80 875,95 900,205 795,265 685,255 600,195" />
            {/* Japan */}
            <polygon points="845,165 872,155 866,195 842,195" />
            {/* Australia */}
            <polygon points="790,325 915,320 925,405 835,415 785,375" />
          </g>

          {/* Reveal Distance Lines */}
          {stage === 'REVEAL' &&
            roster.map(
              (p) =>
                p.pin && (
                  <line
                    key={`line-${p.id}`}
                    x1={p.pin.x * 1000}
                    y1={p.pin.y * 500}
                    x2={target.x * 1000}
                    y2={target.y * 500}
                    stroke={p.color}
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                )
            )}
        </svg>

        {/* Target Marker on Reveal */}
        {stage === 'REVEAL' && (
          <div
            className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center pointer-events-none"
            style={{ left: `${target.x * 100}%`, top: `${target.y * 100}%` }}
          >
            <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-display text-xs font-bold shadow">
              {target.city}
            </span>
            <MapPin size={26} className="text-amber-400 fill-amber-400/40" />
          </div>
        )}

        {/* Player Pins on Reveal */}
        {stage === 'REVEAL' &&
          roster.map(
            (p) =>
              p.pin && (
                <div
                  key={`pin-${p.id}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
                  style={{ left: `${p.pin.x * 100}%`, top: `${p.pin.y * 100}%` }}
                >
                  <span
                    className="w-4 h-4 rounded-full border-2 border-white shadow"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="text-[10px] font-bold text-white bg-black/70 px-1.5 rounded mt-0.5">
                    {p.name}
                  </span>
                </div>
              )
          )}
      </div>

      {/* Player Status Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {roster.map((p) => (
          <div
            key={p.id}
            className="rounded-xl bg-[#161B22] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                <p className="text-[11px] text-slate-400">
                  {stage === 'PIN'
                    ? p.pin
                      ? 'Pin Placed'
                      : 'Aiming...'
                    : `+${p.lastPts} pts`}
                </p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-white tabular-nums">{p.score}</span>
          </div>
        ))}
      </div>

      <p className="text-center text-xs text-slate-500">
        Phone: Tap the world map to drop your pin · Desktop fallback: click directly on the map above
      </p>
    </div>
  );
}
