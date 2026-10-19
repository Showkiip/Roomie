#!/bin/zsh
set -e

cd "$(dirname "$0")/../mobile"
if [[ ! -f node_modules/expo/bin/cli ]]; then
  npm ci
fi
npm run preview:phone
