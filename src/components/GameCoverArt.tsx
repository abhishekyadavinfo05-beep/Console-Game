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
        loading="lazy"
        decoding="async"
        alt={`${game.title} arcade cover art`}
        referrerPolicy="no-referrer"
        onError={onError}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div className={`w-full h-full relative overflow-hidden ${className}`}>
      {game.id === 'snake-clash' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="sc-bg" cx="50%" cy="45%" r="75%">
              <stop offset="0%" stopColor="#0F2038" />
              <stop offset="65%" stopColor="#070C14" />
              <stop offset="100%" stopColor="#030508" />
            </radialGradient>
            <filter id="sc-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="sc-floor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#020408" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="320" height="180" fill="url(#sc-bg)" />
          {/* Perspective cyber arena horizon grid */}
          <g stroke="#164E63" strokeWidth="0.9" opacity="0.55">
            <line x1="160" y1="36" x2="-40" y2="180" />
            <line x1="160" y1="36" x2="40" y2="180" />
            <line x1="160" y1="36" x2="108" y2="180" />
            <line x1="160" y1="36" x2="160" y2="180" />
            <line x1="160" y1="36" x2="212" y2="180" />
            <line x1="160" y1="36" x2="280" y2="180" />
            <line x1="160" y1="36" x2="360" y2="180" />
            <line x1="0" y1="68" x2="320" y2="68" />
            <line x1="0" y1="92" x2="320" y2="92" />
            <line x1="0" y1="122" x2="320" y2="122" />
            <line x1="0" y1="158" x2="320" y2="158" />
          </g>
          <rect x="0" y="36" width="320" height="144" fill="url(#sc-floor)" />
          {/* Volumetric energy core */}
          <circle cx="162" cy="88" r="22" fill="#22D3EE" opacity="0.18" filter="url(#sc-glow)" />
          {/* Sleek light-cycle ribbons */}
          <g filter="url(#sc-glow)">
            <polyline points="20,148 108,148 124,78 216,78" fill="none" stroke="#06B6D4" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="20,148 108,148 124,78 216,78" fill="none" stroke="#CFFAFE" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="300,66 226,66 208,136 118,136" fill="none" stroke="#F97316" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="300,66 226,66 208,136 118,136" fill="none" stroke="#FED7AA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <polygon points="216,72 230,78 216,84" fill="#FFFFFF" />
          <polygon points="118,130 104,136 118,142" fill="#FFFFFF" />
        </svg>
      )}

      {game.id === 'beat-drop' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="bd-stage" cx="50%" cy="22%" r="75%">
              <stop offset="0%" stopColor="#831843" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#1E0B36" />
              <stop offset="100%" stopColor="#07040F" />
            </radialGradient>
            <linearGradient id="bd-highway" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0F0720" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#2E1065" stopOpacity="0.95" />
            </linearGradient>
            <filter id="bd-bloom" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect width="320" height="180" fill="url(#bd-stage)" />
          {/* Volumetric concert beams */}
          <polygon points="160,0 45,180 95,180" fill="#EC4899" opacity="0.12" />
          <polygon points="160,0 225,180 275,180" fill="#38BDF8" opacity="0.12" />
          {/* Perspective 4-lane synth deck */}
          <polygon points="62,180 124,22 196,22 258,180" fill="url(#bd-highway)" stroke="#A855F7" strokeOpacity="0.6" strokeWidth="1.5" />
          <line x1="142" y1="22" x2="112" y2="180" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1" />
          <line x1="160" y1="22" x2="160" y2="180" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1" />
          <line x1="178" y1="22" x2="208" y2="180" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1" />
          {/* Laser strike bar */}
          <rect x="64" y="138" width="192" height="6" rx="3" fill="#F472B6" filter="url(#bd-bloom)" />
          {/* Metallic beveled beat discs */}
          <g filter="url(#bd-bloom)">
            <ellipse cx="116" cy="116" rx="14" ry="7" fill="#10B981" stroke="#A7F3D0" strokeWidth="1.5" />
            <ellipse cx="144" cy="78" rx="11" ry="5.5" fill="#FF5A36" stroke="#FED7AA" strokeWidth="1.5" />
            <ellipse cx="176" cy="96" rx="12.5" ry="6" fill="#F59E0B" stroke="#FDE68A" strokeWidth="1.5" />
            <ellipse cx="204" cy="134" rx="15" ry="7.5" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="1.5" />
          </g>
        </svg>
      )}

      {game.id === 'puck-clash' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="pc-ice" cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#162A45" />
              <stop offset="70%" stopColor="#0B1626" />
              <stop offset="100%" stopColor="#050A12" />
            </radialGradient>
            <radialGradient id="pc-red" cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#FCA5A5" />
              <stop offset="45%" stopColor="#FF5A36" />
              <stop offset="100%" stopColor="#9A3412" />
            </radialGradient>
            <radialGradient id="pc-blue" cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#BAE6FD" />
              <stop offset="45%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </radialGradient>
            <filter id="pc-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect width="320" height="180" fill="#04080F" />
          <rect x="20" y="18" width="280" height="144" rx="26" fill="url(#pc-ice)" stroke="#06B6D4" strokeWidth="2.5" />
          <rect x="24" y="22" width="272" height="136" rx="23" fill="none" stroke="#38BDF8" strokeOpacity="0.25" strokeWidth="1" />
          <line x1="160" y1="20" x2="160" y2="160" stroke="#38BDF8" strokeOpacity="0.22" strokeWidth="2" />
          <circle cx="160" cy="90" r="32" fill="none" stroke="#38BDF8" strokeOpacity="0.24" strokeWidth="2" />
          {/* Speed motion streak */}
          <line x1="95" y1="90" x2="160" y2="90" stroke="#FACC15" strokeWidth="5" strokeOpacity="0.45" filter="url(#pc-glow)" />
          {/* Brushed striker pods */}
          <circle cx="94" cy="90" r="19" fill="url(#pc-red)" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2" />
          <circle cx="94" cy="90" r="8" fill="#1E293B" stroke="#FDBA74" strokeWidth="1.5" />
          <circle cx="226" cy="90" r="19" fill="url(#pc-blue)" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2" />
          <circle cx="226" cy="90" r="8" fill="#1E293B" stroke="#7DD3FC" strokeWidth="1.5" />
          {/* Glowing puck */}
          <circle cx="160" cy="90" r="10" fill="#FACC15" filter="url(#pc-glow)" />
          <circle cx="158" cy="88" r="4" fill="#FEF9C3" />
        </svg>
      )}

      {game.id === 'bluff-cards' && (
        <svg viewBox="0 0 320 180" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="bc-velvet" cx="50%" cy="35%" r="75%">
              <stop offset="0%" stopColor="#3B0764" />
              <stop offset="60%" stopColor="#140924" />
              <stop offset="100%" stopColor="#07040C" />
            </radialGradient>
            <linearGradient id="bc-card-dark" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#090D16" />
            </linearGradient>
            <linearGradient id="bc-card-light" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
            <filter id="bc-shadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="8" stdDeviation="6" floodColor="#000000" floodOpacity="0.65" />
            </filter>
          </defs>
          <rect width="320" height="180" fill="url(#bc-velvet)" />
          <ellipse cx="160" cy="40" rx="140" ry="60" fill="#EC4899" opacity="0.16" />
          <g filter="url(#bc-shadow)">
            <rect x="42" y="34" width="92" height="118" rx="10" transform="rotate(-11 88 93)" fill="url(#bc-card-dark)" stroke="#EC4899" strokeWidth="2" />
            <rect x="114" y="24" width="92" height="118" rx="10" fill="url(#bc-card-light)" stroke="#FFFFFF" strokeWidth="1.5" />
            <rect x="186" y="34" width="92" height="118" rx="10" transform="rotate(11 232 93)" fill="url(#bc-card-dark)" stroke="#A855F7" strokeWidth="2" />
          </g>
          <rect x="128" y="42" width="64" height="6" rx="3" fill="#0F172A" />
          <rect x="128" y="56" width="48" height="4" rx="2" fill="#64748B" />
          <rect x="128" y="68" width="54" height="4" rx="2" fill="#94A3B8" />
          <rect x="128" y="106" width="38" height="12" rx="4" fill="#EC4899" />
          <rect x="198" y="54" width="56" height="5" rx="2.5" transform="rotate(11 226 56)" fill="#F472B6" />
          <rect x="196" y="68" width="42" height="4" rx="2" transform="rotate(11 217 70)" fill="#94A3B8" />
        </svg>
      )}

      {(!game.coverImage || broken) &&
        game.id !== 'snake-clash' &&
        game.id !== 'beat-drop' &&
        game.id !== 'puck-clash' &&
        game.id !== 'bluff-cards' && (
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
