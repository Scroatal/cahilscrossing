# Cahills Crossing: Just One More Cast

A playable desktop browser prototype of the Top End fishing party concept. Built with Three.js, Rapier 3D and an authoritative Node/WebSocket game server. Development snapshot: 2026-09-06, version 0.4.0.

![Original Blender character, fish, crocodile and equipment models](art/previews/blender-asset-showcase.png)

This repository contains the game source and editable art. Run it locally using the instructions below, or use the public playtest launcher to share a temporary HTTPS link from your own PC. No dedicated hosted game service is provided by this repository.

## Fishing brawler

The default party code is **flesh**. Fishing now requires standing right at the bank or crossing edge to land a hooked fish. NPC fishermen move 20% slower and return to the edge to reel in, where crocodiles can catch them.

- **F** slaps; **Space** punches. Chain three hits quickly for a stronger finisher. Swinging while carrying a fish gives it extra wallop.
- **C** barges up to three nearby people in front of you, with a two-second cooldown.
- **E** snatches a fish from a nearby angler you are facing when your hands and line are free. It still picks up dropped fish and banks your own catch near an esky.
- **G** throws your held fish as a physical projectile. It can knock someone backwards and make them drop their catch; recover the fish afterwards.
- Hits produce knockback, brief stuns, comic hit words and sound. NPCs can retaliate and nick nearby catches. Banked beer stays safe.

Choose **NPC fishermen** in the lobby when starting a room. The first human player is the room host and can also switch NPCs on or off in the pause menu without restarting the session. Guests see the room's actual setting; host control passes to another player when the host leaves. Crocodiles, traffic and tourists remain present with NPC fishermen off.

See [BRAWLER-UPDATE.md](BRAWLER-UPDATE.md) for validation and gameplay boundaries.

## Blender assets

The game now loads **40 original Blender exports containing 87 animation clips**: three characters, five fish, three saltwater crocodile variants, three rods, fifteen equipment models, six vegetation models and five scenery sections. These are stylised game assets with editable source files, rather than scanned production artwork or surveyed terrain.

- Inspect every model and animation at <http://localhost:5173/assets.html>.
- Full inventory, including the parts inside each scenery export: [ASSET-PLAN.md](ASSET-PLAN.md).
- Build and test evidence: [ASSET-VALIDATION.md](ASSET-VALIDATION.md).
- Blender source files: `art/blender/`; game exports: `public/assets/blender/`.
- Rebuild with `./Build-Assets.ps1`. It uses the installed Blender 5.1.2 and checks the resulting rigs.

The esky supply points now have counters, canopy roofs, shelves and rod racks. B opens the shop nearby. Creek Spin is included; Barra Baitcaster costs 10 VB and Heavy Estuary costs 14 VB. Purchased rods can be re-equipped in the inventory. Rod styles share fishing strength and last for the current river session. Barramundi, mullet, trophy barra, mangrove jack and threadfin salmon all spawn through normal casting.

The existing vehicle fleet, simulated water, cloud system and multiplayer mechanics are retained. Blender actors use independent cloned skeletons; the original procedural models provide a fallback if an asset cannot load. First load fetches about 21 MiB of GLBs, which the browser can subsequently cache.

## Start

Requires Node.js 22.12 or newer.

```powershell
npm ci
npm run dev
```

Open <http://localhost:5173>. Alternatively run `./Start-Fishing.ps1`. Enter a name and party code, then **Wet a line**. A new code creates a new room; an existing code joins that room.

Keep the terminal running. Ctrl+C stops both the web and game servers. If Codex has already started the background host, `./Stop-Fishing.ps1` stops that recorded project host before a fresh launch. Ports are 5173 (web) and 8787 (game backend). The web server proxies the game connection, so players only need the web address.

## Public playtest from a Windows PC

Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and make sure `cloudflared` is on PATH. Then run:

```powershell
./Start-Public-Fishing.ps1
```

The launcher builds the game and starts a separate background host on `127.0.0.1:8788`, with a temporary Cloudflare Quick Tunnel. The HTTPS share URL appears in `.runtime/public-host.json` and `.runtime/public-host.log` after the tunnel starts. The default share URL selects the `flesh` room. This playtest starts with **one room, eight human slots and six AI anglers**; all players should use the same share link. The normal local game still defaults to sixteen human slots. Higher settings are available with `-MaxPlayers` and `-MaxRooms`, but require testing against the host's upload bandwidth and CPU capacity.

Keep the PC awake and connected to the internet. The host does not start automatically after a reboot. To take it offline:

```powershell
./Stop-Public-Fishing.ps1
```

Restarting the tunnel generates a new address. Scores and rooms are session-only. Quick Tunnels are temporary testing services without an uptime guarantee; use a named tunnel and your own domain for a stable address. This launcher uses its own empty tunnel configuration and changes no existing named tunnels, DNS, router forwarding or firewall rules. The tunnel publishes only the built files in `dist/`, `/ws` and `/api/health`; the development server and project source directories are not served.

`npm run host` runs just the built game and backend on loopback port 8788, without starting a tunnel. `PORT`, `MAX_PLAYERS`, `MAX_ROOMS` and `NPC_ANGLERS` configure that host. Stop it before rebuilding its `dist/` files.

An optional final argument sends the load smoke through an existing public host. Run this on an otherwise empty test room, using that host's configured player and NPC counts:

```powershell
npm run load-test -- 8 12 6 "https://your-playtest-host.example/?room=flesh"
```

See [PUBLIC-HOSTING.md](PUBLIC-HOSTING.md) for validation evidence and operating limits.

## Controls

| Control | Action |
| --- | --- |
| Click the river | Capture the mouse; Escape releases it |
| WASD / arrow keys | Move along the banks and causeway |
| Mouse | Look and steer the rod |
| Hold/release left mouse | Charge and cast when no line is out |
| Hold left mouse with a hooked fish | Reel; release to lower tension |
| Q | Throw chum towards your aim; bait regenerates |
| F | Aimed double-plugga slap; time it during the croc warning/lunge |
| Space | Punch; three timed hits produce a stronger finisher |
| C | Barge nearby anglers in front of you |
| G | Throw your held fish; hits knock rivals back and spill their catches |
| E | Bank your catch, pick up a loose fish, or snatch a nearby angler’s catch |
| R | Risk the held catch and build your unbanked haul for a larger next catch |
| V | Toggle first-person / third-person view |
| B | Open the shop near a green esky |
| I | Open your inventory |
| 1 / 2 | Equip rod / spear; hold/release left mouse to cast / throw |
| 3 / 4 / 5 | Use turbo thongs / power reel / croc repellent from your inventory |
| X | Cut your fishing line |
| Tab | Toggle the beer scoreboard |
| Escape / Menu | Controls, party link, mouse mode, leave |

If mouse capture is unavailable, use the menu's **Drag right mouse to look** option. Left mouse still casts/reels. The multiplayer world keeps running while menus are open.

## How to play

Look across the water and make a short first cast. After the bite, alternate holding the reel and releasing it before the tension bar reaches red. Move along the bank and turn the rod to drag your fish sideways. Stand right at the bank or crossing edge to land the fish; reeling from further inland will not put it in your hands. Take it to either green esky and press E to earn VB tinnies.

**Bank it or risk it:** press R with a landed fish to add its value to an unbanked haul and free your hands. The next fresh catch pays ×1.5, then ×2, ×2.5 and up to ×3. Press E at an esky to secure both the pot and your held catch. A broken/cut line, a crocodile stealing the next catch or a capture wipes the unbanked haul. Carrying a streak draws more croc attention. Banked VB stays safe. For example, two barramundi can pay 6 + 9 = 15 VB if you risk the first catch and successfully bank the second.

**Gear:** B opens the esky shop. A spear costs 4 VB (carry up to 3); turbo thongs and the power reel cost 6 each; repellent costs 8 (carry up to 2 of each boost). Number keys equip gear and activate boosts. Spear throws have a six-second cooldown and can briefly stun a mate and knock their catch loose. Tourists can spill power-up loot when crocs attack passing 4WDs; high tide increases the danger. Walk over a pickup to store it in your inventory, then activate it when needed. Full inventories leave the item available in the world.

Crocs investigate struggling fish, thrown fish and chum. Steering that food towards another player brings the chase towards them. They approach almost entirely below the opaque brown water. A short **Slap now** prompt appears as one emerges; aim at its snout and press F, or get out of its path. A mistimed counter can fail. Slapping a nearby player can make them drop their held fish. Pick up someone else's loose catch with E, or throw yours with G to distract the crocs.

Utes pass over the causeway. A croc that catches you grabs you, drags you into the river and pulls you below the surface. You respawn on the bank with a short protection window. Your current catch is lost; banked beer is secured. Movement and actions are disabled during capture. The five-minute tide cycle repeats; scores are cumulative during the room session. This version is a continuous party sandbox, without a round-end winner/reset screen or saved progression.

## Multiplayer testing

Two tabs on this PC: open the same URL and enter the same party code with different names.

Other computers on the same network: use the host computer's LAN address, for example `http://192.168.x.x:5173/?room=your-code`, and keep the host server running. The exact address is printed by Vite at startup. Each player needs to use the same host address and code. A copied localhost link only works on the host PC.

Rooms default to **16 players**. There is no four-player ceiling. For a different test capacity:

```powershell
./Start-Fishing.ps1 -MaxPlayers 32
```

Higher configured counts are test targets, not proven performance guarantees. The public launcher above supports temporary internet playtests; Steam integration and voice chat are not implemented. LAN access from another device can depend on the host's existing firewall configuration; no firewall or router rules are changed by this project.

Six local AI competitors can join each room without using human player slots; the lobby checkbox and room-host menu control whether they are present. They use the same casting, fish physics, tension, movement, banking and crocodile encounters as human anglers. They appear as LOCAL on the beer scoreboard. Set `NPC_ANGLERS=0` for the server default to be off; an explicit room-host choice can still enable six locals. Rooms are removed when their last human leaves.

## What's implemented

- Drifting sunlit cumulus clouds and high wisps, reflected live in the river. Softened reflections strengthen at shallow viewing angles; looking down stays silty brown and opaque so submerged crocs remain hidden. Cloud detail follows the existing quality setting.
- GPU interactive water ripples, moving tide and foam; clouds also contribute to the initial environment lighting/reflections on vehicles and equipment.
- Blender crossing scenery, tropical vegetation, eskies, fish, crocodiles, characters and fishing equipment, with procedural fallback models; the 4WD fleet and readable signs remain generated by the game.
- Rapier rigid bodies/collisions for fish and world objects, custom line forces, drag, buoyancy and casting trajectories.
- Casting, bites, tension, lateral steering, landing, throwing, loose-fish theft and beer trading.
- Nearly submerged croc approaches, sudden emergence, aimed/timed counters and a grab/drag/submerge/respawn sequence.
- Full-body terrain constraints for croc paths and matching causeway ramps in rendering and physics.
- Immediate local movement prediction using the server's acceleration and terrain rules, with authoritative correction.
- Tapered crocodile anatomy, procedural scale textures, articulated jaws, richer ground textures and foliage.
- Chum trolling and close-range slaps that dislodge another player's catch.
- Push-your-luck hauls, capped catch multipliers, risk-driven croc attention and secure esky cash-outs.
- Switchable first/third-person cameras, fast running and braking, and 0.6-second cast charging.
- Detailed 4WDs with distance-driven rolling wheels, tourist encounters and physical loot.
- VB-funded inventory, limited spear ammunition, physical spear throws and timed power-ups.
- Exaggerated backswing, overhead whip and follow-through casting in both camera modes, visible to other players.
- Twenty Australian best-selling ute/off-road 4WD model inspirations, plus a tourist bus, with distinct fascia, proportions and body styles. Four traffic actors cycle through the fleet; same-lane traffic brakes behind stopped tourists. See [research and sales scope](VEHICLE-RESEARCH.md) and inspect every model at `/fleet.html` or through the pause menu.
- Wet mud, bark and foliage detail, river-edge vegetation and a light atmospheric haze.
- Six AI anglers competing with real catches and banked scores, changing fishing spots, fleeing crocodiles, scrambling for dropped fish/gear and celebrating cash-outs, without occupying human room slots.
- A photograph-inspired rock barrier down one side of the crossing, broken whitewater, and solid bank boulders with matching visual/physics hulls.
- Shared rooms, server validation, cleanup, scoreboard, UI feedback and locally synthesised sound.

Production animal assets, surveyed terrain, full fluid dynamics, physical rope entanglement, throwable thongs, esky hijacking, teams, round-end progression and large public parties remain future work. Player movement and crocodile AI use game rules around physical bodies; capture is a constrained animation, not a complete ragdoll or hydrodynamic simulation.

## Water and scenery sources

The GPU wave update and disturbance profile are adapted from [jeantimex/threejs-water](https://github.com/jeantimex/threejs-water). The river combines these with the Three.js Water reflection renderer and procedural current normals. The source project's pool raytracing/refraction/caustics were not transplanted. Attribution and the retained MIT licence are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The setting follows [Parks Australia's Cahills Crossing reference](https://kakadu.gov.au/things-do/activities/croc-spotting/cahills-crossing-croc-spotting/) and official photographs. It is a stylised location-inspired prototype, not an exact surveyed reconstruction. No reference photographs are redistributed.

## Verification

```powershell
npm test
npm run load-test
npm run build
```

Unit and live WebSocket tests cover casting/catching/scoring, input validation, sideways steering, attraction towards another player, croc warning/counter/escape behavior, room isolation and disconnect cleanup. The load smoke uses 16 actual WebSocket clients; it measures server/network behavior rather than 16 rendered browsers or internet latency. See `VALIDATION.md` for the recorded results and remaining gaps.

`npm run build` writes the browser bundle to `dist/`. The game server is also required when serving that bundle. For a local production-bundle check, run `npm run server` and `npm run preview` in separate terminals after stopping development servers.

The current debug getter `window.__CROSSING__` exposes read-only client state for local QA. There are no client-side commands to grant fish, beer, positions or successful counters.
