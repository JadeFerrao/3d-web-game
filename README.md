# Skyhook — Borrowed Sky

A desktop WebGL 2 superhero adventure built with Three.js, Rapier and TypeScript. The city is 9 km across. The center stays loaded while the surrounding blocks stream in as Kai moves. Each in-game day lasts eight minutes.

## Play locally

Run `npm ci` on a fresh checkout, then `npm run dev`. Open the local address printed by Vite. Select **Play music** if the browser blocks the opening anthem. **Play story** and **Free roam** both stop the anthem. Click the game to capture the mouse, or hold the right mouse button and drag to look around.

**Play story** resumes the most recent campaign scene on this browser and origin. The save key is `skyhook.story.v1`. A timeout restarts the current scene. At zero health, press Enter or click **Respawn**. Free roam uses the last safe landing in the current session. Reaching the city boundary stops outward movement and keeps mission progress.

## Free roam

Choose **Heroes** to deploy or change characters. During free roam, press Esc and open Heroes to change in place. Each hero has a primary attack on **F**, **left click** or **J**. In story mode those inputs return to Kai’s web controls. Only Kai can attach webs, catch helicopters, climb walls, use the wingsuit and call Voltra.

| Hero | Primary attack | Movement and equipment |
| --- | --- | --- |
| Iron Man | Repulsor | Hold Space to ascend, release to hover, Ctrl to descend and Shift to boost |
| Hulk | Ground smash | Space to leap. Smash in midair to dive and send nearby cars flying on landing |
| Captain America | Throw a returning shield | Enhanced jump, sprint and resistance to attacks and vehicle impacts |
| Black Widow | Widow’s Bite stuns officers | Ctrl to dodge in the direction of movement |

Iron Man and Hulk can lift and throw nearby vehicles with G or smash them with X. All four can talk to residents with T.

The mission list contains ten chapters. After either ending, **Reset story** opens a confirmation. Confirming clears the campaign score, ending and checkpoint, locks chapters 2–10 and starts Late Shift. **Free roam** remains available independently.

Start near Midtown High School and Riverside Park. The minimap marks schools with S, hospitals with + and banks with $. The central district has custom building exteriors, station platforms, public gardens and school buses.

## Skyhook controls

| Input | Action |
| --- | --- |
| WASD or arrows | Move, steer or pump a swing |
| F or left mouse | Hold to swing. Aim at an upper window before attaching for a high pull. Release to carry momentum |
| Shift | Run, reel the line or climb faster |
| Space | Jump, kick off a wall, or launch from a loaded line. Hold during descent for the wingsuit |
| Ctrl | Dive. A hard impact costs health |
| W against a building | Climb. Use A and D to move sideways, S to descend and V to drop |
| Y | Catch or release a helicopter above you within 145 m |
| G / X | Lift and throw a vehicle / smash it. Aim at another car before throwing |
| J | Web shot. Aim at glass or use in combat |
| C | Call Voltra after Sparks. Seven seconds of charged webs, 24-second cooldown |
| N / B | Advance weather and time / toggle cinematic graphics |
| Esc / F3 | Pause / show diagnostics |

## Campaign

Mission prompts take priority over ordinary keyboard bindings. W reinforces the helicopter in Late Shift. Q dodges in Sparks and E webs Mirage, temporarily replacing those camera turns. Use the mouse to aim at the amber pulse. F fires blasts during Times Square Swarm, so use left mouse to swing. J targets the fight in Heavy Money, The Mask Slips and Borrowed Sky. C now calls Voltra, V drops from walls, and R lifts rubble in Just Kai.

Hold M to brake the train. In High Water, stand on the south side of the bus and hold M. Tension takes time to build. Pull the bus seven metres toward safety. Releasing the line lets the current drag it back under Crossrail. Press H before using J against Dreadweight. In Borrowed Sky, break the shield, climb the spire and fight on the roof. The base, climb, and summit have separate checkpoints. Space or Enter skips dialogue. Choose 1 to save the cure or 2 to destroy the archive.

## Graphics and 3D assets

Both modes use local HDR lighting and scanned road materials. Press **B** during play to load cinematic mode with half-resolution ambient occlusion, bloom and SMAA edge smoothing. Press **B** again for standard mode. Standard mode starts by default and is available on devices without floating-point render targets. Use **F3** to compare frame times.

Run `npm run asset:optimize -- input.glb output.glb` to compress a self-contained GLB with glTF Transform and Meshoptimizer. This works without Blender. The command checks that the output decodes and refuses to replace existing files. Mesh quantization can change fine detail, so review the result before publishing. The asset loader supports Meshopt. The production build includes only media selected in `vite.config.ts`.

Run `npm run test:graphics -- http://127.0.0.1:5173/` with the local server address to check the material downloads, graphics toggle, resize and rainy weather in Playwright Chromium.

## Authoring and checks

- Edit chapter prompts, starting positions, targets, timers and goals in [missions.json](src/campaign/missions.json). Entries use campaign order.
- Edit [dialogue.json](src/campaign/dialogue.json) and [residents.json](src/campaign/residents.json). Each line pairs a speaker with fewer than 15 words. Mid-fight captions play during the action.
- Re-render changed voice lines with `python scripts/voices.py MODEL.onnx VOICES.bin`. To render only the first Kai reply, append `0-intro-1`. Append `city` for residents. The browser uses bundled audio. See [credits](CREDITS.md).
- Mission rules are in [MissionSystem.ts](src/ui/MissionSystem.ts), scenery in [Incidents.ts](src/campaign/Incidents.ts) and [Locations.ts](src/campaign/Locations.ts), and cinematics in [Story.ts](src/ui/Story.ts).
- Run `npm test` for simulations and `npm run build` for production. With Vite running and Playwright Chromium installed, use `npm run test:browser -- http://127.0.0.1:5173/` with the actual server port. Screenshots go to `screenshots/skyhook`.

Run `node scripts/roster.mjs http://localhost:5173/` against the local game to check all four attacks, the free-roam menu, and the confirmed story reset in a separate browser profile.
