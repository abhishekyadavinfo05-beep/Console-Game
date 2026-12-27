# PlayCast

Play together on a single PC or TV. One browser runs a 3D game while up to eight people use their phones as controllers. Each room has its own four-digit code. The first connected phone can choose a game, start a round, pause and start a rematch.

## Play on Windows x64

1. Extract the entire portable ZIP. Keep the PC and phones on the same trusted Wi-Fi network.
2. Double-click **Start PlayCast.cmd**. Allow local connections on private networks if Windows prompts you. Keep the terminal open.
3. If the console does not open automatically, visit [the PC screen](http://localhost:3000/?mode=screen) in an up-to-date Chrome or Edge with hardware acceleration enabled.
4. Scan the QR code with each phone's camera. To enter a code manually, open **Connection help** on the console. Type the displayed controller address into the phone browser, then enter the room code.
5. Select a game on the PC or the first phone. Choose **How to play** on the PC for objectives and controls. The PC runs the match, so keep its tab visible.

If a phone cannot connect, check the **PC network** selector under **Connection help** when multiple adapters are available. Choose the PC's Wi-Fi address. A phone cannot reach the PC using `localhost`. Guest Wi-Fi, device isolation, VPNs and a local firewall can prevent a connection. Use a trusted local network and keep the room server off the public internet.

In an authenticated cloud preview each device needs access through the same account. Use the Windows package or run the server on your PC to play with guests.

## Play from source

Use Node.js 24 and a WebGL 2 browser. The repository includes a Bun lockfile. Install with `bun install --frozen-lockfile` or use `npm install` with Node. The project bundles its own fonts, effects and models.

```sh
npm run build
npm start
```

To run from Windows PowerShell after installation and build, set `$env:NODE_ENV = "production"` and run `npx tsx server.ts`. For development use `npm run dev`. Express serves the PC, phone interface and WebSocket endpoint together on port 3000 by default. The `PORT` environment variable overrides the port. A static file server alone cannot host a room.

## Controllers and game rules

A solo PC gets a keyboard seat automatically. For a mixed party, select **Add keyboard player** before launch. The keyboard counts toward the eight seats. Use WASD or the arrow keys to move and **P** or **Esc** to pause. The first action below maps to Space and the second to Shift, except for numbered buttons. The phone settings menu allows a name change and vibration control. Haptics, full screen and screen wake locks depend on browser support.

| Game | Phone controls | Objective |
| --- | --- | --- |
| Apex GT | Left, right, Gas, Brake | Race two laps of a 1.20 km circuit. Brake before the bend and accelerate on exit. With AI enabled, up to four computer drivers fill out the grid. The first finish starts a 19-second countdown for the rest of the field. |
| Summit Rally | Left, right, Gas, Brake | Follow the mountain pass through 12 gates on gravel. A missed gate costs two seconds and hitting the edge adds one. Each driver has a separate run and the lowest adjusted time wins. |
| Slipstream | Left, right, Turbo, Brake | Accelerate automatically. Steer across blue strips and spend 48% charge per boost. Finish three laps first. A solo driver gets a chase camera with motion enabled. Groups share a circuit view. |
| Ironwake | Stick, Strike, Guard | Approach a rival, then strike the nearest fighter. A guard timed just before impact parries. Five knockouts win. |
| Templebound | Left, right, Jump | Double jump, recover seven keys across three ruins and bring a teammate or yourself to each chest. Each safe landing creates a checkpoint. |
| Stack House | Patty, Cheese, Lettuce, Tomato or keys 1–4 | Build your order in sequence. Add a patty on green. Complete six orders per seat as a team within 90 seconds. |
| Rally Bots | Left, right, Swing, Smash | Line up with the yellow target, aim across court and time a return. First side to seven points wins. An odd number of humans gets a computer teammate or opponent. |
| Flux Grid | Stick, clockwise, counterclockwise | Connect the blue source to the amber outlet. Rotate straight and bent sections and follow the powered path through four boards. |
| Tideguard | Stick, Sail, Set base | Select a target and dispatch half the ships in the home port. Switch to a friendly base to change the launch point. Score by port count, then fleet size. |
| Hocus Focus | A, B, C, D or keys 1–4 | Follow the owl through seven shuffles. Lock a private guess when prompted. A correct answer earns one point. |

**Driving controls** for Apex GT and Summit Rally use W or ↑ for Gas, S or ↓ for Brake and A/D or ←/→ for steering. Hold Gas while steering on the phone. Steering assistance follows the direction of the road. Speed, surface, gradient and braking affect how far the car slides. Every player has a chase view on the shared screen. One or two drivers also get a map. Turn off AI to practice solo in Apex GT.

Racing, combat and strategy can fill out small parties with computer rivals. Turn off optional rivals in **Settings**. The console keeps the top ten human results per game in that browser's local storage. There are no global accounts or online rankings.

## What happens if someone drops out?

- A round locks in the current roster. Late arrivals can play in the next round.
- A lost controller clears input and pauses active play. Reconnect using the same tab to reclaim the seat. The party leader can resume, or the PC can restart with the connected players.
- If the leader leaves, the next connected phone becomes leader. A momentary loss of the PC connection preserves the match in the open page. Reloading that page discards the simulation. Rooms are held in server memory.
- The phone sends directional state and button presses. The PC simulates the match at a fixed 60 Hz and publishes scores. The room server forwards each personal prompt only to its owner.

## Graphics

The game scenes use Three.js with local glTF assets, skeletal animation where applicable, procedural 1024-pixel material maps, image-based lighting, environment reflections, directional shadow maps and instanced particles. Apex GT and Summit Rally use HDR panoramas and photographed road materials. The two racing covers come from their 3D scenes. The other eight games have stylized scenes and illustrated covers.

**Auto** adjusts render scale for frame time and reduces work on software renderers. **Performance** lowers the resolution budget and disables antialiasing and shadow maps. **High** uses 2048-pixel shadow maps and a larger hardware rendering budget. For three or more simultaneous driving views, contact shadows replace the moving directional shadow maps and a lower detail car is used. Camera motion can be disabled. A 60 Hz simulation is independent of displayed FPS, which depends on the device.

## Verification

From the project root run `npm run lint`, `npm run build` and `npm run test:rules`. Start the production server in a separate terminal before the remaining tests. Set `ARCADE_URL` to target a different origin. For the browser tests install Chromium with `npx playwright install chromium` or set `CHROMIUM` to an installed executable.

| Command | Coverage |
| --- | --- |
| `npm run test:rules` | Inputs and win conditions across all ten games. The racing tests drive both routes, check braking and compare controlled runs with throttle alone. The other tests substitute mesh loading and observe the game state and HUD. |
| `npm run test:rooms` | Eight controllers, full room, leader changes, private prompts, input routing, rejoining and screen recovery. |
| `npm run test:interface` | Responsive screen widths, navigation, search, pairing help, settings persistence, keyboard seats and fullscreen. |
| `npm run test:phones` | Decodes the rendered QR, pairs a second phone by code, checks search, uses simultaneous touches, cancels input and checks both orientations. Skips screen draws during this network test. |
| `npm test` | Launches each game in Chromium, renders two real WebGL samples per game, checks brightness and contrast, pauses and returns. |
| `HIGH=1 CAPTURES=./captures npm run test:finish` | Renders the samples with shadows, accelerates intervening simulation time, and verifies results and return to lobby. |
| `PARTY=1 npm test` | Launches the scenes with eight network seats. |
| `PARTY=pair node tests/visual.mjs apex summit` | Tests split-screen views as one player brakes and the other accelerates. |

The automated checks use software WebGL in headless Chromium. They cannot certify a hardware frame rate or replace playtesting with physical phones. To build a portable release, run `node scripts/portable.mjs path/to/node.exe path/to/NODE-LICENSE.txt path/to/empty-directory` after the production build. Supply a matching official Windows x64 Node distribution and license.

See [reference study and assets](docs/REFERENCES.md) for game design decisions, model provenance and licenses. The preceding 33-game source is preserved at [aab6556](https://github.com/abhishekyadavinfo05-beep/Console-Game/tree/aab655652ebb260c888c95ecbe4fc64258bc4394).
