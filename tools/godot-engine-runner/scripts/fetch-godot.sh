#!/usr/bin/env bash
# Download the pinned Godot 4 (standard, MIT) headless-capable Linux build and
# the web export template from the official GitHub release, verify them
# against the pinned SHA-512 values AND the release's SHA512-SUMS.txt, and
# install into $GODOT_HOME:
#   $GODOT_HOME/bin/godot                          engine binary (GODOT_BIN)
#   $GODOT_HOME/templates/web_nothreads_release.zip  web template (GODOT_WEB_TEMPLATE_ZIP)
#   $GODOT_HOME/web/                               extracted web engine files (GODOT_WEB_DIR)
#
# Usage: GODOT_HOME=/opt/godot scripts/fetch-godot.sh [--no-web]
set -euo pipefail

GODOT_VERSION="4.7.2-stable"
BASE="https://github.com/godotengine/godot/releases/download/${GODOT_VERSION}"
# SHA-512 values copied from the official ${GODOT_VERSION} SHA512-SUMS.txt (2026-12-09).
SHA512_LINUX_X86_64="9aa00f7a605200940bce3027a567b782f49bd8e940dd06ae9e987bd65aee1b1467edd56ed84fcdcbdd44354bf613bdbb4e5d2913e925850368e150c59ed54c65"
SHA512_LINUX_ARM64="dd59918da086bd49bde2f5450b5e567ff8650cbde9abbd7b8f4ca1197ff8c609baa38834666d032deafb47099078d7822279e2a0e06e5665745468f26533e7e2"
SHA512_TEMPLATES="ca4d71c4d7b81dfc15d1a98baa07534aa95b03fdda78a0075b06672e1648d2e5f40980c9adc28d23e1b92e732ee7bf3461997aa804af74ec2fcd7a93ccb84079"
# SHA-256 of templates/web_nothreads_release.zip inside the verified .tpz.
SHA256_WEB_NOTHREADS="d3ee2f08cef0cf3cf6678a6355a92a8db48ccdd35cbd2e8bfd5f0e8a0b4032a0"

GODOT_HOME="${GODOT_HOME:-$HOME/.local/share/sina-godot}"
WITH_WEB=1
[ "${1:-}" = "--no-web" ] && WITH_WEB=0

case "$(uname -m)" in
  x86_64|amd64) ASSET="Godot_v${GODOT_VERSION}_linux.x86_64"; PIN="$SHA512_LINUX_X86_64" ;;
  aarch64|arm64) ASSET="Godot_v${GODOT_VERSION}_linux.arm64"; PIN="$SHA512_LINUX_ARM64" ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$GODOT_HOME/bin" "$GODOT_HOME/templates"

fetch() { curl -fsSL --retry 3 --retry-delay 2 -o "$2" "$1"; }

verify() { # file pinned-sha512 asset-name
  local actual official
  actual="$(sha512sum "$1" | cut -d' ' -f1)"
  official="$(awk -v n="$3" '$2==n {print $1}' "$TMP/SHA512-SUMS.txt")"
  if [ "$actual" != "$2" ]; then echo "SHA-512 mismatch (pinned) for $3" >&2; exit 1; fi
  if [ "$actual" != "$official" ]; then echo "SHA-512 mismatch (SHA512-SUMS.txt) for $3" >&2; exit 1; fi
  echo "verified $3"
}

fetch "$BASE/SHA512-SUMS.txt" "$TMP/SHA512-SUMS.txt"

if [ ! -x "$GODOT_HOME/bin/godot" ] || ! "$GODOT_HOME/bin/godot" --headless --version 2>/dev/null | grep -q '^4\.7\.2\.stable'; then
  fetch "$BASE/${ASSET}.zip" "$TMP/godot.zip"
  verify "$TMP/godot.zip" "$PIN" "${ASSET}.zip"
  unzip -q -o "$TMP/godot.zip" -d "$TMP/bin"
  install -m 0755 "$TMP/bin/${ASSET}" "$GODOT_HOME/bin/godot"
fi

if [ "$WITH_WEB" = "1" ]; then
  WEB_ZIP="$GODOT_HOME/templates/web_nothreads_release.zip"
  if [ ! -f "$WEB_ZIP" ] || [ "$(sha256sum "$WEB_ZIP" | cut -d' ' -f1)" != "$SHA256_WEB_NOTHREADS" ]; then
    fetch "$BASE/Godot_v${GODOT_VERSION}_export_templates.tpz" "$TMP/templates.tpz"
    verify "$TMP/templates.tpz" "$SHA512_TEMPLATES" "Godot_v${GODOT_VERSION}_export_templates.tpz"
    unzip -q -o "$TMP/templates.tpz" "templates/web_nothreads_release.zip" -d "$TMP/tpz"
    rm -f "$TMP/templates.tpz"
    echo "$SHA256_WEB_NOTHREADS  $TMP/tpz/templates/web_nothreads_release.zip" | sha256sum -c -
    install -m 0644 "$TMP/tpz/templates/web_nothreads_release.zip" "$WEB_ZIP"
  fi
  rm -rf "$GODOT_HOME/web"
  mkdir -p "$GODOT_HOME/web"
  unzip -q -o "$WEB_ZIP" -d "$GODOT_HOME/web"
fi

"$GODOT_HOME/bin/godot" --headless --version
echo "GODOT_BIN=$GODOT_HOME/bin/godot"
[ "$WITH_WEB" = "1" ] && echo "GODOT_WEB_TEMPLATE_ZIP=$GODOT_HOME/templates/web_nothreads_release.zip" && echo "GODOT_WEB_DIR=$GODOT_HOME/web"
exit 0
