# Public hosting from the development workstation

Validated 2026-09-06 with the built game, Node.js, and the installed cloudflared 2025.8.1. This is a temporary public playtest hosted on the Windows workstation. The public URL is deliberately kept in ignored `.runtime/` files because it changes on restart.

## Running and stopping

- Start: `./Start-Public-Fishing.ps1` (builds first, runs hidden in the background).
- Share: the `url` in `.runtime/public-host.json`, including `?room=flesh`.
- Stop: `./Stop-Public-Fishing.ps1` (verifies the recorded process belongs to this project before stopping its process tree).
- Logs: `.runtime/public-host.log` and `.runtime/public-host.err.log`.
- Local health: `http://127.0.0.1:8788/api/health`.
- The original local development host on ports 5173/8787 is separate.

The public default is one room, eight human players and six AI competitors. Increasing those values is a capacity experiment. Keep the PC awake; shutdown, sleep, loss of internet, or stopping the tunnel takes the public game offline. No automatic startup, power-setting change, firewall rule, router port forwarding, account login or DNS change is installed. A named Cloudflare Tunnel and a domain would provide a stable hostname.

## What was verified

- 95 automated tests passed, including built binary delivery, cache/HEAD responses, rejection of traversal/source/dotfile requests, and room/player capacity behavior.
- Production build passed; its existing JavaScript chunk-size advisory remains.
- The public HTTPS page, health endpoint and asset manifest returned 200. The downloaded esky GLB matched the local build's SHA-256 exactly.
- `/server/index.js`, `/.env` and `/@fs/C:/Windows/win.ini` returned 404 through the public address.
- Eight actual WebSocket clients connected through the public Cloudflare address for twelve seconds, alongside six AI anglers. All saw the same fourteen actors and finite world state. Minimum 181 snapshots per client; minimum observed update rate 15.06 Hz; 1,450 snapshots total, averaging 17,827 bytes each. Snapshot traffic totalled 25,244 KiB, about 17.2 Mbps of application payload across all eight clients during this sample.
- The public browser rendered the scenery and fishing rod, joined the river, and showed AI fishing/banking activity.
- The stop launcher terminated the recorded host and tunnel; the host port refused connections afterward. The start launcher then created a new public address successfully.
- A synthetic 8 MiB upload to Cloudflare returned HTTP 200 in 3.07 seconds, approximately 21.9 Mbps including request overhead. This is a single sample, not a sustained line-speed guarantee.

## Limits of this evidence

The public-route clients ran on the hosting workstation and connected out through Cloudflare. This verifies the tunnel and multiplayer protocol; it does not measure a friend's separate ISP, mobile connection, remote input latency, or eight rendered browsers. The first asset load is around 21 MiB and shares upload bandwidth with live gameplay. Start with a few friends before filling all eight slots.

Sessions live in memory. A host restart ends active games and resets their scores. Quick Tunnels are for testing and have no uptime guarantee; Cloudflare documents a 200 concurrent request limit, which is not a supported player-count claim. See [Cloudflare Tunnel setup and Quick Tunnel limits](https://developers.cloudflare.com/tunnel/setup/).

## Brawler update 0.4.0

The share link now uses room `flesh`. The room host can select whether NPC fishermen join and toggle them during play. Slower NPCs, bank-edge landing, fish snatching, melee combos, crowd barges and thrown-fish impacts are included. The automated suite now has 105 passing tests; see BRAWLER-UPDATE.md.
