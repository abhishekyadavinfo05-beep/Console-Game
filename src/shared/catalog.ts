export const games = [
  {
    id: 'apex',
    title: 'Apex GT',
    subtitle: 'Sunset Circuit',
    genre: 'Racing',
    mode: 'Versus',
    length: '2 laps',
    text: 'Race the golden-hour circuit. Outbrake your rivals and hold the racing line.',
    goal: 'Hold Gas to accelerate and steer left or right to pass. Your car follows the road direction. Slow down before tight turns to avoid sliding off. First across the line after two laps wins.',
    pad: 'drive',
    buttons: ['Gas', 'Brake'],
    accent: '#ff7143',
  },
  {
    id: 'summit',
    title: 'Summit Rally',
    subtitle: 'Alpine Pass',
    genre: 'Racing',
    mode: 'Versus',
    length: '12 gates',
    text: 'Chase the clock on a gravel mountain pass. Find every gate and keep the tyres on the road.',
    goal: 'Hold Gas and steer between the orange posts. Brake before sharp turns. Missing a gate adds two seconds, hitting the edge adds one. Cars run independently. The lowest adjusted time wins.',
    pad: 'drive',
    buttons: ['Gas', 'Brake'],
    accent: '#ffbf43',
  },
  {
    id: 'coast',
    title: 'Slipstream',
    subtitle: 'Coast GP',
    genre: 'Racing',
    mode: 'Versus',
    length: '3 laps',
    text: 'Take the inside line, charge your turbo and race the coastal circuit.',
    goal: 'Finish three laps first. The engine accelerates automatically. Steer left or right across the road to avoid rivals and hit the blue charge strips. Brake through bends to avoid sliding wide.',
    pad: 'drive',
    buttons: ['Turbo', 'Brake'],
    accent: '#ffb43a',
  },
  {
    id: 'iron',
    title: 'Ironwake',
    subtitle: 'The arena',
    genre: 'Fighting',
    mode: 'Versus',
    length: '5 KOs',
    text: 'Trade blows and time a perfect guard in a torchlit arena.',
    goal: 'Move close to a rival and strike. Hold guard to reduce damage. Guard just before impact to stun the attacker. The first fighter to five knockouts wins.',
    pad: 'stick',
    buttons: ['Strike', 'Guard'],
    accent: '#f8825b',
  },
  {
    id: 'vault',
    title: 'Templebound',
    subtitle: 'Lost keys',
    genre: 'Adventure',
    mode: 'Co-op',
    length: '3 ruins',
    text: 'Leap between ancient platforms and recover the keys together.',
    goal: 'Collect the gold keys with your team and reach the treasure chest. Time your leap over spikes, then jump again in the air. Each fall returns you to your last safe ledge.',
    pad: 'drive',
    buttons: ['Jump'],
    accent: '#45e2ae',
  },
  {
    id: 'grill',
    title: 'Stack House',
    subtitle: 'Dinner rush',
    genre: 'Cooking',
    mode: 'Co-op',
    length: '90 sec',
    text: 'Grill, stack and serve the perfect burger before the rush ends.',
    goal: 'Build your own ticket from left to right. Tap the patty when its grill is green. Each correct tap adds a layer. Complete the team quota before closing time.',
    pad: 'choices',
    buttons: ['Patty', 'Cheese', 'Lettuce', 'Tomato'],
    accent: '#ff8466',
  },
  {
    id: 'rally',
    title: 'Rally Bots',
    subtitle: 'Centre court',
    genre: 'Sports',
    mode: 'Teams',
    length: '7 points',
    text: 'Line up a return and smash the ball past the other team.',
    goal: 'Move sideways to meet the ball. Swing as it reaches your baseline. Aim with left or right. A well-timed smash is faster but has a smaller window. First team to seven wins.',
    pad: 'drive',
    buttons: ['Swing', 'Smash'],
    accent: '#aaf975',
  },
  {
    id: 'relay',
    title: 'Flux Grid',
    subtitle: 'Power shift',
    genre: 'Puzzle',
    mode: 'Co-op',
    length: '4 grids',
    text: 'Turn conduits together and restore power to the reactor.',
    goal: 'Connect the blue source on the left to the amber socket on the right. Move your cursor and rotate pipes. Follow the lit path to find the next break.',
    pad: 'stick',
    buttons: ['Turn ↻', 'Turn ↺'],
    accent: '#65e4ff',
  },
  {
    id: 'tide',
    title: 'Tideguard',
    subtitle: 'Island empire',
    genre: 'Strategy',
    mode: 'Versus',
    length: '90 sec',
    text: 'Build your fleet and take command of a miniature archipelago.',
    goal: 'Move your flag cursor onto an island. Send half the ships from your selected port to reinforce or conquer it. Choose a friendly port as your new base. Most ports wins, then fleet size.',
    pad: 'stick',
    buttons: ['Sail', 'Set base'],
    accent: '#71a2ff',
  },
  {
    id: 'owl',
    title: 'Hocus Focus',
    subtitle: 'Cup trick',
    genre: 'Party',
    mode: 'Versus',
    length: '7 rounds',
    text: 'Follow the little owl through a whirlwind of magical swaps.',
    goal: 'Keep track of the cup hiding the owl. After the shuffle, lock in your guess privately. Earn a point per correct guess. Every round moves a little faster.',
    pad: 'choices',
    buttons: ['A', 'B', 'C', 'D'],
    accent: '#d998ff',
  },
] as const;
export type Game = (typeof games)[number];
export type Id = Game['id'];
export const gameFor = (id: string) => games.find((g) => g.id === id) ?? games[0];
export const palette = [
  '#ffb631',
  '#4fcbff',
  '#ff6389',
  '#70ec98',
  '#b39bff',
  '#ff8258',
  '#30e4ce',
  '#ede775',
];
export type Seat = { id: string; name: string; color: string; online: boolean };
export type Score = { id: string; name: string; color: string; points: number; stat: string };
export type Result = { title: string; scores: Score[]; success: boolean };
export type Status = 'lobby' | 'loading' | 'running' | 'paused' | 'results';
export type Room = {
  code: string;
  game: Id;
  phase: Status;
  guests: Seat[];
  leader: string;
  round: number;
  roster: Seat[];
  result?: Result;
  online: boolean;
  keyboard: boolean;
  bots: boolean;
};
export type Pad = { x: number; y: number; nudge?: [number, number]; keys: boolean[]; tap: boolean[] };
export const neutral = (): Pad => ({
  x: 0,
  y: 0,
  keys: [false, false, false, false],
  tap: [false, false, false, false],
});
export type Prompt = {
  headline: string;
  hint: string;
  stats: string[];
  personal?: string[];
  progress?: number;
};
