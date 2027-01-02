#!/bin/sh
# Rebuild all sizes or pass names, e.g. ./make.sh small large.
# Needs Chrome, for the last step, and Node 23.6 or later, which runs TypeScript as it
# is, and the network the first time. What is fetched stays in work/, which git ignores.
set -e
cd "$(dirname "$0")"
if [ "$#" -eq 0 ]; then set -- small medium large; fi
for size in "$@"; do
  node body.mjs "$size"
  node make.mjs "$size"
  node rest.mjs "$size"
done
