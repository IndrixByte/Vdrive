#!/bin/bash
cd "$(dirname "$0")" || exit 1
python3 bot/bot.py || read -r -p 'Press Return to close.'
