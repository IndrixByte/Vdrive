#!/bin/bash
set -e
cd "$(dirname "$0")"
umask 077
trap 'echo "Setup stopped. Check the README for Python requirements."; read -r -p "Press Return to close."' ERR
python3 -c 'import sys; assert sys.version_info >= (3,10), "Install Python 3.12 or 3.13 first"'
ENV="$HOME/Library/Application Support/Vdrive/desktop-v1"
if [ ! -x "$ENV/bin/python" ]; then python3 -m venv "$ENV"; fi
if ! cmp -s desktop/requirements.txt "$ENV/vdrive-installed.txt"; then
  echo "First launch • Installing the desktop dependencies"
  "$ENV/bin/python" -m pip install -r desktop/requirements.txt
  cp desktop/requirements.txt "$ENV/vdrive-installed.txt"
fi
"$ENV/bin/python" desktop/launch.py
