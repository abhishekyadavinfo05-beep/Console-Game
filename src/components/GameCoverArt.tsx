import { GameCatalogItem } from '../shared/types';

interface GameCoverArtProps {
  game: GameCatalogItem;
  broken: boolean;
  onError: () => void;
  className?: string;
}

export function GameCoverArt({ game, broken, onError, className = '' }: GameCoverArtProps) {
  if (game.coverImage && !broken) {
    return (
      <img
        src={game.coverImage}
        alt={`${game.title} arcade cover art`}
        referrerPolicy="no-referrer"
        onError={onError}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  // Bespoke inline vector cover illustrations for titles without raster cover files
  return (
    <div className={`w-full h-full relative overflow-hidden ${className}`}>
      {game.id === 'combat-racer' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="cr-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D6D3C1" />
              <stop offset="100%" stopColor="#FDE68A" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#cr-sky)" />
          <polygon points="0,95 95,45 160,95" fill="#9A6B4C" />
          <polygon points="180,95 255,30 320,85 320,95" fill="#B45309" />
          <polygon points="40,180 120,82 200,82 280,180" fill="#374151" />
          <line x1="158" y1="84" x2="152" y2="180" stroke="#FACC15" strokeWidth="3" strokeDasharray="10 6" />
          <line x1="162" y1="84" x2="168" y2="180" stroke="#FACC15" strokeWidth="3" strokeDasharray="10 6" />
          {/* Combat car + roof minigun + laser tracer */}
          <rect x="122" y="114" width="76" height="36" rx="10" fill="#E5E7EB" stroke="#1E293B" strokeWidth="2.5" />
          <rect x="134" y="102" width="52" height="18" rx="6" fill="#1E293B" />
          <rect x="155" y="92" width="10" height="10" rx="2" fill="#475569" />
          <line x1="160" y1="92" x2="132" y2="54" stroke="#FFFBEB" strokeWidth="3" />
          <circle cx="132" cy="54" r="9" fill="#EF4444" opacity="0.85" />
          <circle cx="132" cy="54" r="4" fill="#FEF08A" />
          <rect x="108" y="34" width="104" height="18" rx="3" transform="rotate(-4 160 43)" fill="#FACC15" />
          <text x="160" y="47" textAnchor="middle" fill="#111827" fontSize="10" fontWeight="900" fontFamily="sans-serif">WEAPONS ARMED!</text>
        </svg>
      )}

      {game.id === 'sky-bridge' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sb-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#E0F2FE" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#sb-sky)" />
          <circle cx="54" cy="128" r="42" fill="#FFFFFF" opacity="0.92" />
          <circle cx="270" cy="118" r="46" fill="#FFFFFF" opacity="0.92" />
          <rect x="115" y="36" width="90" height="44" fill="#EF4444" rx="4" />
          <polygon points="115,36 135,14 155,36" fill="#FACC15" />
          <polygon points="165,36 185,14 205,36" fill="#3B82F6" />
          <polygon points="60,180 125,74 195,74 260,180" fill="#D97706" stroke="#92400E" strokeWidth="3" />
          <rect x="148" y="54" width="24" height="42" rx="4" fill="#2563EB" />
          <rect x="112" y="88" width="46" height="16" rx="5" fill="#EF4444" transform="rotate(-18 135 96)" />
          <circle cx="136" cy="136" r="14" fill="#7C3AED" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="184" cy="128" r="14" fill="#EC4899" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      )}

      {game.id === 'monster-factory' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#4C1D95" />
          <rect x="0" y="132" width="320" height="48" fill="#1E1B4B" />
          <rect x="28" y="24" width="76" height="92" rx="16" fill="#38BDF8" opacity="0.8" stroke="#E2E8F0" strokeWidth="3" />
          <rect x="116" y="42" width="108" height="38" rx="12" fill="#64748B" stroke="#CBD5E1" strokeWidth="3" />
          <rect x="234" y="20" width="60" height="104" rx="10" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="3" />
          <line x1="0" y1="126" x2="320" y2="126" stroke="#FACC15" strokeWidth="4" />
          <circle cx="90" cy="142" r="15" fill="#22C55E" />
          <circle cx="160" cy="142" r="15" fill="#EC4899" />
          <circle cx="230" cy="142" r="15" fill="#38BDF8" />
          <circle cx="145" cy="96" r="8" fill="#EF4444" />
          <circle cx="185" cy="92" r="8" fill="#FACC15" />
        </svg>
      )}

      {game.id === 'castle-siege' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#BAE6FD" />
          <path d="M0,145 Q80,108 160,138 Q240,110 320,145 L320,180 L0,180 Z" fill="#65A30D" />
          <rect x="34" y="92" width="52" height="62" fill="#92400E" stroke="#451A03" strokeWidth="2" />
          <rect x="230" y="78" width="58" height="76" fill="#475569" stroke="#1E293B" strokeWidth="2" />
          <rect x="246" y="106" width="22" height="22" fill="#DC2626" />
          <path d="M58,108 Q160,24 252,96" fill="none" stroke="#F8FAFC" strokeWidth="3" strokeDasharray="6 6" />
          <circle cx="252" cy="96" r="10" fill="#1F2937" />
        </svg>
      )}

      {game.id === 'frost-shred' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#312E81" />
              <stop offset="55%" stopColor="#DB2777" />
              <stop offset="100%" stopColor="#BAE6FD" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#fs-sky)" />
          <polygon points="0,110 70,55 145,110" fill="#1E3A8A" opacity="0.65" />
          <polygon points="110,115 215,40 320,115" fill="#1E40AF" opacity="0.7" />
          <polygon points="0,180 115,95 205,95 320,180" fill="#E0F2FE" />
          <polygon points="130,95 190,95 240,180 80,180" fill="#38BDF8" opacity="0.35" />
          {/* Ice Arch */}
          <path d="M90,145 L105,65 L160,42 L215,65 L230,145 L205,145 L195,82 L160,68 L125,82 L115,145 Z" fill="#1D4ED8" stroke="#93C5FD" strokeWidth="2" />
          {/* Snowboarder */}
          <ellipse cx="160" cy="145" rx="20" ry="6" fill="#0F172A" opacity="0.35" />
          <rect x="144" y="132" width="32" height="8" rx="4" transform="rotate(-12 160 136)" fill="#EC4899" />
          <circle cx="160" cy="112" r="9" fill="#0F172A" />
          <rect x="152" y="119" width="16" height="14" rx="4" fill="#38BDF8" />
        </svg>
      )}

      {game.id === 'couch-quiz' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#1E1B4B" />
          <circle cx="160" cy="70" r="90" fill="#7E22CE" opacity="0.35" />
          <rect x="44" y="28" width="232" height="62" rx="12" fill="#0F172A" stroke="#A855F7" strokeWidth="2.5" />
          <circle cx="160" cy="59" r="16" fill="#A855F7" opacity="0.25" />
          <text x="160" y="66" textAnchor="middle" fill="#F8FAFC" fontSize="22" fontWeight="800" fontFamily="sans-serif">?</text>
          <rect x="44" y="106" width="108" height="26" rx="7" fill="#10B981" />
          <rect x="168" y="106" width="108" height="26" rx="7" fill="#FF5A36" />
          <rect x="44" y="140" width="108" height="26" rx="7" fill="#F59E0B" />
          <rect x="168" y="140" width="108" height="26" rx="7" fill="#3B82F6" />
        </svg>
      )}

      {game.id === 'tower-brawl' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#111827" />
          <circle cx="240" cy="48" r="54" fill="#EF4444" opacity="0.2" />
          <rect x="48" y="128" width="224" height="16" rx="6" fill="#475569" stroke="#94A3B8" strokeWidth="2" />
          <rect x="75" y="76" width="76" height="12" rx="4" fill="#334155" />
          <rect x="175" y="76" width="76" height="12" rx="4" fill="#334155" />
          <circle cx="115" cy="112" r="14" fill="#FF5A36" />
          <circle cx="205" cy="112" r="14" fill="#3B82F6" />
          <polygon points="160,82 172,102 148,102" fill="#FBBF24" />
        </svg>
      )}

      {game.id === 'pocket-golf' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#1C1917" />
          <path d="M0,120 Q85,155 160,125 Q235,95 320,130 L320,180 L0,180 Z" fill="#EA580C" />
          <path d="M0,135 Q90,165 165,138 Q240,112 320,142 L320,180 L0,180 Z" fill="#FACC15" opacity="0.65" />
          <polygon points="75,180 120,56 200,56 245,180" fill="#65A30D" stroke="#365314" strokeWidth="4" />
          <circle cx="160" cy="74" r="8" fill="#052E16" />
          <line x1="160" y1="74" x2="160" y2="28" stroke="#F8FAFC" strokeWidth="3" />
          <polygon points="160,28 192,37 160,46" fill="#EF4444" />
          <circle cx="160" cy="140" r="8" fill="#FFFFFF" />
          <polygon points="160,124 166,133 154,133" fill="#F8FAFC" />
        </svg>
      )}

      {game.id === 'snake-clash' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#080D16" />
          <g stroke="#1E293B" strokeWidth="1">
            <line x1="0" y1="45" x2="320" y2="45" />
            <line x1="0" y1="90" x2="320" y2="90" />
            <line x1="0" y1="135" x2="320" y2="135" />
            <line x1="80" y1="0" x2="80" y2="180" />
            <line x1="160" y1="0" x2="160" y2="180" />
            <line x1="240" y1="0" x2="240" y2="180" />
          </g>
          <polyline points="35,135 120,135 120,60 215,60" fill="none" stroke="#06B6D4" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points="285,45 215,45 215,125 145,125" fill="none" stroke="#FF5A36" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="215" cy="60" r="6" fill="#FFFFFF" />
          <circle cx="145" cy="125" r="6" fill="#FFFFFF" />
        </svg>
      )}

      {game.id === 'beat-drop' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#13091F" />
          <polygon points="85,180 125,20 195,20 235,180" fill="#1F1235" stroke="#EC4899" strokeWidth="2" />
          <rect x="82" y="142" width="156" height="8" rx="4" fill="#F472B6" opacity="0.85" />
          <circle cx="115" cy="70" r="10" fill="#10B981" />
          <circle cx="145" cy="105" r="10" fill="#FF5A36" />
          <circle cx="175" cy="52" r="10" fill="#F59E0B" />
          <circle cx="205" cy="122" r="10" fill="#3B82F6" />
        </svg>
      )}

      {game.id === 'puck-clash' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#08121E" />
          <rect x="28" y="24" width="264" height="132" rx="22" fill="#0F1D2E" stroke="#06B6D4" strokeWidth="3" />
          <line x1="160" y1="24" x2="160" y2="156" stroke="#1E3A5F" strokeWidth="2" strokeDasharray="6 4" />
          <circle cx="160" cy="90" r="28" fill="none" stroke="#1E3A5F" strokeWidth="2" />
          <circle cx="96" cy="90" r="16" fill="#FF5A36" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="224" cy="90" r="16" fill="#3B82F6" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="160" cy="90" r="9" fill="#FACC15" />
        </svg>
      )}

      {game.id === 'bluff-cards' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <rect width="320" height="180" fill="#180D24" />
          <rect x="44" y="34" width="96" height="122" rx="10" transform="rotate(-8 92 95)" fill="#0F172A" stroke="#EC4899" strokeWidth="2.5" />
          <rect x="112" y="26" width="96" height="122" rx="10" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="180" y="34" width="96" height="122" rx="10" transform="rotate(8 228 95)" fill="#F8FAFC" stroke="#EC4899" strokeWidth="2.5" />
          <line x1="126" y1="54" x2="194" y2="54" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
          <line x1="126" y1="70" x2="180" y2="70" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
          <line x1="194" y1="60" x2="260" y2="60" stroke="#EC4899" strokeWidth="4" strokeLinecap="round" />
          <line x1="194" y1="76" x2="245" y2="76" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}

      {game.coverImage && broken && (
        <div
          className="w-full h-full flex items-center justify-center p-4"
          style={{
            background: `linear-gradient(135deg, #0E1117 0%, ${game.accentColor}33 100%)`,
          }}
        >
          <span className="font-display text-lg font-bold text-white text-center">
            {game.title}
          </span>
        </div>
      )}
    </div>
  );
}
