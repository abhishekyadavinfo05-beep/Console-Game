import { PartyStage } from '../shared/arena/PartyStage';
import { useEffect, useRef, useState } from 'react';
import {
  ControllerButtonId,
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface NeonReflexGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

type ButtonKey = 'A' | 'B' | 'X' | 'Y';

const BUTTON_META: Record<
  ButtonKey,
  { label: string; color: string; bg: string; shape: string; keyHint: string }
> = {
  A: { label: 'Emerald A', color: '#10B981', bg: 'rgba(16,185,129,0.18)', shape: 'Triangle', keyHint: '1' },
  B: { label: 'Coral B', color: '#FF5A36', bg: 'rgba(255,90,54,0.18)', shape: 'Circle', keyHint: '2' },
  X: { label: 'Amber X', color: '#F59E0B', bg: 'rgba(245,158,11,0.18)', shape: 'Square', keyHint: '3' },
  Y: { label: 'Cobalt Y', color: '#3B82F6', bg: 'rgba(59,130,246,0.18)', shape: 'Cross', keyHint: '4' },
};

type RoundKind = 'COLOR_TARGET' | 'HOLD_TRAP' | 'RAPID_MASH';

interface ReflexParticipant {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  score: number;
  lastResult: string;
  lockedOut: boolean;
  responded: boolean;
  mashCount: number;
}

const TOTAL_ROUNDS = 8;

export function NeonReflexGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: NeonReflexGameProps) {
  const [round, setRound] = useState(1);
  const [phase, setPhase] = useState<'WAIT' | 'GO' | 'ROUND_SUMMARY'>('WAIT');
  const [roundKind, setRoundKind] = useState<RoundKind>('COLOR_TARGET');
  const [targetButton, setTargetButton] = useState<ButtonKey>('A');
  const [timeLeftMs, setTimeLeftMs] = useState(0);
  const [participants, setParticipants] = useState<ReflexParticipant[]>([]);

  const stateRef = useRef<{
    round: number;
    phase: 'WAIT' | 'GO' | 'ROUND_SUMMARY';
    roundKind: RoundKind;
    targetButton: ButtonKey;
    goStartTime: number;
    phaseDeadline: number;
    correctOrder: number;
    participants: ReflexParticipant[];
    botTimers: number[];
    finished: boolean;
  }>({
    round: 1,
    phase: 'WAIT',
    roundKind: 'COLOR_TARGET',
    targetButton: 'A',
    goStartTime: 0,
    phaseDeadline: 0,
    correctOrder: 0,
    participants: [],
    botTimers: [],
    finished: false,
  });

  const startRound = (nextRound: number) => {
    const s = stateRef.current;
    const kinds: RoundKind[] = [
      'COLOR_TARGET',
      'COLOR_TARGET',
      'RAPID_MASH',
      'HOLD_TRAP',
      'COLOR_TARGET',
      'RAPID_MASH',
      'HOLD_TRAP',
      'COLOR_TARGET',
    ];
    const kind = kinds[(nextRound - 1) % kinds.length];
    const keys: ButtonKey[] = ['A', 'B', 'X', 'Y'];
    const target = keys[Math.floor(Math.random() * keys.length)];

    s.round = nextRound;
    s.roundKind = kind;
    s.targetButton = target;
    s.phase = 'WAIT';
    s.correctOrder = 0;
    const waitMs = 1500 + Math.random() * 1400;
    s.phaseDeadline = performance.now() + waitMs;

    for (const p of s.participants) {
      p.lockedOut = false;
      p.responded = false;
      p.mashCount = 0;
      p.lastResult = 'Ready';
    }

    setRound(nextRound);
    setRoundKind(kind);
    setTargetButton(target);
    setPhase('WAIT');
    setParticipants([...s.participants]);
    sound.tick();

    onSendHud({
      phase: 'PLAYING',
      activeGame: 'neon-reflex',
      promptTitle: `Round ${nextRound} of ${TOTAL_ROUNDS}`,
      promptDetail: 'Eyes on the Big Screen...',
      lockedOut: false,
    });
  };

  useEffect(() => {
    const activeHumans = players.filter((p) => p.connected);
    const list: ReflexParticipant[] = activeHumans.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      score: 0,
      lastResult: 'Ready',
      lockedOut: false,
      responded: false,
      mashCount: 0,
    }));

    if (list.length === 0) {
      list.push({
        id: 'local_p1',
        name: 'Keyboard Player',
        color: '#FF5A36',
        isBot: false,
        score: 0,
        lastResult: 'Ready',
        lockedOut: false,
        responded: false,
        mashCount: 0,
      });
    }

    if (fillBots) {
      const botNames = ['Spark (Bot)', 'Echo (Bot)', 'Flux (Bot)'];
      const botColors = ['#94A3B8', '#38BDF8', '#A78BFA'];
      let idx = 0;
      while (list.length < 4) {
        list.push({
          id: `bot_${idx}`,
          name: botNames[idx % botNames.length],
          color: botColors[idx % botColors.length],
          isBot: true,
          score: 0,
          lastResult: 'Ready',
          lockedOut: false,
          responded: false,
          mashCount: 0,
        });
        idx++;
      }
    }

    stateRef.current.participants = list;
    stateRef.current.finished = false;
    startRound(1);

    const handleButtonPress = (playerId: string, btn: ButtonKey) => {
      const s = stateRef.current;
      const p = s.participants.find((item) => item.id === playerId);
      if (!p || p.lockedOut) return;

      if (s.phase === 'WAIT') {
        p.lockedOut = true;
        p.score = Math.max(0, p.score - 20);
        p.lastResult = 'False Start (-20)';
        sound.error();
        if (!p.isBot) {
          onVibrate(p.id, [90, 40, 90]);
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'neon-reflex',
              lockedOut: true,
              promptTitle: 'False Start!',
              promptDetail: 'Wait for GO (-20 pts)',
              roundScore: p.score,
            },
            p.id
          );
        }
        setParticipants([...s.participants]);
        return;
      }

      if (s.phase !== 'GO') return;

      if (s.roundKind === 'RAPID_MASH') {
        p.mashCount += 1;
        p.lastResult = `${p.mashCount} taps`;
        if (!p.isBot) onVibrate(p.id, 15);
        setParticipants([...s.participants]);
        return;
      }

      if (s.roundKind === 'HOLD_TRAP') {
        p.lockedOut = true;
        p.responded = true;
        p.score = Math.max(0, p.score - 30);
        p.lastResult = 'Trapped (-30)';
        sound.error();
        if (!p.isBot) {
          onVibrate(p.id, 140);
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'neon-reflex',
              lockedOut: true,
              promptTitle: 'Trap Triggered!',
              promptDetail: '-30 pts',
              roundScore: p.score,
            },
            p.id
          );
        }
        setParticipants([...s.participants]);
        return;
      }

      // COLOR_TARGET
      if (p.responded) return;
      p.responded = true;

      if (btn === s.targetButton) {
        const reactionMs = Math.max(85, Math.round(performance.now() - s.goStartTime));
        const ptsTable = [100, 75, 55, 40, 30, 25, 20, 15];
        const pts = ptsTable[s.correctOrder] ?? 15;
        s.correctOrder += 1;
        p.score += pts;
        p.lastResult = `+${pts} (${reactionMs}ms)`;
        sound.success();
        if (!p.isBot) {
          onVibrate(p.id, 45);
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'neon-reflex',
              promptTitle: `+${pts} pts!`,
              promptDetail: `${reactionMs}ms reaction`,
              roundScore: p.score,
            },
            p.id
          );
        }
      } else {
        p.lockedOut = true;
        p.score = Math.max(0, p.score - 20);
        p.lastResult = `Wrong (${btn}) -20`;
        sound.error();
        if (!p.isBot) {
          onVibrate(p.id, [80, 30, 80]);
          onSendHud(
            {
              phase: 'PLAYING',
              activeGame: 'neon-reflex',
              lockedOut: true,
              promptTitle: `Wrong Button (${btn})`,
              promptDetail: '-20 pts',
              roundScore: p.score,
            },
            p.id
          );
        }
      }
      setParticipants([...s.participants]);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const map: Record<string, ButtonKey> = { '1': 'A', '2': 'B', '3': 'X', '4': 'Y' };
      const btn = map[e.key];
      if (btn) {
        const firstHuman = stateRef.current.participants.find((p) => !p.isBot);
        if (firstHuman) handleButtonPress(firstHuman.id, btn);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const interval = setInterval(() => {
      const s = stateRef.current;
      if (s.finished) return;
      const now = performance.now();

      // Poll incoming phone controller inputs
      for (const p of s.participants) {
        if (p.isBot) continue;
        const input = inputsRef.current[p.id];
        if (input && input.kind === 'button' && input.pressed && input.button) {
          const b = input.button as ControllerButtonId;
          input.pressed = false;
          if (b === 'A' || b === 'B' || b === 'X' || b === 'Y') {
            handleButtonPress(p.id, b);
          }
        }
      }

      if (s.phase === 'WAIT' && now >= s.phaseDeadline) {
        s.phase = 'GO';
        s.goStartTime = now;
        const duration = s.roundKind === 'RAPID_MASH' ? 4200 : s.roundKind === 'HOLD_TRAP' ? 2800 : 3200;
        s.phaseDeadline = now + duration;
        setPhase('GO');
        sound.go();

        onSendHud({
          phase: 'PLAYING',
          activeGame: 'neon-reflex',
          promptTitle:
            s.roundKind === 'RAPID_MASH'
              ? 'MASH ANY BUTTON!'
              : s.roundKind === 'HOLD_TRAP'
              ? 'DO NOT TAP!'
              : `TAP ${s.targetButton}!`,
          promptDetail: `Round ${s.round}/${TOTAL_ROUNDS}`,
        });

        // Schedule bot reactions
        s.participants.forEach((p) => {
          if (!p.isBot) return;
          if (s.roundKind === 'COLOR_TARGET') {
            const delay = 380 + Math.random() * 550;
            const t = window.setTimeout(() => {
              if (stateRef.current.phase === 'GO' && stateRef.current.round === s.round) {
                const accurate = Math.random() < 0.85;
                const keys: ButtonKey[] = ['A', 'B', 'X', 'Y'];
                const chosen = accurate ? s.targetButton : keys[Math.floor(Math.random() * 4)];
                handleButtonPress(p.id, chosen);
              }
            }, delay);
            s.botTimers.push(t);
          } else if (s.roundKind === 'HOLD_TRAP') {
            if (Math.random() < 0.25) {
              const t = window.setTimeout(() => {
                if (stateRef.current.phase === 'GO' && stateRef.current.round === s.round) {
                  handleButtonPress(p.id, s.targetButton);
                }
              }, 450 + Math.random() * 700);
              s.botTimers.push(t);
            }
          } else if (s.roundKind === 'RAPID_MASH') {
            const mashCount = 12 + Math.floor(Math.random() * 14);
            for (let m = 0; m < mashCount; m++) {
              const t = window.setTimeout(() => {
                if (stateRef.current.phase === 'GO' && stateRef.current.round === s.round) {
                  handleButtonPress(p.id, 'A');
                }
              }, 120 + m * (3600 / mashCount));
              s.botTimers.push(t);
            }
          }
        });
      } else if (s.phase === 'GO') {
        setTimeLeftMs(Math.max(0, Math.round(s.phaseDeadline - now)));

        const allDone =
          s.roundKind === 'COLOR_TARGET' &&
          s.participants.every((p) => p.responded || p.lockedOut);

        if (now >= s.phaseDeadline || allDone) {
          // Resolve end of round bonuses
          if (s.roundKind === 'HOLD_TRAP') {
            for (const p of s.participants) {
              if (!p.responded && !p.lockedOut) {
                p.score += 50;
                p.lastResult = 'Steady (+50)';
              }
            }
          } else if (s.roundKind === 'RAPID_MASH') {
            const sorted = [...s.participants].sort((a, b) => b.mashCount - a.mashCount);
            const pts = [100, 70, 45, 30, 20, 15, 10, 5];
            sorted.forEach((p, idx) => {
              const earned = p.mashCount > 0 ? pts[idx] ?? 5 : 0;
              p.score += earned;
              p.lastResult = `${p.mashCount} taps (+${earned})`;
            });
          }

          s.phase = 'ROUND_SUMMARY';
          s.phaseDeadline = now + 2100;
          setPhase('ROUND_SUMMARY');
          setParticipants([...s.participants]);
        }
      } else if (s.phase === 'ROUND_SUMMARY' && now >= s.phaseDeadline) {
        if (s.round >= TOTAL_ROUNDS) {
          s.finished = true;
          sound.victory();
          const standings: GameStanding[] = [...s.participants]
            .sort((a, b) => b.score - a.score)
            .map((p) => ({
              id: p.id,
              name: p.name,
              color: p.color,
              isBot: p.isBot,
              points: p.score,
              detail: `${p.score} pts`,
            }));
          onGameOver(standings);
        } else {
          startRound(s.round + 1);
        }
      }
    }, 30);

    return () => {
      clearInterval(interval);
      window.removeEventListener('keydown', onKeyDown);
      stateRef.current.botTimers.forEach((t) => clearTimeout(t));
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  const activeMeta = BUTTON_META[targetButton];

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Center Prompt Stage */}
      <div className="bg-[#161B22] border border-white/10 rounded-2xl p-8 md:p-10 flex flex-col items-center justify-center text-center min-h-[260px]">
        <div className="text-xs font-mono text-slate-400 uppercase tracking-wider mb-3 tabular-nums">
          Round {round} of {TOTAL_ROUNDS}
          {phase === 'GO' ? ` · ${(timeLeftMs / 1000).toFixed(1)}s` : ''}
        </div>

        {phase === 'WAIT' && (
          <div className="space-y-2">
            <h2 className="font-display text-4xl md:text-5xl font-bold text-white">
              Hands Ready...
            </h2>
            <p className="text-sm text-slate-400">
              {roundKind === 'RAPID_MASH'
                ? 'Next up: Rapid Mash Sprint'
                : roundKind === 'HOLD_TRAP'
                ? 'Watch carefully — beware of traps'
                : 'Wait for the target button'}
            </p>
          </div>
        )}

        {phase === 'GO' && roundKind === 'COLOR_TARGET' && (
          <div className="flex flex-col items-center gap-4">
            <div
              className="w-28 h-28 rounded-3xl flex items-center justify-center border-2 shadow-xl"
              style={{
                backgroundColor: activeMeta.bg,
                borderColor: activeMeta.color,
              }}
            >
              <span
                className="font-display text-5xl font-extrabold"
                style={{ color: activeMeta.color }}
              >
                {targetButton}
              </span>
            </div>
            <h2 className="font-display text-4xl md:text-5xl font-bold text-white">
              Tap {activeMeta.label}!
            </h2>
          </div>
        )}

        {phase === 'GO' && roundKind === 'HOLD_TRAP' && (
          <div className="flex flex-col items-center gap-3">
            <div className="px-6 py-3 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/50">
              <span className="font-display text-4xl md:text-5xl font-extrabold text-[#EF4444]">
                DECOY TRAP — DO NOT TAP!
              </span>
            </div>
            <p className="text-sm text-slate-300">Keep your thumbs off the buttons to earn +50 pts</p>
          </div>
        )}

        {phase === 'GO' && roundKind === 'RAPID_MASH' && (
          <div className="flex flex-col items-center gap-3">
            <h2 className="font-display text-4xl md:text-5xl font-extrabold text-[#F59E0B]">
              MASH ANY BUTTON FAST!
            </h2>
            <p className="text-sm text-slate-300">Tap as fast as possible before time runs out</p>
          </div>
        )}

        {phase === 'ROUND_SUMMARY' && (
          <div className="space-y-2">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-white">
              Round {round} Complete
            </h2>
            <p className="text-sm text-slate-400">
              {round < TOTAL_ROUNDS ? 'Preparing next round...' : 'Calculating final standings...'}
            </p>
          </div>
        )}
      </div>

      <PartyStage kind="reflex" round={round+phase} interactive items={(Object.keys(BUTTON_META) as ButtonKey[]).map(key=>({
        label:key,title:'Key '+BUTTON_META[key].keyHint,color:BUTTON_META[key].color,
        raised:phase==='GO'&&(roundKind==='RAPID_MASH'||(roundKind==='COLOR_TARGET'&&key===targetButton)),
        dim:phase!=='GO'||roundKind==='HOLD_TRAP'
      }))}/>
      {/* Player Lanes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[...participants]
          .sort((a, b) => b.score - a.score)
          .map((p, idx) => (
            <div
              key={p.id}
              className={`bg-[#161B22] rounded-2xl border p-5 flex flex-col justify-between gap-3 ${
                p.lockedOut ? 'border-red-500/40 opacity-75' : 'border-white/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="font-semibold text-white truncate">{p.name}</span>
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">#{idx + 1}</span>
              </div>

              <div className="flex items-baseline justify-between pt-2 border-t border-white/10">
                <span className="font-mono text-2xl font-bold text-white tabular-nums">
                  {p.score}
                </span>
                <span className="text-xs font-medium text-slate-300">{p.lastResult}</span>
              </div>
            </div>
          ))}
      </div>

      <p className="text-center text-xs text-slate-500">
        Phone: Tap A / B / X / Y arcade buttons · Keyboard fallback: Keys 1, 2, 3, 4
      </p>
    </div>
  );
}
