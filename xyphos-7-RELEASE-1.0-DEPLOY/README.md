# XYPHOS-7

A multiplayer voxel sandbox (Minecraft-style) set on a bioluminescent alien planet. Built with Three.js + Node.js/WebSockets.

## Run it

No dependencies to install — just Node.js (v18+):

```bash
npm start        # or: node server/index.js
```

Open **http://localhost:3000**, pick a callsign, click DEPLOY.

(The browser loads three.js from a CDN, so playing needs internet. For fully offline play, run `npm install three` once — the server then serves the local copy automatically.)

**Multiplayer:** friends on the same wifi open the `Network:` URL printed in the terminal. To play over the internet, expose port 3000 (e.g. `npx localtunnel --port 3000` or any port-forward/tunnel).

## Controls

| Input | Action |
|---|---|
| WASD | move (low gravity — jumps are floaty) |
| Space / Shift | jump / sprint |
| Left click or F | fire laser — kills aliens at range, mines blocks within reach |
| Right click or E | place block |
| 1–9 or wheel | select block |
| T or Enter | chat |
| F3 | debug overlay |
| Esc | release mouse |

Your suit auto-repairs: health regenerates a few seconds after you stop taking damage.

More systems: **Q** switches between LASER and BUILD mode (build mode: left click places blocks). **Double-tap Space** activates the jetpack — hold Space to fly, leaving a cloud trail (RB on controller). **Esc** opens the pause menu with mouse sensitivity, sound toggle, and connected-controller status. Dead hostiles drop **xeno cores** — walk over them for +10 hull and +20 oxygen. The world generates **alien colonies** (glass-windowed domes, glowcrystal spires) and **hive mounds** that hostiles crawl out of at night. UFOs patrol the sky. All sound effects (laser, grunts on hit, kills, pickups, jetpack) are synthesized in-browser — no files.

Movement works even before you click to capture the mouse; click (or the on-screen prompt) enables mouse-look.

### Bluetooth controller

Pair the controller in **System Settings → Bluetooth** first, open the game, then **press any button or wiggle a stick** — you'll see "CONTROLLER LINKED" on screen (browsers hide controllers until an input arrives, so this press is required). Mapping:
left stick move · right stick look · **A/Cross** jump · **B/Circle** sprint · **RT** laser/mine · **LT** place · **LB/RB** cycle blocks · **Y/Triangle** debug. No mouse capture needed with a controller.

## The planet

- **4 biomes:** Crystal Wastes (glowcrystal spires, ice-9 patches), Fungal Jungle (giant glowing mushroom trees, bio-moss), Acid Flats (damaging acid pools over obsidian), Floating Isles (anti-grav ore islands in the sky).
- **Day/night cycle** (10 min) with a ringed gas giant, two moons, and stars. Flora glows at night.
- **Survival:** oxygen drains away from an **Atmo-Generator** block (one is placed at spawn — build more to explore far). Acid, falls, and running out of O2 hurt. Death respawns you at the landing zone.
- **Fauna:** glowbeetles wander everywhere. After dark, **lurkers** — tall clawed humanoids with red eyes — ambush you from behind in any biome, and hunched **spitters** lob acid in the Fungal Jungle. Both walk on animated limbs. Daylight burns them away.
- **Laser sidearm:** one trigger does everything — vaporizes aliens at range, mines blocks up close. Infinite energy, short cooldown, two shots per kill. First-person gloved hands hold the gun and place blocks.
- **Deep-space skybox:** ringed gas giant, two moons, nebulae, shooting comets at night, dense starfields, drifting spore-dust; filmic tone mapping and per-block ambient occlusion for a soft 3D look.
- **Caves** with glowcrystal and xenite ore veins.

## Multiplayer details

- Server holds the seed + all block edits, persists them to `server/world.json` (delete it for a fresh world).
- Player positions, block edits, chat, and world time are synced; supports ~2–8 players.
- Other explorers appear as suited avatars with name tags.

## Ideas for v2

Crafting + inventory (currently creative-style hotbar), server-simulated creatures, hover platforms from anti-grav ore, sounds, block textures.
