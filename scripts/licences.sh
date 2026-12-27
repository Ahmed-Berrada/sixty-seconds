#!/usr/bin/env bash
# The licences of what is served with the page.
set -euo pipefail
cd "$(dirname "$0")/../web"
{
  for p in lightweight-charts @fontsource-variable/ibm-plex-sans; do
    printf '==== %s\n\n' "$p"; [ -f "node_modules/$p/NOTICE" ] && cat "node_modules/$p/NOTICE"; cat "node_modules/$p/LICENSE"; printf '\n\n'
  done
  printf 'TradingView Lightweight Charts(TM), Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/\n'
} > public/licences.txt
