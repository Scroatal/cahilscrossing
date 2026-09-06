# Blender delivery and validation

Local development evidence, 2026-09-06. Game version 0.3.0. No public deployment or internet multiplayer validation was performed.

## Delivered

| Category | Exports | Integration |
| --- | ---: | --- |
| Characters | 3 | Bush angler, sport angler and tourist. Independent skinned skeletons, player shirt colours, attached fishing gear. |
| Fish | 5 | Barramundi, mullet, trophy barra, mangrove jack and threadfin. All spawn via casting and render in the river/held catch. |
| Crocodiles | 3 | Olive, dark and scarred saltwater variants, selected deterministically per actor. Existing attack reach retained. |
| Rods | 3 | Creek Spin, Barra Baitcaster, Heavy Estuary. Server-validated purchases/ownership, first/third-person equipment replacement. |
| Equipment | 15 | Esky, thong, spear, can, repellent, bait tub, bucket, power reel, tackle box, float, lure, chum, turbo-thong pair, two first-person hands. |
| Vegetation | 6 | Paperbark-style tree, palm, pandanus-style tree, reeds, grass and shrub. Instanced with quality-dependent counts and leaf movement. |
| Scenery | 5 | Terrain/riverbed/ridges, crossing/rock barrier, three lookouts, supply stall, camp details. |

40 GLBs total: **22,033,224 bytes (21.01 MiB)**. The manifest records each file's triangle count, skeleton size, clips and source filename. 87 clips total, including repeated compatible clips across variants. Static scenery props do not require skeletons.

Editable `.blend` files and packed procedural textures are in `art/blender/`. `Build-Assets.ps1` recreates the collision input, calls Blender and validates exports. `scripts/render_blender_showcase.py` rendered the shipped GLBs into `art/previews/blender-asset-showcase.png`; this is a Blender render, not an in-game screenshot.

## Animation integration

- Fish swim, struggle, flop and wriggle in response to state. Floats/lures replace visible fish while waiting for a bite.
- Characters idle, walk/run, panic, celebrate, reel, slap and struggle during capture. Casting uses the existing charge/release timing applied to the Blender arm/spine bones; the exported cast clip is also available in the gallery.
- Crocs swim/crawl, lunge, bite, retreat and roll during submersion. The runtime limits jaw opening against the terrain, preserving the existing collision rules.
- Rod flex follows tension; reeling turns the crank. A named socket on the final blank bone anchors the rendered line.
- The esky lid opens for a nearby held catch and closes again. Open/close clips are also included for editing/preview.
- Skeletons and animation mixers are independent for every actor. Geometry and textures are shared and protected from per-actor disposal.

## Checks

- **92/92 Node tests passed.** This includes the 87 existing gameplay tests plus five asset, rig, species, rod-shop and scenery-collision tests.
- All 40 GLBs parsed successfully. Position and animation values are finite; skin weights sum to one; advertised animation and bone counts match.
- Headless Three.js tests show actual vertex deformation on fish, croc, human and rod rigs; cloned actors have independent skeletons. The resting tip socket is at `(0, 0.18, -2.8)` metres, uses the game coordinate frame and moves with rod flex.
- Rod tests reject forged/unowned selection, insufficient/remote/duplicate purchases and equipment actions while captured. Purchased styles appear in snapshots. All five species are reachable through normal casting.
- New supply counters, canopy posts/roof and lookout rails have Rapier colliders. Shared prediction blocks movement through counters and rails while allowing passage below roofs.
- **Production build passed.** Vite reports a bundle-size advisory; this is not a build failure. Browser startup includes 21 MiB of model downloads.
- **16-client local WebSocket load test passed**, with six AI anglers (22 actors), 2,912 snapshots in 12 seconds, minimum observed delivery 15.13 snapshots/second, all actors visible in snapshots and all world numbers finite. This test does not render 16 browsers.
- In-app browser loaded **40/40 assets without failures**. Gallery displayed characters and crocs, and exposed their animation controls. The local game rendered both camera modes, AI fishing/banking, the new fish, the rod, dense foliage and the shop's three rod choices. The charged overhead casting pose was observed.
- Browser sample: **60 FPS**, 193 draw calls in the lobby and 318 draw calls in a joined game with six AI anglers. These are short local samples on this PC, not minimum performance guarantees.
- No rendering errors appeared in the inspected game console. Pointer lock was unavailable in the automated browser; the existing right-drag look fallback was used.
- The local host was restarted and `/api/health` returned `ok: true`, version `0.3.0`.

## Practical limits

This is a complete original **stylised prototype asset pass**. Human anatomy, animal detail, cloth and animation transitions remain suitable for further art direction; these are not photorealistic, professionally hand-sculpted production models. Scenery follows the existing game geometry, with a three-platform western lookout inspired by the Parks Australia description, not surveyed measurements.

The existing twenty ute/4WD variants and tourist bus remain their original procedural game models. The water, sky/clouds, particles, line physics, interface and audio remain runtime systems. Rod choices currently change appearance, with equal fishing strength, and ownership lasts only for the current room session. No persistent progression was added.

Browser observation covered representative assets and actions; the full clip inventory was structurally validated, but every animation transition has not been exhaustively playtested by a human. Multi-device latency, long-session GPU memory and low-end hardware performance remain unmeasured.
