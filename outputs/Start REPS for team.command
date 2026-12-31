#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node TrainingRoom.mjs --lan "$@" &
pid=$!
trap 'kill "$pid" 2>/dev/null' EXIT
sleep 1
open Coach.html
wait "$pid"
