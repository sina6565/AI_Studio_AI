#!/usr/bin/env bash
# Build SINA's intro score and the seven section cues from the licensed track
# "Epic Cinematic Intro_26sec" by Grand_Project (Pixabay Content License).
#   Page:    https://pixabay.com/music/main-title-epic-cinematic-intro-26sec-178310/
#   Licence: https://pixabay.com/service/license-summary/
# The source MP3 itself is NOT committed (Pixabay does not allow redistributing a track
# on its own); only these edited cuts, which are part of the app, are in the repo.
#
#   tools/audio/licensed/build-intro-and-cues.sh /path/to/grand_project-epic-cinematic-intro_26sec-178310.mp3
#
# Output (overwrites):
#   frontend/public/sfx/intro/sina-intro-orchestral.mp3   12 s, fade-out, -14 LUFS, true peak <= -1.5 dBTP
#   mobile/assets/intro/sina-intro-orchestral.mp3         same file
#   frontend/public/sfx/section-<id>.mp3 + mobile/assets/sfx/section-<id>.mp3   ~2.4 s cues, -16 LUFS
set -euo pipefail
SRC="${1:?usage: $0 <source mp3>}"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
WEB="$ROOT/frontend/public/sfx"; MOB="$ROOT/mobile/assets"
mkdir -p "$WEB/intro" "$MOB/intro" "$MOB/sfx"

# Two-pass EBU R128 loudness normalisation of a filter chain.
render() { # <filter-prefix> <target LUFS> <out> <bitrate>
  local pre="$1" lufs="$2" out="$3" br="$4" json
  json=$(ffmpeg -hide_banner -nostats -i "$SRC" -af "$pre,loudnorm=I=$lufs:TP=-1.5:LRA=11:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
  get() { echo "$json" | sed -n "s/.*\"$1\" : \"\\(.*\\)\".*/\\1/p"; }
  ffmpeg -hide_banner -v error -y -i "$SRC" -af "$pre,loudnorm=I=$lufs:TP=-1.5:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true" \
    -ar 44100 -c:a libmp3lame -b:a "$br" "$out"
}

# Intro: the opening 12 s, 40 ms fade-in, 2.6 s exponential fade-out into silence.
render "atrim=0:12,asetpts=N/SR/TB,afade=t=in:st=0:d=0.04,afade=t=out:st=9.4:d=2.6:curve=exp" -14 "$WEB/intro/sina-intro-orchestral.mp3" 192k
cp "$WEB/intro/sina-intro-orchestral.mp3" "$MOB/intro/sina-intro-orchestral.mp3"

# Section cues: a different orchestral moment per section, each with its own colour (EQ).
#   id     start  colour
CUES="chat:0.95:highpass=f=180,treble=g=3
image:4.90:highpass=f=120,treble=g=2
video:14.80:bass=g=4
threeD:9.80:highpass=f=90
game:19.90:bass=g=2,treble=g=2
music:1.00:anull
web:12.40:highpass=f=150,treble=g=3"
echo "$CUES" | while IFS=: read -r id start eq; do
  render "atrim=$start:$(awk "BEGIN{print $start+2.4}"),asetpts=N/SR/TB,$eq,afade=t=in:st=0:d=0.02,afade=t=out:st=1.5:d=0.9:curve=exp" -16 "$WEB/section-$id.mp3" 128k
  cp "$WEB/section-$id.mp3" "$MOB/sfx/section-$id.mp3"
done
echo "done"
