#!/usr/bin/env bash
# Instala Somatotipo Heath–Carter desde el ZIP descargado de GitHub y crea el icono
# en el Escritorio y en el menú de aplicaciones. Solo necesita Python 3 (no git, no unzip).
#
# Uso:
#   - Desde la carpeta extraída del ZIP:   bash tools/instalar_linux.sh
#   - Con el ZIP en Descargas (sin extraer): bash instalar_linux.sh   (o indicando la ruta del ZIP)
# SPDX-License-Identifier: MIT
set -u

echo "== Instalador de Somatotipo Heath–Carter =="

APP="$HOME/somatotipo-heath-carter"
HERE="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
TMP=""
if [ -z "${1:-}" ] && [ -f "$HERE/index.html" ] && [ -f "$HERE/tools/serve.py" ] && [ "$HERE" != "$APP" ]; then
  # 1a. Ejecutado desde la carpeta extraída del ZIP: se copia esa carpeta
  SRC="$HERE"; MODE=copy
  echo "Instalando desde la carpeta: $SRC"
else
  # 1b. Ubicar el ZIP en Descargas (o la ruta indicada)
  DL="$(xdg-user-dir DOWNLOAD 2>/dev/null)"
  for d in "$DL" "$HOME/Descargas" "$HOME/Downloads"; do [ -n "$d" ] && [ -d "$d" ] && { DL="$d"; break; }; done
  ZIP="${1:-}"
  if [ -z "$ZIP" ]; then ZIP="$(ls -t "$DL"/somatotipo-heath-carter*.zip 2>/dev/null | head -n 1)"; fi
  if [ -z "$ZIP" ] || [ ! -f "$ZIP" ]; then
    echo "No encontré el archivo ZIP en: $DL"
    echo "Indique la ruta así:  bash instalar_linux.sh /ruta/al/somatotipo-heath-carter-main.zip"
    exit 1
  fi
  echo "ZIP encontrado: $ZIP"
  # 2. Python 3 y descompresión en una carpeta temporal
  if ! command -v python3 >/dev/null 2>&1; then echo "Falta Python 3. Instálelo con: sudo apt install -y python3"; exit 1; fi
  TMP="$(mktemp -d)"
  if ! python3 -m zipfile -e "$ZIP" "$TMP"; then echo "No se pudo descomprimir el ZIP."; rm -rf "$TMP"; exit 1; fi
  SRC="$(find "$TMP" -mindepth 1 -maxdepth 1 -type d | head -n 1)"; MODE=move
  if [ -z "$SRC" ] || [ ! -f "$SRC/index.html" ] || [ ! -f "$SRC/tools/serve.py" ]; then
    echo "El ZIP no contiene el programa (falta index.html o tools/serve.py)."; rm -rf "$TMP"; exit 1
  fi
fi
command -v python3 >/dev/null 2>&1 || { echo "Falta Python 3. Instálelo con: sudo apt install -y python3"; exit 1; }

# 4. Reemplazar una instalación anterior (los datos del navegador no se tocan)
if [ -d "$APP" ]; then
  pkill -f "python3 [t]ools/serve.py 8765" >/dev/null 2>&1 || true
  rm -rf "$APP"
  echo "Se reemplazó la instalación anterior."
fi
if [ "$MODE" = copy ]; then cp -r "$SRC" "$APP"; rm -rf "$APP/private" "$APP/.git" "$APP/node_modules"; else mv "$SRC" "$APP"; fi   # private data never travel with the copy
[ -n "$TMP" ] && rm -rf "$TMP"
chmod +x "$APP/tools/"*.sh 2>/dev/null || true
echo "Programa instalado en: $APP"

# 5. Icono en el menú de aplicaciones y en el Escritorio
DESK="$(xdg-user-dir DESKTOP 2>/dev/null)"
for d in "$DESK" "$HOME/Escritorio" "$HOME/Desktop"; do [ -n "$d" ] && [ -d "$d" ] && { DESK="$d"; break; }; done
[ -d "$DESK" ] || { DESK="$HOME/Escritorio"; mkdir -p "$DESK"; }
MENU="$HOME/.local/share/applications"; mkdir -p "$MENU"
ENTRY="[Desktop Entry]
Type=Application
Name=Somatotipo Heath–Carter
Comment=Calcular, visualizar y comparar el somatotipo antropométrico
Exec=bash \"$APP/tools/abrir_somatotipo.sh\"
Path=$APP
Icon=$APP/assets/icono_256.png
Terminal=false
Categories=Science;Education;
Actions=stop;

[Desktop Action stop]
Name=Detener el servidor local
Exec=bash \"$APP/tools/abrir_somatotipo.sh\" --stop"
printf '%s\n' "$ENTRY" > "$MENU/somatotipo-heath-carter.desktop"
printf '%s\n' "$ENTRY" > "$DESK/Somatotipo Heath-Carter.desktop"
chmod +x "$MENU/somatotipo-heath-carter.desktop" "$DESK/Somatotipo Heath-Carter.desktop"
# marcar el icono como confiable (XFCE, Cinnamon, GNOME); se ignora si no aplica
gio set "$DESK/Somatotipo Heath-Carter.desktop" metadata::xfce-exe-checksum "$(sha256sum "$DESK/Somatotipo Heath-Carter.desktop" | cut -d' ' -f1)" >/dev/null 2>&1 || true
gio set "$DESK/Somatotipo Heath-Carter.desktop" metadata::trusted true >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$MENU" >/dev/null 2>&1 || true
echo "Icono creado en: $DESK"

# 6. Abrir el programa
echo "Abriendo el programa en el navegador: http://127.0.0.1:8765/"
bash "$APP/tools/abrir_somatotipo.sh"
echo "== Listo. En adelante, abra el programa con el icono «Somatotipo Heath–Carter». =="
