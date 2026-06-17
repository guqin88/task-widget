#!/bin/bash
# Cross-platform launcher for Task Widget
# macOS: run this script directly
# Windows: use start.bat or npm start

cd "$(dirname "$0")"

# Check if electron is installed
if [ ! -d "node_modules/electron" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Launch with the system's electron binary
npm start
