#!/bin/zsh
set -e

cd "$(dirname "$0")/../mobile"

echo "Roomie iPhone build and TestFlight setup"
echo "Sign in to Apple only in this Terminal window when prompted."
echo "The app will use https://roomie.skarduadventures.com/api."
echo

npx --yes eas-cli@latest build --platform ios --profile production --auto-submit
