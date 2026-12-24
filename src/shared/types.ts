import { challengeCatalog, type ChallengeId } from './festival';
export type GameId =
  | ChallengeId
  | 'combat-racer'
  | 'sky-bridge'
  | 'monster-factory'
  | 'castle-siege'
  | 'kart-blitz'
  | 'pocket-golf'
  | 'frost-shred'
  | 'gt-horizon'
  | 'babel-tower'
  | 'couch-quiz'
  | 'map-pin'
  | 'kitchen-rush'
  | 'bluff-cards'
  | 'puck-clash'
  | 'astro-bumper'
  | 'sky-strike'
  | 'tower-brawl'
  | 'goal-rush'
  | 'snake-clash'
  | 'beat-drop'
  | 'meteor-dodge'
  | 'laser-maze'
  | 'turbo-racer'
  | 'smash-volley'
  | 'neon-reflex';

export type GameGenre = 'Racing' | 'Action' | 'Sports' | 'Party' | 'Quiz';

export type ScreenPhase = 'LOBBY' | 'PLAYING' | 'RESULTS';

export type AvatarId = 'bolt' | 'flame' | 'star' | 'gem' | 'rocket' | 'crown' | 'shield' | 'compass';

export interface GameCatalogItem {
  id: GameId;
  genre: GameGenre;
  title: string;
  subtitle: string;
  description: string;
  playersRange: string;
  duration: string;
  controllerStyle: string;
  accentColor: string;
  is3D?: boolean;
  coverImage?: string;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  ...challengeCatalog,
  {
    id: 'combat-racer',
    genre: 'Racing',
    title: 'Burnin’ Combat 3D',
    subtitle: 'Armed Canyon Highway Racing',
    description:
      'Armored 3D supercars on sunlit desert highways! Fire roof miniguns (Fire 1) and explosive rocket pods (Fire 2), drift tight canyons, and blast rivals off the road.',
    playersRange: '1–8 Players',
    duration: '3 Laps',
    controllerStyle: 'Steer + Brake/Drift + Dual Weapons',
    accentColor: '#F59E0B',
    is3D: true,
    coverImage: '/src/assets/images/game_combat_racer_3d_1797430355427.jpg',
  },
  {
    id: 'sky-bridge',
    genre: 'Party',
    title: 'Sky Bridge 3D',
    subtitle: 'Cloudtop Hammer Gauntlet',
    description:
      'Race across a floating obstacle course, leap over swinging hammers and reach the sky castle first!',
    playersRange: '1–8 Players',
    duration: '3 Stages',
    controllerStyle: 'Swipe Horizontal & Jump',
    accentColor: '#38BDF8',
    is3D: true,
    coverImage: '/src/assets/images/game_sky_bridge_3d_1797430355086.jpg',
  },
  {
    id: 'monster-factory',
    genre: 'Party',
    title: 'Monster Factory 3D',
    subtitle: 'Reactor Core Sorting Chaos',
    description:
      'Pilot heavy mech-drones inside a dark steel plasma reactor plant! Scoop unstable energy cores and launch them into active containment hoppers before zero hour.',
    playersRange: '1–8 Players',
    duration: '45s Rush',
    controllerStyle: 'Analog Stick + Throw Orb',
    accentColor: '#A855F7',
    is3D: true,
    coverImage: '/src/assets/images/game_monster_factory_3d_1797430357610.jpg',
  },
  {
    id: 'castle-siege',
    genre: 'Action',
    title: 'Castle Siege Physics',
    subtitle: 'Real-Physics Slingshot Duel',
    description:
      'Pull back your phone slingshot to hurl boulders at rival wood-and-stone fortresses, detonate red TNT crates, and topple opposing heroes!',
    playersRange: '2–8 Players',
    duration: 'Best of 5',
    controllerStyle: 'Touch Slingshot Aim',
    accentColor: '#10B981',
    is3D: true,
    coverImage: '/src/assets/images/game_castle_siege_1797430356206.jpg',
  },
  {
    id: 'kart-blitz',
    genre: 'Racing',
    title: 'Kart Blitz 3D',
    subtitle: 'Canyon Circuit Apex Racing',
    description:
      'Drift turbo-charged motorsport karts along dusty canyon macadam circuits lined with rock outcrops, banked curbs, water traps, and tactical pickups.',
    playersRange: '1–8 Players',
    duration: '3 Laps',
    controllerStyle: 'Left / Use Item / Right',
    accentColor: '#F59E0B',
    is3D: true,
    coverImage: '/src/assets/images/game_kart_blitz_3d_1797404718026.jpg',
  },
  {
    id: 'frost-shred',
    genre: 'Racing',
    title: 'Frost Shred 3D',
    subtitle: 'Alpine Snowboard & Tricks',
    description:
      'Real-time 3D downhill snowboarding! Carve through faceted blue ice arches, launch off timber ramps for Full-Shifty spins, and race rivals to the lodge.',
    playersRange: '1–8 Players',
    duration: '2,400m Run',
    controllerStyle: 'Steer + Jump & Trick',
    accentColor: '#38BDF8',
    is3D: true,
    coverImage: '/src/assets/images/game_frost_shred_3d_1797404720263.jpg',
  },
  {
    id: 'gt-horizon',
    genre: 'Racing',
    title: 'GT Horizon 3D',
    subtitle: 'Sunset Highway Racing',
    description:
      'Real-time 3D supercar highway sprint at 320 km/h! Weave past traffic under sunset gantries, hit nitro pads, and leave rivals in your exhaust.',
    playersRange: '1–8 Players',
    duration: '3,000m Sprint',
    controllerStyle: 'Steer + Nitro Pedal',
    accentColor: '#FF5A36',
    is3D: true,
    coverImage: '/src/assets/images/game_gt_horizon_1797401114619.jpg',
  },
  {
    id: 'babel-tower',
    genre: 'Party',
    title: 'Babel Tower 3D',
    subtitle: 'Skyscraper Crane Stacker',
    description:
      'Time your phone tap to drop swaying crane blocks onto a rising 3D skyscraper! Nail perfect center drops for bonus points or risk toppling rivals.',
    playersRange: '1–8 Players',
    duration: '14 Floors',
    controllerStyle: 'One-Tap Crane Drop',
    accentColor: '#EAB308',
    is3D: true,
    coverImage: '/src/assets/images/game_babel_tower_3d_1797404718549.jpg',
  },
  {
    id: 'couch-quiz',
    genre: 'Quiz',
    title: 'Couch Quiz Show',
    subtitle: 'Live TV Trivia Broadcast',
    description:
      '10 rapid-fire trivia rounds across gaming, science, cinema, and world culture—lock A, B, C, or D privately on your phone for speed bonuses.',
    playersRange: '1–8 Players',
    duration: '10 Questions',
    controllerStyle: '4-Choice Quiz Pad',
    accentColor: '#A855F7',
    is3D: true,
    coverImage: '/src/assets/images/game_couch_quiz_show_1797404716677.jpg',
  },
  {
    id: 'map-pin',
    genre: 'Quiz',
    title: 'PinWorld Map Quiz',
    subtitle: 'Global Landmark Locator',
    description:
      'Drop your pin on an interactive world map to locate iconic cities and wonders! Closer pins earn massive points across 6 global rounds.',
    playersRange: '1–8 Players',
    duration: '6 Landmarks',
    controllerStyle: 'Touch World Map Pin',
    accentColor: '#3B82F6',
    is3D: true,
    coverImage: '/src/assets/images/game_map_pin_quiz_1797404716122.jpg',
  },
  {
    id: 'kitchen-rush',
    genre: 'Party',
    title: 'Kitchen Rush',
    subtitle: 'Multiplayer Chef Chaos',
    description:
      'Sprint between ingredient crates, prep stations, and sizzling grills to cook and serve hot burger orders before the rush clock expires!',
    playersRange: '1–8 Players',
    duration: '75s Dinner Rush',
    controllerStyle: 'Analog Stick + Cook/Serve',
    accentColor: '#FB923C',
    is3D: true,
    coverImage: '/src/assets/images/game_kitchen_rush_3d_1797404716499.jpg',
  },
  {
    id: 'bluff-cards',
    genre: 'Party',
    title: 'Bluff & Laugh',
    subtitle: 'Party Punchline Cards',
    description:
      'Read hilarious fill-in-the-blank prompts on the TV, secretly submit your funniest card from your phone, and vote on the couch champion!',
    playersRange: '1–8 Players',
    duration: '5 Rounds',
    controllerStyle: 'Private Card Hand',
    accentColor: '#EC4899',
    is3D: true,
  },
  {
    id: 'puck-clash',
    genre: 'Sports',
    title: 'Puck Clash',
    subtitle: 'Neon Bumper Hockey',
    description:
      'Fast-paced arena puck combat inspired by couch hockey classics! Ricochet off angled walls, dash-check rivals, and fire pucks into the goal.',
    playersRange: '1–8 Players',
    duration: '70s Match',
    controllerStyle: 'Analog Stick + Dash Shot',
    accentColor: '#06B6D4',
    is3D: true,
  },
  {
    id: 'astro-bumper',
    genre: 'Action',
    title: 'Astro Bumper 3D',
    subtitle: 'Orbital Arena Smash',
    description:
      'Pilot 3D hover-pods across a suspended orbital reactor deck and boost-slam rivals off the shrinking rim into deep space.',
    playersRange: '1–8 Players',
    duration: 'Best of 3 Rounds',
    controllerStyle: 'Analog Stick + Dash',
    accentColor: '#F59E0B',
    is3D: true,
    coverImage: '/src/assets/images/game_astro_bumper_1797399113778.jpg',
  },
  {
    id: 'sky-strike',
    genre: 'Action',
    title: 'Sky Strike',
    subtitle: 'Armored Tank Arena',
    description:
      'Command battle tanks through destructible bunkers, bounce plasma shells off steel walls, and grab power-ups to dominate the canyon.',
    playersRange: '1–8 Players',
    duration: '75s Blitz',
    controllerStyle: 'Stick + Cannon Fire',
    accentColor: '#EAB308',
    is3D: true,
    coverImage: '/src/assets/images/game_sky_strike_1797400166698.jpg',
  },
  {
    id: 'tower-brawl',
    genre: 'Action',
    title: 'Tower Brawl',
    subtitle: 'Platform Smash Fighter',
    description:
      'Battle among the battlements of a castle at dusk! Double-jump, dash-strike rivals off the ledges, and be the last fighter standing.',
    playersRange: '1–8 Players',
    duration: '3-Stock Brawl',
    controllerStyle: 'Move + Jump & Smash',
    accentColor: '#EF4444',
    is3D: true,
    coverImage: '/src/assets/images/game_tower_brawl_1797430358134.jpg',
  },
  {
    id: 'goal-rush',
    genre: 'Sports',
    title: 'Goal Rush',
    subtitle: 'Stadium Striker',
    description:
      'High-speed floodlit arena soccer! Dribble past rivals, power-kick blazing shots into the net, and claim the stadium cup.',
    playersRange: '1–8 Players',
    duration: '75s Match',
    controllerStyle: 'Analog Stick + Kick',
    accentColor: '#10B981',
    is3D: true,
    coverImage: '/src/assets/images/game_goal_rush_1797401127914.jpg',
  },
  {
    id: 'pocket-golf',
    genre: 'Sports',
    title: 'Volcano Golf 3D',
    subtitle: 'Lava Island 3D Minigolf',
    description:
      'Putt across vivid 3D volcano fairways surrounded by molten lava rivers! Aim with arrow controls and pull back your phone ball gauge for precision shots.',
    playersRange: '1–8 Players',
    duration: '3 Lava Holes',
    controllerStyle: 'Aim Arrows + Power Gauge Putt',
    accentColor: '#22C55E',
    is3D: true,
    coverImage: '/src/assets/images/game_pocket_golf_3d_1797430355166.jpg',
  },
  {
    id: 'snake-clash',
    genre: 'Action',
    title: 'Snake Clash',
    subtitle: 'Light-Cycle Trail Arena',
    description:
      'Steer glowing energy trails across the cyber grid, cut off rival paths, and snatch power orbs without crashing.',
    playersRange: '1–8 Players',
    duration: 'Best of 3',
    controllerStyle: '4-Way D-Pad',
    accentColor: '#06B6D4',
    is3D: true,
  },
  {
    id: 'beat-drop',
    genre: 'Party',
    title: 'Beat Drop',
    subtitle: 'Rhythm Timing Showdown',
    description:
      'Watch notes cascade down the synth highway and tap matching A, B, X, Y buttons on your phone in rhythm for massive combo chains.',
    playersRange: '1–8 Players',
    duration: '55s Track',
    controllerStyle: '4-Lane Rhythm Pad',
    accentColor: '#EC4899',
    is3D: true,
  },
  {
    id: 'meteor-dodge',
    genre: 'Party',
    title: 'Meteor Dodge',
    subtitle: 'Volcanic Survival Gauntlet',
    description:
      'Jetpack across fractured basalt cliffs while dodging blazing meteor impacts, collecting golden energy cores, and surviving shockwaves.',
    playersRange: '1–8 Players',
    duration: 'Survival Waves',
    controllerStyle: 'Analog Stick + Phase Jump',
    accentColor: '#F97316',
    is3D: true,
    coverImage: '/src/assets/images/game_meteor_dodge_1797400165681.jpg',
  },
  {
    id: 'laser-maze',
    genre: 'Action',
    title: 'Laser Maze',
    subtitle: 'Vault Heist Survival',
    description:
      'Dash across a steel vault floor, dodge sweeping crimson security lasers, and grab glowing diamonds before time runs out.',
    playersRange: '1–8 Players',
    duration: '55s Heist',
    controllerStyle: 'Analog Stick + Phase Dash',
    accentColor: '#06B6D4',
    is3D: true,
    coverImage: '/src/assets/images/game_laser_maze_1797401129614.jpg',
  },
  {
    id: 'turbo-racer',
    genre: 'Racing',
    title: 'Turbo Racer',
    subtitle: 'Top-Down Grand Prix',
    description:
      'Drift open-wheel racers around banked hairpins, hit emerald boost strips, and fire nitro down the main straight to claim the podium.',
    playersRange: '1–8 Players',
    duration: '3 Laps',
    controllerStyle: 'Steer + Nitro Pedal',
    accentColor: '#3B82F6',
    is3D: true,
    coverImage: '/src/assets/images/game_turbo_racer_1797399113552.jpg',
  },
  {
    id: 'smash-volley',
    genre: 'Sports',
    title: 'Smash Volley',
    subtitle: 'Cyber Court Spike',
    description:
      'Leap and spike the ball over the net on a beach court! Keep the ball alive and smash winners into your opponent’s court.',
    playersRange: '1–8 Players',
    duration: 'First to 7 Pts',
    controllerStyle: 'Steer + Jump Spike',
    accentColor: '#8B5CF6',
    is3D: true,
    coverImage: '/src/assets/images/game_smash_volley_1797401122749.jpg',
  },
  {
    id: 'neon-reflex',
    genre: 'Party',
    title: 'Neon Reflex',
    subtitle: 'Quick-Draw Party Blitz',
    description:
      'Out-react the couch! Strike matching tactile arcade buttons, freeze on decoy traps, and win rapid mash sprints across 8 rounds.',
    playersRange: '1–8 Players',
    duration: '8 Rapid Rounds',
    controllerStyle: '4-Button Arcade Pad',
    accentColor: '#10B981',
    is3D: true,
    coverImage: '/src/assets/images/game_neon_reflex_1797399113366.jpg',
  },
];

export const PLAYER_PALETTE = [
  '#FF5A36',
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#8B5CF6',
  '#84CC16',
] as const;

export const AVATAR_IDS: AvatarId[] = [
  'bolt',
  'flame',
  'star',
  'gem',
  'rocket',
  'crown',
  'shield',
  'compass',
];

export interface Player {
  id: string;
  name: string;
  color: string;
  avatar: AvatarId;
  isLeader: boolean;
  ready: boolean;
  connected: boolean;
  score: number;
}

// A disconnected leader must yield the remote, including when the room
// becomes empty and a new group joins before the old player reconnects.
export function assignPartyLeader(room: { players: Map<string, Player> }) {
  const players = [...room.players.values()];
  const leader = players.find((p) => p.connected && p.isLeader) ?? players.find((p) => p.connected);
  for (const p of players) p.isLeader = p === leader;
}

export interface RoomPublicState {
  roomCode: string;
  phase: ScreenPhase;
  activeGame: GameId;
  players: Player[];
  fillBots: boolean;
}

export type ControllerButtonId =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'X'
  | 'Y'
  | 'BOOST'
  | 'FIRE'
  | 'FIRE1'
  | 'FIRE2'
  | 'BRAKE'
  | 'DRIFT'
  | 'USE'
  | 'JUMP'
  | 'TRICK'
  | 'KICK'
  | 'ATTACK'
  | 'DROP'
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | 'GAS'
  | 'NITRO';

export interface ControllerInputPayload {
  kind: 'analog' | 'button' | 'steer' | 'putt' | 'sling' | 'pin' | 'card';
  dx?: number;
  dy?: number;
  button?: ControllerButtonId;
  pressed?: boolean;
  boostPending?: boolean;
  firePending?: boolean;
  fire2Pending?: boolean;
  usePending?: boolean;
  jumpPending?: boolean;
  trickPending?: boolean;
  kickPending?: boolean;
  attackPending?: boolean;
  dropPending?: boolean;
  leftPending?: boolean;
  rightPending?: boolean;
  steerAngle?: number;
  gas?: boolean;
  nitro?: boolean;
  brake?: boolean;
  drift?: boolean;
  puttAngle?: number;
  puttPower?: number;
  pinX?: number;
  pinY?: number;
  cardIndex?: number;
}

export interface ControllerHudUpdate {
  phase: ScreenPhase;
  activeGame: GameId;
  promptTitle?: string;
  promptDetail?: string;
  cooldownPct?: number;
  eliminated?: boolean;
  lockedOut?: boolean;
  rank?: number;
  lap?: number;
  totalLaps?: number;
  roundScore?: number;
  ammo?: number;
  quizOptions?: string[];
  cardOptions?: string[];
  myTurn?: boolean;
}

export type ClientWsMessage =
  | { type: 'host:create'; preferredRoomCode?: string }
  | { type: 'host:set_game'; gameId: GameId }
  | { type: 'host:set_phase'; phase: ScreenPhase }
  | { type: 'host:set_bots'; fillBots: boolean }
  | { type: 'host:update_scores'; scores: Record<string, number> }
  | { type: 'host:controller_hud'; targetPlayerId?: string; hud: ControllerHudUpdate }
  | { type: 'host:vibrate'; targetPlayerId: string; pattern: number | number[] }
  | { type: 'host:kick_player'; playerId: string }
  | { type: 'controller:join'; roomCode: string; name: string; avatar?: AvatarId; playerId?: string }
  | { type: 'controller:leave' }
  | { type: 'controller:ready'; ready: boolean }
  | { type: 'controller:update_profile'; name?: string; avatar?: AvatarId; color?: string }
  | { type: 'controller:input'; input: ControllerInputPayload }
  | { type: 'controller:leader_action'; action: 'select_game' | 'start_game' | 'back_lobby' | 'play_again'; gameId?: GameId }
  | { type: 'ping' };

export type ServerWsMessage =
  | { type: 'host:created'; room: RoomPublicState }
  | { type: 'room:state'; room: RoomPublicState }
  | { type: 'controller:joined'; player: Player; room: RoomPublicState }
  | { type: 'controller:error'; message: string }
  | { type: 'controller:kicked' }
  | { type: 'controller:hud'; hud: ControllerHudUpdate }
  | { type: 'controller:vibrate'; pattern: number | number[] }
  | { type: 'host:player_input'; playerId: string; input: ControllerInputPayload }
  | { type: 'host:leader_action'; action: 'select_game' | 'start_game' | 'back_lobby' | 'play_again'; gameId?: GameId }
  | { type: 'host:disconnected' }
  | { type: 'pong' };
