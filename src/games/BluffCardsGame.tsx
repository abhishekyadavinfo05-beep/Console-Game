import { PartyStage } from '../shared/arena/PartyStage';
import { useEffect, useRef, useState } from 'react';
import { Clock, Sparkles, ThumbsUp } from 'lucide-react';
import {
  ControllerHudUpdate,
  ControllerInputPayload,
  Player,
} from '../shared/types';
import { sound } from '../utils/sound';
import { GameStanding } from './AstroBumperGame';

interface BluffCardsGameProps {
  players: Player[];
  fillBots: boolean;
  inputsRef: React.MutableRefObject<Record<string, ControllerInputPayload>>;
  onSendHud: (hud: ControllerHudUpdate, targetPlayerId?: string) => void;
  onVibrate: (playerId: string, pattern: number | number[]) => void;
  onGameOver: (standings: GameStanding[]) => void;
}

const PROMPTS = [
  'The worst thing to yell right before jumping out of an airplane: "______!"',
  'My secret superhero weakness is surprisingly ______.',
  'Scientists just discovered that the moon is actually made of ______.',
  'The only reason I arrived 2 hours late to the party was ______.',
  'If pets could talk, my dog would immediately complain about ______.',
];

const CARD_DECK = [
  'Three raccoons in a trench coat',
  'Aggressive disco dancing',
  'An expired coupon for taco Tuesday',
  'Forgetting how gravity works',
  'Spicy midnight nachos',
  'A dramatically slow clap',
  'Wi-Fi dropping at 99% download',
  'Wearing socks in the swimming pool',
  'A squirrel with an espresso',
  'Pretending to understand modern art',
  'Accidental karaoke in an elevator',
  'Too much hot sauce on everything',
  'A very judgmental house cat',
  'Dancing like nobody fixed the Wi-Fi',
  'Sleeping through five alarms',
  'Ordering dessert before dinner',
];

interface BluffPlayer {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  hand: string[];
  chosenCard: string | null;
  votedForId: string | null;
  votesReceived: number;
  score: number;
}

const TOTAL_ROUNDS = 5;
const PICK_MS = 14000;
const VOTE_MS = 12000;
const RESULT_MS = 3200;
const BOT_NAMES = ['JokerBot', 'WittyAI', 'MemeKing', 'Comic'];
const BOT_COLORS = ['#94A3B8', '#38BDF8', '#A78BFA', '#FB7185'];

export function BluffCardsGame({
  players,
  fillBots,
  inputsRef,
  onSendHud,
  onVibrate,
  onGameOver,
}: BluffCardsGameProps) {
  const [roundIdx, setRoundIdx] = useState(0);
  const [stage, setStage] = useState<'PICK' | 'VOTE' | 'RESULT'>('PICK');
  const [timeLeft, setTimeLeft] = useState(14);
  const [roster, setRoster] = useState<BluffPlayer[]>([]);

  const stateRef = useRef<{
    roundIdx: number;
    stage: 'PICK' | 'VOTE' | 'RESULT';
    stageStart: number;
    deadline: number;
    roster: BluffPlayer[];
    botTimers: { id: string; delay: number; done: boolean }[];
    finished: boolean;
  }>({
    roundIdx: 0,
    stage: 'PICK',
    stageStart: 0,
    deadline: 0,
    roster: [],
    botTimers: [],
    finished: false,
  });

  useEffect(() => {
    const connected = players.filter((p) => p.connected);
    const list: BluffPlayer[] = connected.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: false,
      hand: [],
      chosenCard: null,
      votedForId: null,
      votesReceived: 0,
      score: 0,
    }));

    if (fillBots) {
      let b = 0;
      while (list.length < 4 && b < BOT_NAMES.length) {
        list.push({
          id: `bot-${b}`,
          name: BOT_NAMES[b],
          color: BOT_COLORS[b % BOT_COLORS.length],
          isBot: true,
          hand: [],
          chosenCard: null,
          votedForId: null,
          votesReceived: 0,
          score: 0,
        });
        b++;
      }
    } else if (list.length === 0) {
      list.push({
        id: 'local-kb',
        name: 'Host Comic',
        color: '#EC4899',
        isBot: false,
        hand: [],
        chosenCard: null,
        votedForId: null,
        votesReceived: 0,
        score: 0,
      });
    }

    const s = stateRef.current;
    s.roster = list;

    const dealRound = (idx: number) => {
      const now = performance.now();
      s.roundIdx = idx;
      s.stage = 'PICK';
      s.stageStart = now;
      s.deadline = now + PICK_MS;

      const shuffled = [...CARD_DECK].sort(() => Math.random() - 0.5);
      s.roster.forEach((p, pi) => {
        p.hand = [
          shuffled[(pi * 4) % shuffled.length],
          shuffled[(pi * 4 + 1) % shuffled.length],
          shuffled[(pi * 4 + 2) % shuffled.length],
          shuffled[(pi * 4 + 3) % shuffled.length],
        ];
        p.chosenCard = null;
        p.votedForId = null;
        p.votesReceived = 0;
      });

      s.botTimers = s.roster
        .filter((p) => p.isBot)
        .map((b) => ({ id: b.id, delay: 1400 + Math.random() * 3800, done: false }));

      setRoundIdx(idx);
      setStage('PICK');
      setRoster(s.roster.map((p) => ({ ...p })));
      sound.tick();

      for (const p of s.roster) {
        if (p.isBot) continue;
        onSendHud(
          {
            phase: 'PLAYING',
            activeGame: 'bluff-cards',
            lockedOut: false,
            promptTitle: `Round ${idx + 1}: Play Your Funniest Card`,
            promptDetail: PROMPTS[idx],
            cardOptions: p.hand,
          },
          p.id
        );
      }
    };

    const startVoteStage = () => {
      const now = performance.now();
      s.stage = 'VOTE';
      s.stageStart = now;
      s.deadline = now + VOTE_MS;

      for (const p of s.roster) {
        if (!p.chosenCard) p.chosenCard = p.hand[0];
      }
      s.botTimers = s.roster
        .filter((p) => p.isBot)
        .map((b) => ({ id: b.id, delay: 1200 + Math.random() * 3000, done: false }));

      setStage('VOTE');
      setRoster(s.roster.map((p) => ({ ...p })));
      sound.tick();

      const voteLabels = s.roster.map((p) => p.chosenCard ?? '');
      onSendHud({
        phase: 'PLAYING',
        activeGame: 'bluff-cards',
        lockedOut: false,
        promptTitle: 'Vote for the Funniest Punchline!',
        promptDetail: 'Pick your favorite card on your phone',
        cardOptions: voteLabels,
      });
    };

    const showResultStage = () => {
      s.stage = 'RESULT';
      s.deadline = performance.now() + RESULT_MS;
      for (const p of s.roster) {
        p.score += p.votesReceived * 300;
      }
      sound.success();
      setStage('RESULT');
      setRoster(s.roster.map((p) => ({ ...p })));
      onSendHud({
        phase: 'PLAYING',
        activeGame: 'bluff-cards',
        lockedOut: true,
        promptTitle: 'Votes Tallied!',
        promptDetail: 'Check the Big Screen for round winner!',
      });
    };

    dealRound(0);

    const onKeyDown = (e: KeyboardEvent) => {
      const idx = ['1','2','3','4','5','6','7','8'].indexOf(e.key);
      if (idx === -1) return;
      const firstHuman = s.roster.find((p) => !p.isBot);
      if (!firstHuman) return;
      if (s.stage === 'PICK' && !firstHuman.chosenCard && firstHuman.hand[idx]) {
        firstHuman.chosenCard = firstHuman.hand[idx];
        sound.tick();
        setRoster(s.roster.map((pl) => ({ ...pl })));
      } else if (s.stage === 'VOTE' && !firstHuman.votedForId && s.roster[idx]) {
        firstHuman.votedForId = s.roster[idx].id;
        s.roster[idx].votesReceived += 1;
        sound.tick();
        setRoster(s.roster.map((pl) => ({ ...pl })));
      }
    };
    window.addEventListener('keydown', onKeyDown);

    let rafId = 0;
    const tick = (now: number) => {
      if (s.finished) return;

      if (s.stage === 'PICK') {
        for (const p of s.roster) {
          if (p.isBot || p.chosenCard) continue;
          const inp = inputsRef.current[p.id];
          if (inp && inp.kind === 'card' && inp.cardIndex !== undefined && p.hand[inp.cardIndex]) {
            p.chosenCard = p.hand[inp.cardIndex];
            inputsRef.current[p.id] = { kind: 'analog', dx: 0, dy: 0 };
            sound.tick();
            onVibrate(p.id, 20);
            onSendHud(
              {
                phase: 'PLAYING',
                activeGame: 'bluff-cards',
                lockedOut: true,
                promptTitle: 'Card Submitted!',
                promptDetail: 'Waiting for other players...',
              },
              p.id
            );
            setRoster(s.roster.map((pl) => ({ ...pl })));
          }
        }

        const elapsed = now - s.stageStart;
        for (const bt of s.botTimers) {
          if (!bt.done && elapsed >= bt.delay) {
            bt.done = true;
            const bot = s.roster.find((p) => p.id === bt.id);
            if (bot) bot.chosenCard = bot.hand[Math.floor(Math.random() * bot.hand.length)];
          }
        }

        setTimeLeft(Math.max(0, Math.ceil((s.deadline - now) / 1000)));
        if (s.roster.every((p) => p.chosenCard !== null) || now >= s.deadline) {
          startVoteStage();
        }
      } else if (s.stage === 'VOTE') {
        for (const p of s.roster) {
          if (p.isBot || p.votedForId) continue;
          const inp = inputsRef.current[p.id];
          if (inp && inp.kind === 'card' && inp.cardIndex !== undefined && s.roster[inp.cardIndex]) {
            const target = s.roster[inp.cardIndex];
            p.votedForId = target.id;
            target.votesReceived += 1;
            inputsRef.current[p.id] = { kind: 'analog', dx: 0, dy: 0 };
            sound.tick();
            onVibrate(p.id, 20);
            onSendHud(
              {
                phase: 'PLAYING',
                activeGame: 'bluff-cards',
                lockedOut: true,
                promptTitle: 'Vote Locked!',
                promptDetail: 'Counting votes...',
              },
              p.id
            );
            setRoster(s.roster.map((pl) => ({ ...pl })));
          }
        }

        const elapsed = now - s.stageStart;
        for (const bt of s.botTimers) {
          if (!bt.done && elapsed >= bt.delay) {
            bt.done = true;
            const bot = s.roster.find((p) => p.id === bt.id);
            if (bot) {
              const others = s.roster.filter((o) => o.id !== bot.id);
              const pick = others[Math.floor(Math.random() * others.length)] ?? s.roster[0];
              bot.votedForId = pick.id;
              pick.votesReceived += 1;
            }
          }
        }

        setTimeLeft(Math.max(0, Math.ceil((s.deadline - now) / 1000)));
        if (s.roster.every((p) => p.votedForId !== null) || now >= s.deadline) {
          showResultStage();
        }
      } else if (now >= s.deadline) {
        if (s.roundIdx + 1 < TOTAL_ROUNDS) {
          dealRound(s.roundIdx + 1);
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
              detail: `${p.score} Laugh Pts`,
            }))
          );
          return;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [players, fillBots, inputsRef, onSendHud, onVibrate, onGameOver]);

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-gradient-to-br from-[#190F29] via-[#10131C] to-[#23112B] p-6 md:p-8 flex flex-col gap-6 shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <Sparkles size={20} className="text-pink-400" />
          <span className="font-display text-lg font-bold text-white">
            Bluff &amp; Laugh · Round {roundIdx + 1} of {TOTAL_ROUNDS}
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-xl font-bold text-white tabular-nums">
          <Clock size={16} className="text-pink-400" />
          <span>{stage === 'RESULT' ? 'NEXT' : `${timeLeft}s`}</span>
        </div>
      </div>

      {/* Black Prompt Card */}
      <div className="rounded-2xl bg-[#090D16] border-2 border-pink-500/40 p-6 md:p-8 text-center">
        <p className="text-xs font-semibold text-pink-400 mb-2">
          {stage === 'PICK'
            ? 'SUBMIT YOUR FUNNIEST CARD ON PHONE'
            : stage === 'VOTE'
            ? 'VOTE FOR THE BEST PUNCHLINE ON PHONE'
            : 'ROUND RESULTS'}
        </p>
        <h2 className="font-display text-2xl md:text-3xl font-bold text-white max-w-3xl mx-auto">
          {PROMPTS[roundIdx]}
        </h2>
      </div>

      <PartyStage kind="bluff" round={roundIdx+stage}
        interactive={stage==='VOTE'||(stage==='PICK'&&roster[0]?.id==='local-kb')}
        items={stage==='PICK'&&roster[0]?.id==='local-kb'?roster[0].hand.map((title,i)=>({
          label:'Card '+(i+1),title,color:'#9b40df',raised:roster[0].chosenCard===title
        })):roster.map((p,i)=>({
          label:stage==='VOTE'?'Card '+(i+1):p.name,
          title:stage==='PICK'?(p.chosenCard?'Locked in':'Choosing…'):p.chosenCard??'',
          color:stage==='VOTE'?'#9b40df':p.color, raised:stage==='RESULT'?p.votesReceived>0:stage==='PICK'&&!!p.chosenCard,
          detail:stage==='RESULT'?p.votesReceived+' votes':undefined
        }))}>
      {/* Submitted White Punchline Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {roster.map((p, idx) => (
          <div
            key={p.id}
            className="rounded-2xl bg-[#F8FAFC] text-slate-950 p-5 min-h-[155px] flex flex-col justify-between shadow-lg border-2"
            style={{ borderColor: stage === 'RESULT' ? p.color : '#E2E8F0' }}
          >
            {stage === 'PICK' ? (
              <div className="flex-1 flex items-center justify-center text-center">
                <span className="font-display text-sm font-bold text-slate-500">
                  {p.chosenCard ? `${p.name} Locked In` : `${p.name} Choosing...`}
                </span>
              </div>
            ) : (
              <>
                <p className="font-display text-base font-bold text-slate-900 leading-snug">
                  {p.chosenCard}
                </p>
                <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs font-semibold">
                  <span className="text-slate-500">
                    {stage === 'RESULT' ? p.name : `Card #${idx + 1}`}
                  </span>
                  {stage === 'RESULT' && (
                    <span className="inline-flex items-center gap-1 text-pink-600 font-bold">
                      <ThumbsUp size={13} /> {p.votesReceived}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      </PartyStage>
      {/* Leaderboard Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[...roster]
          .sort((a, b) => b.score - a.score)
          .map((p) => (
            <div
              key={p.id}
              className="rounded-xl bg-[#161B22] border border-white/10 px-3.5 py-2.5 flex items-center justify-between"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                <span className="text-xs font-semibold text-white truncate">{p.name}</span>
              </div>
              <span className="font-mono text-sm font-bold text-white tabular-nums">{p.score}</span>
            </div>
          ))}
      </div>

      <p className="text-center text-xs text-slate-500">
        Phone: Tap your punchline &amp; vote privately · Keyboard fallback: keys 1, 2, 3, 4
      </p>
    </div>
  );
}
