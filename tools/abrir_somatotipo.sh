#!/usr/bin/env bash
# Opens Somatotipo Heath–Carter: starts the local server if it is not running and opens the
# default browser. Usage: bash tools/abrir_somatotipo.sh   (also used by the desktop launcher)
# Stop the server: bash tools/abrir_somatotipo.sh --stop     SPDX-License-Identifier: MIT
cd "$(dirname "$0")/.." || exit 1
PORT=8765
URL="http://127.0.0.1:$PORT/"
up() { (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; }
if [ "$1" = "--stop" ]; then pkill -f "python3 [t]ools/serve.py $PORT" && echo "Servidor detenido."; exit 0; fi
if ! up; then
  command -v python3 >/dev/null || { notify-send "Somatotipo" "Falta Python 3" 2>/dev/null; echo "Falta Python 3"; exit 1; }
  nohup python3 tools/serve.py "$PORT" >/dev/null 2>&1 &
  for _ in $(seq 1 40); do up && break; sleep 0.25; done
fi
xdg-open "$URL" >/dev/null 2>&1 &
