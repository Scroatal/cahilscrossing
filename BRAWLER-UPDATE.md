# Fishing brawler 0.4.0

Implemented and validated on 2026-09-06. Default multiplayer room: `flesh`.

## Play changes

- F slaps and Space punches. Three successful hits within the combo window deliver a stronger finisher. Holding a fish adds extra force to ordinary hits.
- C barges up to three nearby anglers in front of you, with a two-second cooldown.
- E snatches a nearby angler's held fish when you face them with free hands and no fishing line out. The actual catch changes owners once; its value is preserved. E still banks your own haul at an esky and collects loose fish.
- G throws your held catch. Swept physics checks detect impacts along its path; a hit knocks the victim back and can spill their catch. Thrown fish remain recoverable.
- Short stuns, collision-aware knockback, comic impact words, camera feedback and sound accompany hits. NPCs can retaliate and try to steal nearby catches. Banked beer is preserved.
- Hooked fish land only while the angler stands at the bank or causeway edge. NPCs return to that edge to reel in and move 20% slower than before. Human walking speed is unchanged.

## NPC option

The lobby checkbox chooses whether NPC fishermen appear when creating a room. Joining an existing room uses its current setting. The first human is the room host and can change the option in the pause menu during play. Host control transfers when that player leaves.

Switching fishermen off removes their actors and held fish, while preserving human players, their catches and banked scores. Switching them on restores the configured count (six by default). Crocodiles, traffic and tourists remain active either way.

## Verification

- All 105 automated tests passed. Coverage includes bank-edge landing, slower NPC movement and natural captures, melee targeting/cooldowns/combos, fish ownership during theft, swept thrown-fish collisions, protected players, movement collisions, host-only room settings and host handover.
- Production build passed. The existing JavaScript chunk-size advisory remains.
- Local and public health endpoints reported version 0.4.0.
- Eight WebSocket clients connected through the public Cloudflare tunnel for 12.01 seconds with six NPC anglers. All clients saw the same fourteen actors and finite world state. The test received 1,435 snapshots, at least 179 per client, with a minimum observed arrival rate of 14.97 Hz. Mean snapshot size was 20,275 bytes; total snapshot traffic was 28,413 KiB.
- The public browser rendered the game and brawler controls. Creating a room with NPCs off showed one human and no locals; enabling the host's pause-menu checkbox changed the live HUD to one human and six locals, with fishing activity continuing.

The network clients ran on the hosting workstation through the public route. This is protocol and tunnel evidence, not a measurement from friends' devices or eight rendered browsers. Combat outcomes were checked by automated simulation tests; the browser check covered the rendered controls and live NPC switching. The game remains a session-only party sandbox, with no saved progression or round-end winner screen. Restarting the temporary public tunnel changes its address and resets rooms.
