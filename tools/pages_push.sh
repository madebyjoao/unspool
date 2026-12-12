#!/bin/sh
# Builds and pushes the playable game to the public repo madebyjoao/unspool-play (GitHub Pages).
set -e
cd "$(dirname "$0")/.."
npm run build >/dev/null
VER=$(grep -o 'app.js?v=[a-f0-9]*' dist/index.html | cut -d= -f2)
P=/home/claude/unspool-play
if [ ! -d "$P/.git" ]; then mkdir -p "$P" && cd "$P" && git init -q -b main && git remote add origin https://github.com/madebyjoao/unspool-play.git && (git fetch -q --depth 1 origin main 2>/dev/null && git reset -q origin/main || true) && cd - >/dev/null; fi
cp dist/index.html dist/app.js dist/manifest.json dist/sw.js dist/icon-180.png dist/icon-512.png "$P/"
rm -rf "$P/assets" && mkdir -p "$P/assets" && cp -r dist/assets/fonts "$P/assets/"
touch "$P/.nojekyll"
cd "$P" && git add -A && (git commit -qm "Release $VER" || true) && git -c push.negotiate=true push -q -u origin HEAD:main
echo "pushed $VER"
