import type { GameCatalogItem } from './types';

// The console and phone read the same controls, rules and art.
export const challenges = {
  'crown-cove': [
    'Crown Cove',
    'Party',
    'Island keepaway',
    'Hold the crown to earn points. Dash into its owner to steal it.',
    'DASH',
    '#ffb82e',
  ],
  'snow-skirmish': [
    'Snowball Valley',
    'Action',
    'Alpine snowball fight',
    'Face an opponent and throw. Dodge snowballs between the two ice forts.',
    'THROW',
    '#38bdf8',
  ],
  'fruit-fall': [
    'Orchard Rush',
    'Party',
    'Harvest scramble',
    'Catch falling apples in the landing rings. Golden fruit is worth five. Avoid falling stones.',
    'SPRINT',
    '#fb555a',
  ],
  'lava-loop': [
    'Lava Loop',
    'Action',
    'Volcano jump challenge',
    'Jump over the rotating fire bar. Earn points for clean jumps and collect crystals.',
    'JUMP',
    '#ff6432',
  ],
  'paint-stampede': [
    'Paint Stampede',
    'Party',
    'Territory battle',
    'Run across the arena to paint tiles. Splash a wider area and keep the most tiles at the buzzer.',
    'SPLASH',
    '#c084fc',
  ],
  'star-courier': [
    'Star Courier',
    'Party',
    'Harbour delivery',
    'Collect stars and return them to your coloured dock. Carry up to three for a bigger bonus.',
    'DASH',
    '#20dbb6',
  ],
  'pin-strike': [
    'Midnight Lanes',
    'Sports',
    'Neon bowling',
    'Steer left or right to line up a roll. Clear ten pins in two rolls for a bonus.',
    'ROLL',
    '#8b82ff',
  ],
  'arrow-woods': [
    'Wildwood Archery',
    'Sports',
    'Moving targets',
    'Aim your coloured sight at a moving target. Land a bullseye to score ten.',
    'SHOOT',
    '#34d399',
  ],
} as const;
export type ChallengeId = keyof typeof challenges;
export function isChallenge(id: string): id is ChallengeId {
  return Object.hasOwn(challenges, id);
}
export const challengeCatalog: GameCatalogItem[] = (Object.keys(challenges) as ChallengeId[]).map((id) => {
  const [title, genre, subtitle, description, action, accentColor] = challenges[id];
  return {
    id,
    title,
    genre,
    subtitle,
    description,
    playersRange: '1–8 Players',
    duration: '60s Match',
    controllerStyle: (id === 'arrow-woods' || id === 'pin-strike' ? 'Aim' : 'Move') + ' + ' + action,
    accentColor,
    is3D: true,
    coverImage: '/festival/' + id + '.webp',
  };
});
