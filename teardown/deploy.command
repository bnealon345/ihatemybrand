#!/bin/bash
# Double-click to publish this folder to ihatemybrand.com (the ihmb-teardown Worker).
# The first run opens a browser to sign in to Cloudflare.
cd "$(dirname "$0")" || exit 1
echo "Installing tools (first run takes a minute)..."
npm install --no-audit --no-fund || { echo; echo "npm is missing or failed. Install Node.js from nodejs.org, then run this again."; read -r -p "Press Return to close."; exit 1; }
echo
echo "Publishing to Cloudflare..."
npx wrangler deploy
status=$?
echo
if [ $status -eq 0 ]; then echo "Done. Check https://ihatemybrand.com and https://ihatemybrand.com/teardown/admin"; else echo "The deploy did not finish. Copy the lines above and send them to Claude."; fi
read -r -p "Press Return to close."
