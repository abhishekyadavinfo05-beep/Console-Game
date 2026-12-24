import { PartyStage } from '../shared/arena/PartyStage';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Sparkles, XCircle } from 'lucide-react';
import {
  ControllerButtonId,
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface CouchQuizGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

interface QuizQuestion {
  category: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
}

const QUESTION_BANK: QuizQuestion[] = [
  {
    category: 'Gaming',
    question: 'Which legendary arcade character was originally named "Jumpman" in 1981?',
    options: ['Sonic', 'Mario', 'Link', 'Mega Man'],
    correctIndex: 1,
  },
  {
    category: 'Space',
    question: 'Which planet in our solar system has the most moons confirmed?',
    options: ['Jupiter', 'Uranus', 'Saturn', 'Neptune'],
    correctIndex: 2,
  },
  {
    category: 'Cinema',
    question: 'In "The Matrix", what color pill does Neo take to learn the truth?',
    options: ['Blue', 'Green', 'Red', 'Gold'],
    correctIndex: 2,
  },
  {
    category: 'Science',
    question: 'What is the chemical symbol for Gold on the periodic table?',
    options: ['Gd', 'Ag', 'Go', 'Au'],
    correctIndex: 3,
  },
  {
    category: 'Geography',
    question: 'Which country has the longest coastline in the world?',
    options: ['Russia', 'Canada', 'Indonesia', 'Australia'],
    correctIndex: 1,
  },
  {
    category: 'Tech',
    question: 'What does "CPU" stand for in computing hardware?',
    options: [
      'Central Processing Unit',
      'Core Power Utility',
      'Compute Parallel Unit',
      'Central Program Uploader',
    ],
    correctIndex: 0,
  },
  {
    category: 'Sports',
    question: 'How many players are on the field for one soccer team during regular play?',
    options: ['9', '10', '11', '12'],
    correctIndex: 2,
  },
  {
    category: 'Music',
    question: 'How many keys are on a standard full-size acoustic piano?',
    options: ['76', '84', '88', '92'],
    correctIndex: 2,
  },
  {
    category: 'Nature',
    question: 'Which animal is capable of sleeping while standing up and has three hearts?',
    options: ['Octopus', 'Squid', 'Dolphin', 'Jellyfish'],
    correctIndex: 0,
  },
  {
    category: 'World',
    question: 'Which city is famous as the birthplace of the modern Olympic Games in 1896?',
    options: ['Rome', 'Paris', 'Athens', 'London'],
    correctIndex: 2,
  },
  {
    category: 'Gaming',
    question: 'Which block-stacking puzzle game was invented by Alexey Pajitnov in 1984?',
    options: ['Columns', 'Tetris', 'Puyo Puyo', 'Arkanoid'],
    correctIndex: 1,
  },
  {
    category: 'Food',
    question: 'Which spice is the most expensive by weight in the culinary world?',
    options: ['Cardamom', 'Vanilla', 'Saffron', 'Star Anise'],
    correctIndex: 2,
  },
];

const OPTION_KEYS: ControllerButtonId[] = ['A', 'B', 'C', 'D'];
const OPTION_COLORS = ['#10B981', '#FF5A36', '#F59E0B', '#3B82F6'];
const BOT_NAMES = ['QuizBot', 'Brainiac', 'TriviaRex', 'Maestro'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];
const TOTAL_QUESTIONS = 10;
const QUESTION_DURATION_MS = 12000;
const REVEAL_DURATION_MS = 3200;

interface QuizPlayer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  score: number;
  streak: number;
  choice: number | null;
  answerTimeMs: number;
  lastDelta: number;
}

function pickQuestions(): QuizQuestion[] {
  const pool = [...QUESTION_BANK];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, TOTAL_QUESTIONS);
}

export function CouchQuizGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: CouchQuizGameProps) {
  const [questions] = useState<QuizQuestion[]>(() => pickQuestions());
  const [qIndex, setQIndex] = useState(0);
  const [stage, setStage] = useState<'ASK' | 'REVEAL'>('ASK');
  const [timeLeftSec, setTimeLeftSec] = useState(QUESTION_DURATION_MS / 1000);
  const [roster, setRoster] = useState<QuizPlayer[]>([]);

  const stateRef = useRef<{
    qIndex: number;
    stage: 'ASK' | 'REVEAL';
    stageStart: number;
    stageDeadline: number;
    roster: QuizPlayer[];
    botScheduled: { id: string; choice: number; delayMs: number; done: boolean }[];
    finished: boolean;
  }>({
    qIndex: 0,
    stage: 'ASK',
    stageStart: 0,
    stageDeadline: 0,
    roster: [],
    botScheduled: [],
    finished: false,
  });

  useEffect(() => {
    const connected = players.filter((p) => p.connected);
    const list: QuizPlayer[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      score: 0,
      streak: 0,
      choice: null,
      answerTimeMs: 0,
      lastDelta: 0,
    }));

    if (fillBots) {
      let bIdx = 0;
      while (list.length < 4 && bIdx < BOT_NAMES.length) {
        list.push({
          id: `bot-${bIdx}`,
          name: BOT_NAMES[bIdx],
          color: BOT_COLORS[bIdx % BOT_COLORS.length],
          isBot: true,
          score: 0,
          streak: 0,
          choice: null,
          answerTimeMs: 0,
          lastDelta: 0,
        });
        bIdx++;
      }
    } else if (list.length === 0) {
      list.push({
        id: 'local-kb',
        name: 'Host Player',
        color: '#FF5A36',
        isBot: false,
        score: 0,
        streak: 0,
        choice: null,
        answerTimeMs: 0,
        lastDelta: 0,
      });
    }

    const s = stateRef.current;
    s.roster = list;

    const launchQuestion = (idx: number) => {
      const q = questions[idx];
      const now = performance.now();
      s.qIndex = idx;
      s.stage = 'ASK';
      s.stageStart = now;
      s.stageDeadline = now + QUESTION_DURATION_MS;

      for (const p of s.roster) {
        p.choice = null;
        p.answerTimeMs = 0;
        p.lastDelta = 0;
      }

      s.botScheduled = s.roster
        .filter((p) => p.isBot)
        .map((bot) => {
          const isSmart = Math.random() < 0.72;
          const choice = isSmart
            ? q.correctIndex
            : Math.floor(Math.random() * 4);
          return {
            id: bot.id,
            choice,
            delayMs: 1400 + Math.random() * 6200,
            done: false,
          };
        });

      setQIndex(idx);
      setStage('ASK');
      setRoster(s.roster.map((p) => ({ ...p })));
      sound.tick();

      onSendHud({
        phase: 'PLAYING',
        activeGame: 'couch-quiz',
        promptTitle: `Q${idx + 1}/${TOTAL_QUESTIONS} · ${q.category}`,
        promptDetail: 'Pick A, B, C, or D on your phone!',
        quizOptions: [...q.options],
        lockedOut: false,
      });
    };

    const revealAnswer = () => {
      const q = questions[s.qIndex];
      const now = performance.now();
      s.stage = 'REVEAL';
      s.stageStart = now;
      s.stageDeadline = now + REVEAL_DURATION_MS;

      let anyCorrect = false;
      for (const p of s.roster) {
        if (p.choice === q.correctIndex) {
          anyCorrect = true;
          const speedRatio = Math.max(
            0,
            1 - p.answerTimeMs / QUESTION_DURATION_MS
          );
          p.streak += 1;
          const bonus = Math.round(speedRatio * 450) + (p.streak > 1 ? 120 : 0);
          const pts = 600 + bonus;
          p.score += pts;
          p.lastDelta = pts;
          if (!p.isBot) onVibrate(p.id, [35, 30, 55]);
        } else {
          p.streak = 0;
          p.lastDelta = 0;
          if (!p.isBot && p.choice !== null) onVibrate(p.id, 110);
        }
      }

      if (anyCorrect) sound.success();
      else sound.error();

      setStage('REVEAL');
      setRoster(s.roster.map((p) => ({ ...p })));

      for (const p of s.roster) {
        if (p.isBot) continue;
        onSendHud(
          {
            phase: 'PLAYING',
            activeGame: 'couch-quiz',
            promptTitle:
              p.choice === q.correctIndex
                ? `+${p.lastDelta} pts · Correct!`
                : `Answer: ${OPTION_KEYS[q.correctIndex]}`,
            promptDetail: q.options[q.correctIndex],
            quizOptions: [...q.options],
            roundScore: p.score,
            lockedOut: true,
          },
          p.id
        );
      }
    };

    launchQuestion(0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (s.stage !== 'ASK') return;
      const map: Record<string, number> = {
        '1': 0,
        a: 0,
        A: 0,
        '2': 1,
        b: 1,
        B: 1,
        '3': 2,
        c: 2,
        C: 2,
        '4': 3,
        d: 3,
        D: 3,
      };
      const chosen = map[e.key];
      if (chosen === undefined) return;
      const firstHuman = s.roster.find((p) => !p.isBot);
      if (!firstHuman || firstHuman.choice !== null) return;
      firstHuman.choice = chosen;
      firstHuman.answerTimeMs = performance.now() - s.stageStart;
      sound.tick();
      setRoster(s.roster.map((p) => ({ ...p })));
      onSendHud(
        {
          phase: 'PLAYING',
          activeGame: 'couch-quiz',
          promptTitle: `Locked In: ${OPTION_KEYS[chosen]}`,
          promptDetail: 'Waiting for other players...',
          lockedOut: true,
        },
        firstHuman.id
      );
    };
    window.addEventListener('keydown', onKeyDown);

    let rafId = 0;
    const tick = (now: number) => {
      if (s.finished) return;

      if (s.stage === 'ASK') {
        // Consume player button presses from phones
        for (const p of s.roster) {
          if (p.isBot || p.choice !== null) continue;
          const inp = inputsRef.current[p.id];
          if (inp && inp.kind === 'button' && inp.pressed && inp.button) {
            const idx = OPTION_KEYS.indexOf(inp.button);
            if (idx !== -1) {
              p.choice = idx;
              p.answerTimeMs = now - s.stageStart;
              inputsRef.current[p.id] = { kind: 'analog', dx: 0, dy: 0 };
              sound.tick();
              onVibrate(p.id, 25);
              onSendHud(
                {
                  phase: 'PLAYING',
                  activeGame: 'couch-quiz',
                  promptTitle: `Locked In: ${OPTION_KEYS[idx]}`,
                  promptDetail: 'Waiting for answer reveal...',
                  quizOptions: [...questions[s.qIndex].options],
                  lockedOut: true,
                },
                p.id
              );
              setRoster(s.roster.map((pl) => ({ ...pl })));
            }
          }
        }

        // Trigger bots at their scheduled reaction times
        let botChanged = false;
        const elapsed = now - s.stageStart;
        for (const bs of s.botScheduled) {
          if (!bs.done && elapsed >= bs.delayMs) {
            bs.done = true;
            const bot = s.roster.find((p) => p.id === bs.id);
            if (bot) {
              bot.choice = bs.choice;
              bot.answerTimeMs = elapsed;
              botChanged = true;
            }
          }
        }
        if (botChanged) {
          setRoster(s.roster.map((pl) => ({ ...pl })));
        }

        const remainingSec = Math.max(0, (s.stageDeadline - now) / 1000);
        setTimeLeftSec(remainingSec);

        const allAnswered = s.roster.every((p) => p.choice !== null);
        if (allAnswered || now >= s.stageDeadline) {
          revealAnswer();
        }
      } else if (s.stage === 'REVEAL') {
        if (now >= s.stageDeadline) {
          if (s.qIndex + 1 < TOTAL_QUESTIONS) {
            launchQuestion(s.qIndex + 1);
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
                detail: `${p.score} Quiz Pts`,
              }))
            );
            return;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver, questions]);

  const currentQ = questions[qIndex];
  const timerPct = Math.min(100, (timeLeftSec / (QUESTION_DURATION_MS / 1000)) * 100);
  const sortedStandings = [...roster].sort((a, b) => b.score - a.score);

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-gradient-to-br from-[#121626] via-[#0F131C] to-[#1A1229] p-6 md:p-8 flex flex-col gap-6 shadow-2xl">
      {/* Broadcast Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <Sparkles size={18} className="text-purple-400" />
          <span className="font-display text-lg font-bold text-white">
            Question {qIndex + 1} of {TOTAL_QUESTIONS}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-sm font-medium text-purple-300">{currentQ.category}</span>
        </div>

        <div className="flex items-center gap-3">
          <Clock size={16} className={timeLeftSec <= 3.5 && stage === 'ASK' ? 'text-red-400' : 'text-slate-400'} />
          <span className="font-mono text-2xl font-bold text-white tabular-nums w-12 text-right">
            {stage === 'ASK' ? `${Math.ceil(timeLeftSec)}s` : 'LOCKED'}
          </span>
        </div>
      </div>

      {/* Countdown Progress Bar */}
      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full transition-all duration-100 rounded-full"
          style={{
            width: stage === 'ASK' ? `${timerPct}%` : '100%',
            backgroundColor:
              stage === 'REVEAL'
                ? '#10B981'
                : timeLeftSec <= 3.5
                ? '#EF4444'
                : '#A855F7',
          }}
        />
      </div>

      {/* Main Question Card */}
      <div className="bg-[#161B28]/90 border border-white/10 rounded-2xl p-6 md:p-8 text-center">
        <h2 className="font-display text-2xl md:text-3xl font-bold text-white leading-snug max-w-3xl mx-auto">
          {currentQ.question}
        </h2>
      </div>

      <PartyStage kind="quiz" round={qIndex+stage} interactive={stage==='ASK'} items={currentQ.options.map((title,i)=>({
        title,label:OPTION_KEYS[i]+' · '+(i+1),color:OPTION_COLORS[i],
        raised:stage==='REVEAL'&&i===currentQ.correctIndex,dim:stage==='REVEAL'&&i!==currentQ.correctIndex,
        detail:stage==='REVEAL'?roster.filter(p=>p.choice===i).map(p=>p.name).join(', '):undefined
      }))}>
      {/* 4 Answer Options Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {currentQ.options.map((opt, idx) => {
          const isCorrect = idx === currentQ.correctIndex;
          const color = OPTION_COLORS[idx];
          const choosers = stage === 'REVEAL' ? roster.filter((p) => p.choice === idx) : [];

          return (
            <div
              key={OPTION_KEYS[idx]}
              className={`rounded-2xl border-2 p-4 md:p-5 transition-all flex items-center justify-between gap-4 ${
                stage === 'REVEAL'
                  ? isCorrect
                    ? 'bg-emerald-500/20 border-emerald-400 scale-[1.01]'
                    : 'bg-[#12161F]/70 border-white/5 opacity-45'
                  : 'bg-[#181E2C] border-white/15'
              }`}
            >
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center font-display text-xl font-extrabold text-white shrink-0"
                  style={{ backgroundColor: color }}
                >
                  {OPTION_KEYS[idx]}
                </div>
                <span className="font-display text-base md:text-lg font-semibold text-white">
                  {opt}
                </span>
              </div>

              {stage === 'REVEAL' && (
                <div className="flex items-center gap-2 shrink-0">
                  {choosers.map((c) => (
                    <span
                      key={c.id}
                      className="w-3.5 h-3.5 rounded-full border border-white/60"
                      style={{ backgroundColor: c.color }}
                      title={c.name}
                    />
                  ))}
                  {isCorrect ? (
                    <CheckCircle2 size={22} className="text-emerald-400" />
                  ) : (
                    <XCircle size={20} className="text-slate-500" />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      </PartyStage>
      {/* Player Status & Live Scoreboard */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
        {sortedStandings.map((p) => (
          <div
            key={p.id}
            className="rounded-xl bg-[#161B22] border border-white/10 px-4 py-3 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: p.color }}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                <p className="text-[11px] text-slate-400">
                  {stage === 'ASK'
                    ? p.choice !== null
                      ? 'Locked In'
                      : 'Thinking...'
                    : p.lastDelta > 0
                    ? `+${p.lastDelta} pts`
                    : 'No points'}
                </p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-white tabular-nums shrink-0">
              {p.score}
            </span>
          </div>
        ))}
      </div>

      <p className="text-center text-xs text-slate-500">
        Phone players tap A, B, C, or D privately · Desktop fallback: keys 1, 2, 3, 4
      </p>
    </div>
  );
}
