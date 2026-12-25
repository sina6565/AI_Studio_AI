#!/bin/bash
# usage: kenney_download.sh <slug>  -> src/kenney/<slug>.zip (prints slug|lic=1 when the page shows the CC0 badge)
set -u
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
slug=$1; J=$(mktemp)
[ -s src/kenney/$slug.zip ] && { echo "$slug|cached|$(stat -c%s src/kenney/$slug.zip)"; exit; }
html=$(curl -s -c $J -b $J -A "$UA" https://kenney.nl/assets/$slug)
lic=$(echo "$html" | grep -c "publicdomain/zero/1.0/' class='metadata' target='_blank'>CC0 License")
id=$(echo "$html" | grep -o "data-download-id='[0-9a-f]*'" | head -1 | cut -d"'" -f2)
[ -z "$id" ] && { echo "$slug|NOPAGE"; exit; }
url=$(curl -s -c $J -b $J -A "$UA" -H "Referer: https://kenney.nl/assets/$slug" https://kenney.nl/download-link/$id | python3 -c "import sys,json;print(json.load(sys.stdin)['url'])" 2>/dev/null)
curl -s -L -A "$UA" -o src/kenney/$slug.zip "$url"
echo "$slug|lic=$lic|$(stat -c%s src/kenney/$slug.zip)"
