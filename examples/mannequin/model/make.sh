#!/bin/sh
# Makes ../mannequin.glb and ../chest.bin again. Needs Node 23.6 or later, which runs TypeScript as it
# is, and the network the first time. What is fetched stays in work/, which git ignores.
set -e
cd "$(dirname "$0")"
node body.mjs
node make.mjs
