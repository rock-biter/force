#!/bin/sh
# Makes ../bulldog.glb again. Needs Node 23.6 or later, which runs TypeScript as it is, and Baku
# (`ba`), which drives Blender. What each step leaves is in work/, which git ignores.
set -e
cd "$(dirname "$0")"
node mesh.mjs
ba --session bulldog script lighten.js --root "$PWD" --params '{"tris":36000,"floor":-1.02}' > work/lighten.json
ba --session bulldog session.shutdown > /dev/null
node flatten.mjs
node pack.mjs
