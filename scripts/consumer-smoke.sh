#!/usr/bin/env bash
# Installs the freshly packed tarball into a throwaway project and imports it
# from both an ESM and a CommonJS consumer, catching packaging regressions
# (missing dist, wrong exports map, bad types) that a local build can hide.
set -euo pipefail

pkg_name="$(node -p "require('./package.json').name")"
pkg_version="$(node -p "require('./package.json').version")"
tarball="$(pwd)/${pkg_name}-${pkg_version}.tgz"

if [ ! -f "$tarball" ]; then
  echo "Tarball not found: $tarball (run 'npm pack' first)" >&2
  exit 1
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"

npm init -y >/dev/null
npm install "$tarball" >/dev/null

cat > esm.mjs <<'EOF'
import { Guzheng, standardTuning, noteToMidi } from "guzheng-sound";
if (typeof Guzheng !== "function") throw new Error("ESM: Guzheng missing");
if (standardTuning().length !== 21) throw new Error("ESM: bad default tuning");
if (noteToMidi("A4") !== 69) throw new Error("ESM: bad noteToMidi");
console.log("ESM import OK");
EOF
node esm.mjs

cat > cjs.cjs <<'EOF'
const { Guzheng, standardTuning } = require("guzheng-sound");
if (typeof Guzheng !== "function") throw new Error("CJS: Guzheng missing");
if (standardTuning().length !== 21) throw new Error("CJS: bad default tuning");
console.log("CJS require OK");
EOF
node cjs.cjs

echo "Consumer smoke test passed."
