# Cahills Crossing: Just One More Cast

Design notes updated 2026-09-05. A first playable prototype now exists in this workspace. This document preserves the broader design; see README.md for exactly what is implemented and VALIDATION.md for test evidence. Detailed trolling tools and large-party features below remain proposals unless listed as implemented in README.md.

## Direction agreed with the user

A Three.js fishing satire inspired by Cahills Crossing in Australia's Northern Territory. Recognisable river-crossing scenery, realistic-looking water, physical fishing, giant crocodile attacks, jump scares, passing cars, fish traded for VB beer, and aimed/timed punch or double-plugga thong counters.

The user wants competitive multiplayer with substantial trolling, including deliberately attracting crocodiles towards friends and dragging hooked fish towards them. Four players is not the product ceiling. The long-term direction is a large party game.

Working title and all detailed mechanics below are proposals, open to playtesting.

## Core competitive loop

Cast, hook, fight and steer a fish; bring it ashore; physically secure it in an esky; trade it for beer and upgrades. Opponents can redirect danger, interfere with landing and steal unsecured catches. Fish remain valuable as both score and potential distractions.

Rounds follow an escalating tide: quiet fishing gives way to better catches, stronger currents, crowded fishing spots and more crocodile activity. Players decide whether to bank their catch or risk another cast. A shared river supports temporary alliances, rescues, betrayals and individual scores.

## Signature interaction: bring your own crocodile

1. Hook a fish and keep it fighting near the surface.
2. Move along the bank and change rod direction to pull it towards another player's fishing spot. The fish travels through the world under line tension; it does not teleport to a selected opponent.
3. Crocodiles investigate the fish's struggle, splashes and proximity. A stalking wake shows that the bait is working.
4. Guide the chase across an opponent's landing route or towards their bank position, then attempt to save the fish or abandon it.
5. The target can move, throw a distraction fish, counter a lunge or interfere with the instigator's line. Reversals are part of the joke.

Crocodiles primarily pursue food. Attacks on players arise from the resulting close encounter and aggression state; proximity to a fish does not guarantee an immediate unavoidable attack. Fish strength, current, rod reach, line length and obstacles constrain steering. Keeping the fish splashing increases attraction but risks line breakage and losing the catch.

## Proposed trolling toolkit

| Interaction | Mischief | Counter or cost |
| --- | --- | --- |
| Chum toss | Throw fish scraps near a friend's position to draw crocs into the area. | Visible splash and smell-cloud cue; move away or throw a stronger distraction. Bait is limited and attraction is capped. |
| Fish delivery | Drag a hooked fish past a rival, or throw a landed fish near their feet. | They can grab the fish, bank it or throw it back. You risk giving away score. |
| Hot barra | Pass a noisy trophy fish between players while a croc pursues its current location. | Catch it for its value, throw it on or secure it in an esky. The original prankster can receive it back. |
| Line interference | Snag an exposed line with an aimed cast and redirect the struggle. | Both players feel tension; either can release or cut loose quickly. Avoid indefinite entanglement. |
| Esky raid | Steal a loose fish while its owner is fighting a croc. | The owner can intercept it. Banked score stays secured. |
| Flying plugga | Throw a thong at a friend for a brief aim jolt or splash that gives away their position. | Dodge or catch it; the thrower temporarily loses that defensive tool. |
| Rescue or robbery | Help pull a mate away from danger, then grab their unattended trophy fish. | The rescued player can immediately chase or retaliate. |

Prefer interactions built from shared objects, forces and crocodile perception. A prank should be visible to nearby players and have a chance of backfiring. Avoid instant remote target selection, guaranteed croc hits or long control lockouts.

## Large-party direction

- Do not hard-code four-player assumptions into lobbies, scoring, teams, spawn selection or world systems.
- Proposed first party playtest target: 8-16 players. Prove the central interaction with two clients first, then expand the same systems. These are test stages, not shipped capacity claims.
- Treat 32+ players as a later load-test target. The eventual supported count depends on measured server, browser and network performance; unlimited players is not a promise.
- Keep one recognisable crossing as the social centre, with several fishing pockets, bank routes and landing spots to spread activity.
- Allow configurable room limits and modes: free-for-all beer race, teams, and casual chaos with quick respawns.
- The server decides catches, line ownership, item transfers, crocodile targeting, attack outcomes and scoring. Clients render local water detail and receive relevant nearby gameplay updates.
- Budget crocodile encounters per area and give victims a brief recovery window after a hit. More players should increase opportunities for mischief without making repeated unavoidable attacks the dominant strategy.
- Save line crossing, many interacting ropes and vehicle collisions for explicit performance tests. Decorative water ripples need not be synchronised as individual physics objects.

## First playable scope

One recognisable crossing section, physical casting/reeling and lateral fish steering, barramundi and mullet, one crocodile chase/lunge/counter cycle, moving traffic, an esky, fish-for-beer scoring, multiplayer and two trolling actions: fish steering and distraction throws.

The defining playtest: player A guides a struggling fish towards B; a croc follows; B successfully redirects the danger or counters it; both clients agree on the fish, attack and score outcomes. The interaction must also be enjoyable when B spots the prank early and turns it back on A.

After this works, test an 8-16 player room and only then add more trolling tools. Watch how often victims can respond, how often players retain control, whether the instigator risks losing something, and whether fishing still wins rounds.

## Technical and setting references

- Water candidate: https://github.com/jeantimex/threejs-water — pool-oriented GPU wave simulation and optics; needs evaluation and adaptation for a muddy flowing river. Retain required MIT notices if reused.
- Physics candidate: https://rapier.rs/docs/ — rigid bodies and joints, supplemented with custom fishing tension, current and buoyancy forces.
- Setting: https://kakadu.gov.au/things-do/activities/croc-spotting/cahills-crossing-croc-spotting/ — causeway, tidal fish movement, crocodiles, vegetation and viewing areas. Multiple reference angles are needed for a faithful scene.
- Tone reference: https://store.steampowered.com/app/4001890/How_to_Fish/ — absurd physical fishing with friends. Our signature is steering a fish-and-croc chase through other players.

Humour targets fictional overconfidence, fishing rivalry and 4WD antics. Match the real geography while clearly separating exaggerated game encounters from real-world behaviour.
