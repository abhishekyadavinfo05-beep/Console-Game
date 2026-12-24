# PlayCast 3D

PlayCast runs 25 party games in a desktop or TV browser. One browser hosts the simulation. Phones send controls and receive prompts, personal scores and vibration events. A keyboard and mouse can take the first seat, and the lobby can fill empty places with bots.

## Play locally

Use Node 22.12 or newer and Bun for the checked-in dependency lockfile. From a POSIX shell, run

```sh
bun install --frozen-lockfile
npm run build
npm start
```

Open [the console](http://localhost:3000) on the host. For phones on the same network, open the console using the computer's LAN address on port 3000 **before scanning the QR code**. The code uses the host page's origin. A phone cannot reach a computer through the phone's own localhost. The preview in a private Cloud workspace requires owner access on each client.

1. Select a game in the console. Pair each phone by scanning the QR code or opening **New Tab Pad**. The built-in phone pad also works alongside the console.
2. Choose bot fill in the lobby. Select **Start Match** or use the leader's start button. Each game shows its controls and sends the corresponding layout to the phones.
3. Use **Lobby** to change games. The lineup stays fixed during play so reconnects do not reset the clock. When a keyboard starts alone, the first controller to join can take over that seat. Join additional players in the lobby before the next game.

For live development, run `npm run dev`. Both commands run the Express server with the room service and WebSocket endpoint at `/ws`. The port defaults to 3000 and respects `PORT`. Rooms live in memory and end when the server restarts.

## Games

| Game | Play and presentation |
| --- | --- |
| GT Horizon | Dodge highway traffic and time nitro bursts on a sunset boulevard. Sculpted bodywork, moving wheels and exhaust effects follow the chase camera. |
| Kart Blitz | Race three laps, collect mystery cubes and use boosts on a coastal track with painted curbs and hot-air balloons. |
| Sky Bridge | Steer and jump past swinging padded hammers on a floating course. Win stages to earn stars. |
| Goal Rush | Dribble and shoot on a striped pitch with goal nets, spectators and corner lights. Defenders cover the route to goal. |
| Castle Siege | Drag back and release to launch a boulder. Follow the projected arc on the console and knock down destructible towers. |
| Tower Brawl | Double jump and strike with an armored fighter on the battlements. Protect your three stocks. |
| Burnin’ Combat | Drift, fire rockets and use the minigun in a canyon race. |
| Frost Shred | Steer past rocks, jump ramps and perform tricks on an alpine slope. |
| Babel Tower | Drop floors from a swinging crane over the city. Center each landing for a bonus. |
| Monster Factory | Collect glowing orbs and feed them into the refinery hoppers. |
| Volcano Golf | Aim and shoot across three lava fairways. Hold Space to set power and release to putt. |
| Smash Volley | Move under the ball and jump to spike. The first team to seven points wins. |
| Kitchen Rush | Pick ingredients, cook and serve orders from the tiled kitchen. |
| Astro Bumper | Dash into opposing hovercraft and push them off the shrinking platform. |
| Sky Strike | Fire bouncing shells between bunkers and break crates for supplies. |
| Meteor Dodge | Watch impact rings, jump and dodge incoming rocks on the industrial deck. |
| Laser Maze | Follow warning beams and dash through the vault to collect gems. |
| Puck Clash | Control a striker and redirect the puck through glowing gates. |
| Turbo Racer | Steer through a miniature forest circuit and use boost pads. |
| Snake Clash | Turn on the grid, collect orbs and avoid rival trails. |
| Beat Drop | Match the four lanes on the illuminated timing board with keys 1–4 or a phone. |
| Couch Quiz | Choose a raised answer tile or use private phone controls. |
| Bluff & Laugh | Submit a card and vote. Paired players keep their hands on their phones. A solo keyboard player sees a hand on the console. |
| Neon Reflex | Respond to the target on a four-button reaction board. Watch for decoys. |
| PinWorld | Place a pin on the shared map. See guesses and the destination on a relief map at reveal. |

## Rendering

The camera follows the first player in chase games. Arena games use 3D geometry and orthographic projection to keep the original gameplay plane, collision coordinates and screen input aligned. Party games retain text and menus in the interface with interactive 3D props. The controller entry point loads separately from the TV renderer.

- `src/shared/threeEngine.ts` sets up the perspective scenes, procedural PBR maps, environment reflections, lighting and post-processing. `src/shared/course.ts` batches repeating scenery and reuses particle buffers.
- `src/shared/arena/` contains the arena renderer, scenery, character rigs and party boards. `src/games/` owns rules, scoring and the per-game connection to the renderer.
- Hardware rendering uses dynamic shadows and filtered environment reflections. Resolution scales with frame times and has a pixel budget. Software rendering reduces resolution and disables expensive passes. WebGL 2 is recommended. The 17 upgraded canvas and interface games retain their previous rendering paths if WebGL 2 is unavailable. The eight perspective games require WebGL 2.
- The target is 60 FPS on capable hardware. Measure on target devices with a full player roster, especially at high TV resolutions. Software-rendered browser checks do not measure target GPU performance.

## Verification

Build and start the server first. Install a Playwright browser with `npx playwright install chromium` if Chromium is unavailable. Set `CHROMIUM` to use another executable or `ARCADE_URL` to test a different server. On CPU-only runners, use `SOFTWARE_GL=1 npm test`.

```sh
npm run lint
npm test
npm run test:pairing
npm run test:finish
```

The live test opens the lobby, joins two independent touch clients, checks phase changes, WebGL frames, keyboard input and teardown in every game, and checks distinct kick events in Goal Rush. The pairing test decodes the rendered QR and plays a turn with the built-in pad after kickoff. The completion test advances the browser clock at 30 simulation steps per second with scripted inputs and bot fill. It skips GPU drawing and checks that each game reaches results with a human seat and finite scores. Run a subset with `npm test -- goal-rush kart-blitz` or `npm run test:finish -- castle-siege`.

## Assets

The new models, course layouts, surface maps and effects are procedural Three.js and Canvas work. Existing console covers remain in the project. The five new sound effects in `public/fx/` were generated with OpenAI Sound, then trimmed, faded and encoded as MP3. No third-party soundtrack is bundled with this upgrade.

Map outlines in `src/shared/land.json` come from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public-domain land data at 1:110 million, distributed by [world-atlas 2.0.2](https://github.com/topojson/world-atlas) and converted to equirectangular screen coordinates. See the [distribution notice](notices/world-atlas.txt).
