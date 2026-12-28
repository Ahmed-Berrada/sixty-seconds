#!/usr/bin/env bash
# The licences of what is served with the page.
set -euo pipefail
cd "$(dirname "$0")/../web"
{
  for p in @fontsource-variable/ibm-plex-sans; do
    printf '==== %s\n\n' "$p"; [ -f "node_modules/$p/NOTICE" ] && cat "node_modules/$p/NOTICE"; cat "node_modules/$p/LICENSE"; printf '\n\n'
  done
} > public/licences.txt
