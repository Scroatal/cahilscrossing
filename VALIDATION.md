# Expanded prototype validation

Updated 2026-09-05. This is a local development build, not an internet deployment. The earlier first-playable record is retained below for history.

## Clouds and river reflections

- Added a drifting shaded cloud layer and high wisps using one sky mesh and a local 512 px noise texture. High/medium/low use four/three/two texture reads. The faint built-in Sky cloud noise is disabled to avoid duplicating the work. These are procedural shaded sky clouds, not a volumetric weather simulation.
- Live planar reflections now retain sky colour, use a small roughness filter and become stronger at shallow viewing angles. The river remains fully opaque and depth-writing. Looking down at nearby water was visibly checked: brown silt obscures the riverbed and submerged animals.
- Initial environment lighting/reflections on vehicles and gear include clouds. That environment map is baked once; the river reflects moving clouds every rendered frame. Cloud visibility follows underwater state, and the water shader's camera position remains current even when its reflection callback skips a below-surface view.
- Browser checks passed for first and third person, looking upward and across/down at the river, and switching through medium to low quality. Clouds, bank vegetation and vehicles visibly reflect in the water. No browser console errors were returned after the completed reload.
- Single live workstation samples with one human and six NPCs: high first person **55 FPS / 424 calls**, high third person **52 FPS / 588 calls**, low first person **57 FPS / 274 calls**. The preceding water-only high sample was 56 FPS / 433 calls. Scene activity and camera framing varied; these are smoke observations, not a controlled performance benchmark.
- Existing automated gameplay/network suite: **87/87 passed** (`.runtime/cloud-update-tests.log`). Production game and fleet build passed with the new cloud module (`.runtime/cloud-update-build.log`): approximately 109 kB game JavaScript plus 616 kB shared Three.js/models. The existing non-blocking chunk-size advisory remains.

## Final fleet, competition and scenery integration

- Full automated suite: **87/87 passed**, zero failures. This includes twenty vehicle families plus the bus fitting measured renderer/physics bounds, rolling wheels, queueing behind a stopped bus, all-catalog traffic rotation, NPC genuine fishing/banking, panic/loot races and boulder routing.
- All 24 rocks have exact shared convex render/physics hulls. Checks cover physical fish and spear contact, swimming crocodile avoidance, and swept full-hull leap/grab/drag paths near both the rock row and bank boulders. Both road lanes remain traversable.
- Tourist extraction starts from the actual head position for modern Ranger/HiLux cabins, boxy Prado and buses, in both traffic directions. Full extraction/drag/submersion and roof-clear physical loot trajectories pass.
- Final network smoke: **16 human WebSocket clients + 6 NPCs**, 12 seconds, 2,928 snapshots, minimum 183 snapshots/client, minimum observed 15.16 snapshots/second, maximum clock drift 0.0971 seconds. All 22 actors remained visible in snapshots and finite; all six NPCs actually fished (nine casts). Mean snapshot size was 26,112 bytes. This is a short local network/server smoke, not a sustained internet capacity or browser-rendering benchmark.
- Production build passes for the game and the separate `/fleet.html` viewer, with third-party licence notices. Output includes approximately 616 kB shared Three.js/model code, 102 kB game code and 23 kB viewer code. The existing non-blocking >500 kB chunk advisory remains.
- Final browser session visibly rendered muddy ground, richer vegetation, the left-side rock barrier, murky water, bus traffic and six LOCAL anglers. Real NPC catches, esky trades, varied activity/emotes, croc grabs and NPC respawns occurred naturally. After five minutes all six locals had banked scores.
- Exaggerated overhead charging was visibly checked in first and third person using real mouse input. Client lifecycle history recorded repeated actual grab → drag → submerge → respawn with finite positions in the final room.
- The fleet viewer was exercised through the twenty family selections and bus; Ranger, bus and Patrol visuals were inspected directly. No browser console errors were recorded after the final source reload (04:20 UTC onward). Earlier errors retained in the browser log came from intermediate hot reloads and are not current-build errors.
- A final reflection-only optimization omits distant small character/gear reflections while retaining the main-view actors, close casts, crocs and traffic. Focused checks passed for distance thresholds and restoring exact visibility even if reflection rendering throws. The production build was repeated successfully after this change. The final in-app first-person sample with one human and six NPCs reported **54 FPS and 432 render calls**, with a bus and ute visible on the causeway; no console errors appeared after the 04:29 UTC reload. This is a single live workstation sample, not a guaranteed frame rate or controlled before/after benchmark.

Evidence logs: `.runtime/final-tests.log` and `.runtime/final-load.log`. Source research, ranking scope and vehicle inspiration links are in `VEHICLE-RESEARCH.md`. The twenty entries are a filtered full-2025 ranking of ute/off-road wagon model families, including 4x2 variants where applicable; they are not twenty exact CAD replicas.

## Earlier gameplay browser evidence from this update

- Brown opaque river water hides cruising crocodile bodies. Revised models, scale detail and textured ground render in the in-app browser.
- Normal mouse/keyboard gameplay cast, hooked and landed a barramundi. R moved its 6 VB into an unbanked haul and displayed the next-catch x1.5 bonus; E banked the haul.
- The esky shop spent 4 of those earned VB on one spear. Equipping it in third person and throwing produced a moving authoritative projectile, consumed the ammunition and started the six-second cooldown. The remaining balance was 2 VB.
- First- and third-person cameras were visibly checked. The third-person avatar and revised 4WDs render correctly; rolling-wheel direction/contact was also checked by the model harness.
- Actual player capture, drag, submersion and respawn were observed, including screenshots of the drag and underwater camera. Read-only client phase history confirmed physical movement from the bank into the river, below-surface depth and return to the bank. Banked VB survived repeated captures.
- Tourist encounter messages and the resulting physical loot were observed in the live room. Tourist sequence geometry, loot collection, expiry and high-tide frequency were checked in simulation.
- The current visible browser sample ran at approximately 60 FPS in third person with 231 render calls. There were no browser console errors after the completed geometry-batching correction. This is a single workstation/viewport sample, not a cross-hardware benchmark.
- A rapid-input issue found during playtesting was corrected: holding the mouse immediately after releasing a cast now transitions into reeling instead of accidentally charging a second cast while waiting for the server snapshot.

## Checks before the final scenery/competition extension

58 automated checks passed across simulation, collision/lifecycle, risk rewards, inventory/spear physics, tourist events, movement prediction, trolling and real WebSocket behavior. A subsequent model-based lane check was added to keep the wider 4WDs apart on the road.

The sixteen-human-client network smoke passed for 4.01 seconds: 976 snapshots, at least 61 per client, all sixteen humans visible, finite world values and maximum simulation-clock drift 0.0287 seconds. The expanded NPC competition is being validated separately and must not be inferred from this earlier smoke result.

Production builds passed with bundled third-party licence notices. The most recent confirmed bundle before the final scenery/competition changes was approximately 679 kB JavaScript / 183 kB gzip, with the existing non-blocking large-chunk advisory.

## Implementation boundaries

Crocodiles use server-controlled kinematic paths with conservative full-hull terrain clearance; fish, loot and spears use Rapier dynamic bodies. Capture is a constrained gameplay animation, not a ragdoll simulation. Art remains procedural prototype art rather than a surveyed or photorealistic reconstruction. Multiplayer is local/LAN; public hosting, a second physical device and large internet parties have not been validated.

---
# First playable validation

Recorded 2026-09-05 on the local Windows workstation. This records a local prototype build and test session, not an internet deployment.

## Automated checks

- `npm test`: 22 tests passed (11 simulation, 6 live multiplayer, 5 trolling scenarios).
- `npm run build`: production browser bundle built successfully, including `dist/THIRD-PARTY-NOTICES.txt`. Vite reports a non-blocking >500 kB chunk advisory; final JavaScript is approximately 611 kB / 160 kB gzip.
- Node syntax checks passed for the client, renderer, models, water and development launcher. PowerShell parsing passed for the start launcher.
- Sixteen-client local WebSocket smoke after the clock correction: 976 snapshots over 4.01 seconds, at least 61 per client, all 16 players visible to every client, finite world values, maximum simulation/wall-clock drift 0.0195 seconds. This is a short server/network smoke test, not a sustained capacity benchmark.
- Dedicated two-second clock regression passed: 0.0079 and 0.0129 seconds drift in two checks. Physics remains fixed at 30 Hz; snapshots target 15 Hz with bounded catch-up.

## Browser observations

The Codex in-app browser visibly rendered the lobby and first-person scene: reflective river, causeway, vegetation, crocs, fishing equipment and passing vehicles. No JavaScript errors were returned by the browser console error check.

Two actual browser tabs joined the same party as Scott and Dave; the first player's HUD showed 2/16 anglers and the other player's character/name appeared across the river. The temporary second tab was closed after the test.

Using normal mouse and keyboard inputs, the first player cast, hooked and landed a barramundi, used the visible esky prompt, and banked 6 VB. The scoreboard showed the same six tinnies. Q consumed a bait charge and produced the chum event; crocodiles moved towards the distraction. Crocodile leap/damage feedback was observed. Successful timed counters and escapes were verified in deterministic simulation tests; a successful manual browser counter was not completed during this session.

Mouse capture and the alternative right-drag look mode were exercised. A single visible browser sample reported approximately 60 FPS at the current viewport/high setting; this is not a hardware compatibility or multiplayer rendering benchmark. Synthesised audio is implemented, but listening quality was not evaluated.

## Issues found and corrected

- Fish could collide with the bank indefinitely: added a physical lift near shore so reeling can land them.
- Oversized scenery ridges blocked the crossing: moved them outside the river corridor, reduced lighting and corrected mirrored west-bank triangle winding.
- Rendered causeway height differed from its physics surface: aligned the crossing surface and added visual approaches.
- Several crocs could attack one player at once: introduced one encounter per player, attack spacing, introductory protection and a short first-catch banking window. Friends can still use chum to provoke the introduction-protected player.
- Windows timer granularity slowed the fixed-step simulation: replaced callback-count timekeeping with a monotonic elapsed-time accumulator. Regression/load checks now cover drift.

## Host state and limits

The development host was left running with the final server code. `/api/health` returned healthy through localhost and the workstation's LAN address. The lobby was visibly opened at `http://localhost:5173/?room=cahills` and retained as the user-facing browser tab.

Default room capacity is 16 and can be configured higher. A second physical device, internet latency, a public host, 16 simultaneously rendered browsers and 32+ players were not validated. No firewall/router changes or public deployment were performed.

The scenery and animal models are procedural prototype art inspired by the crossing, not an exact surveyed recreation. The requested water repository contributes the adapted wave solver; its complete pool renderer/refraction/caustics are not included. See THIRD-PARTY-NOTICES.md for exact boundaries.

The current game is a continuous competitive sandbox with repeating tide cycles and session-only scores. Larger modes, teams, voice chat, saved progression, full rope tangling, throwable thongs and end-of-round results remain future work.
