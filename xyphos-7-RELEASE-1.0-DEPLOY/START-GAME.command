#!/bin/bash
# Double-click me to start the XYPHOS-7 server.
# (If macOS blocks it the first time: right-click -> Open -> Open.)
cd "$(dirname "$0")"
pkill -f "server/index.js" 2>/dev/null
sleep 0.5
echo "Starting XYPHOS-7... open http://localhost:3000 in your browser."
echo "Press Ctrl+C in this window to stop the game server."
node server/index.js
