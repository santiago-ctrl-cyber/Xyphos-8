# XYPHOS-7 — How to Run & Update

## The golden rule of Terminal

Only type/paste commands when you see your prompt (a line ending in `%`):

```
santiagoxx@Mac ~ %
```

If the game server is running, there is NO prompt — the Terminal is busy.
**Press Ctrl+C first** to stop the server and get your prompt back.
Pasting commands while the server runs does nothing (they get eaten).

## Playing (no update, just launching)

1. Open Terminal.
2. Paste and press Enter:

   ```bash
   cd ~/Downloads/alien-voxel-game && node server/index.js
   ```

   (Or just double-click `START-GAME.command` inside the game folder.)
3. Wait for `XYPHOS-7 server running`.
4. Browser → http://localhost:3000 → DEPLOY.
5. To stop: click Terminal, press Ctrl+C.

## Updating (every time Claude gives you a new version)

1. In the Claude chat, click the **xyphos-7.zip** file card and save it to
   your **Downloads** folder, replacing the old one.
   (Claude may instead give you a `cp ...` command that does this — either works.)
2. In Terminal, press **Ctrl+C** to stop the running server (skip if not running).
3. Paste and press Enter:

   ```bash
   cd ~/Downloads && rm -rf alien-voxel-game && unzip -q xyphos-7.zip && cd alien-voxel-game && node server/index.js
   ```

4. In the browser, go to http://localhost:3000 and press **Cmd+Shift+R** once
   (hard refresh — makes sure the new game code loads, not a cached copy).
5. DEPLOY and play.

## Multiplayer

Friends on the same wifi open the `Network:` URL shown in the Terminal
(e.g. `http://192.168.0.117:3000`). Your Mac must keep the server running.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Port 3000 already in use" | Run `pkill -f "server/index.js"` then start again |
| Game looks like the old version | Cmd+Shift+R on the game page |
| "uplink lost" in the game | Server isn't running — start it (see Playing above) |
| Pasted a command, nothing happened | Server was running — Ctrl+C first, then paste again |
| Want a fresh world | Stop server, delete `server/world.json`, start again |
