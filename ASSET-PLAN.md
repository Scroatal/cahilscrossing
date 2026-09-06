# Blender asset checklist

Updated 2026-09-06. The Blender pass below is built and connected to the local game: 40 exports and 87 clips. Parts such as shelves, gauges and platforms are included inside the five scenery exports. Exact files and measured counts are in `public/assets/blender/manifest.json`; checks and limitations are in `ASSET-VALIDATION.md`.

## Characters

- Bush angler: broad-brim hat, fishing shirt, shorts, sunglasses, sandals.
- Sport angler: cap, technical fishing shirt, shorts, sunglasses, sandals.
- Tourist: sun hat, casual shirt, shorts, backpack, camera/phone.
- Separate first-person right forearm and gripping hand.
- Separate first-person left forearm and gripping hand.
- Per-player shirt colours, using independent materials.
- Human skeleton: hips, spine, head, upper/lower arms, hands, thighs, shins, feet.
- Clips: idle, walk, run, cast, reel, celebrate, panic, grabbed and slap.
- Hand attachment points for equipment; the rod and spear attach to the right-hand socket. Held fish follow authoritative positions in third person and the first-person holding rig; the first-person thong uses the existing defensive pose.

## Fish

- Barramundi: broad mouth, gill plates, scales, spiny dorsal and rounded tail.
- Mullet: slim silver body, small mouth, stripes and forked tail.
- Million Dollar Barra: distinct golden trophy variant with a visible tag.
- Mangrove jack: deep red body, strong jaw, spiny dorsal.
- Threadfin salmon: pale gold body, forked tail and extended pectoral filaments.
- Fish scraps/chum pickup.
- Fish skeletons: body, tail chain, jaw and pectoral fins.
- Clips: swim, struggle, flop and held wriggle.

## Crocodiles

- Olive saltwater crocodile.
- Dark, broad-headed saltwater crocodile.
- Pale scarred saltwater crocodile.
- All three use the existing authoritative collision envelope; variation does not secretly enlarge attack reach.
- Skinned body, four articulated legs, toes/claws, tail chain, upper skull, hinged lower jaw, tongue, teeth, eyes, nostrils and dorsal armour.
- Clips: idle, swim, crawl, lunge, bite, death roll and retreat.
- Mouth attachment point for the existing capture sequence.

## Fishing equipment

- Creek Spin: entry-level cork-grip spinning rod.
- Barra Baitcaster: dark composite rod with low-profile baitcasting reel.
- Heavy Estuary: heavier blue rod with conventional reel.
- Each rod: tapered blank, wraps, line guides, handle, reel seat, spool, crank and grip.
- Rod skeletons: grip, flexible blank segments and reel crank.
- Clips: idle, flex and reel; line originates at the moving tip socket.
- Fishing spear: shaft, bindings and metal point.
- Double-plugga thong with separate sole, footbed and Y strap.
- Red/cream fishing float.
- Minnow lure with diving lip and hooks.
- Bait/chum tub and loose scraps.
- Tackle box.

## Buying supplies and banking fish

- Green trading esky, cream hinged lid, handles, latch and label.
- Esky lid open/close animation.
- Beer can with lid, pull tab and green label; can cluster beside each esky.
- Supply stall beside each existing esky: timber counter, corrugated canopy and posts.
- Rod display rack carrying the three rod types.
- Supply shelves with tackle boxes, bait tubs and repellent.
- Price board and signs: Esky Emporium, E to bank, B to buy.
- Existing shop items: spears, turbo thongs, power reel and croc repellent.
- Power-reel pickup model, repellent spray-can model, turbo-thong pickup model.
- Rod choices in the shop/inventory, with ownership and selection checked by the server.
- Prices and actions remain readable HTML; decorative signs are not the only way to use the shop.

## Crossing and scenery

- West riverbank and east riverbank meshes, with exposed soil edges.
- Riverbed, causeway slab, sloped approaches and road surface.
- Causeway expansion joints, worn edges and guideposts/reflectors.
- Flood-depth gauges and tick marks.
- Existing rock barrier, using the shared collision vertices.
- Bank boulders and scattered small stones.
- Three western viewing decks with railings, support posts and linking scenic paths.
- Crossing/location sign and crocodile-warning sign.
- Paperbark/eucalypt-style tree, palm and pandanus-style tree.
- Shrub, reeds and grass clumps.
- Fallen trunk and broken branch.
- Camp chair, bucket, tackle box and picnic table.
- Distant tree coverage and low terrain silhouettes.
- Exported scene sections and repeated vegetation instances; keep the fishing banks and road usable.

The setting is an interpreted game environment, not a surveyed replica. Reference: [Parks Australia crossing description](https://kakadu.gov.au/things-do/activities/croc-spotting/cahills-crossing-croc-spotting/), including three western viewing platforms. No reference photographs are redistributed as textures.

## Existing assets retained and connected

- The existing 20 ute/4WD model inspirations and tourist bus, including rolling wheels and passenger encounters. These are already individually modelled in the game and are retained during this Blender pass: Ford Ranger, Toyota HiLux, Isuzu D-Max, Ford Everest, LandCruiser Prado, Mitsubishi Triton, BYD Shark 6, Isuzu MU-X, Mazda BT-50, LandCruiser 300, LandCruiser 79, GWM Cannon, Nissan Navara, Suzuki Jimny, Nissan Patrol, Pajero Sport, Volkswagen Amarok, GWM Tank 300, LDV T60 Max, Kia Tasman and the Top End Tourist Bus.
- Dynamic muddy water, tide, reflections, ripples, whitewater and foam.
- Sky, sun, moving clouds, haze and underwater fog.
- Splash particles, spray, floating motes and distant birds.
- Fishing line, catch/tension feedback, croc warnings and pickup labels.
- Lobby, HUD, shop/inventory, scoreboard, controls and sound.

These systems run in Three.js/HTML/audio; exporting a static Blender surface cannot replace their runtime behaviour.

## Delivery and checks

- Reproducible Blender Python builder with editable `.blend` source files.
- GLB models containing meshes, materials, skin weights, skeletons, sockets and animation clips.
- Source textures packed into Blender files and GLBs.
- Machine-readable inventory with triangle, bone, animation and file-size counts.
- In-browser asset gallery for inspecting every export and playing its animations.
- In-game animation/state integration and species/rod selection.
- Export checks, existing gameplay tests, production build and rendered browser checks.
- Local evidence distinguished from real LAN/internet playtesting.
