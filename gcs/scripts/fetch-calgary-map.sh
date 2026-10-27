#!/bin/sh
# Downloads the offline basemap for the Calgary city area into gcs/public/map/ (gitignored).
# Map data: OpenStreetMap via Protomaps (ODbL). Needs network access and the pmtiles CLI
# (brew install pmtiles). Run once per machine before going to the field.
set -eu

OUT="$(cd "$(dirname "$0")/.." && pwd)/public/map"
BBOX="-114.32,50.84,-113.86,51.21" # west,south,east,north
MAXZOOM=15
ASSETS="https://protomaps.github.io/basemaps-assets"
FONTS="Noto Sans Regular|Noto Sans Medium|Noto Sans Italic"
RANGES="0-255 256-511 8192-8447"

command -v pmtiles >/dev/null || { echo "pmtiles CLI not found (brew install pmtiles)" >&2; exit 1; }
mkdir -p "$OUT/sprites/v4" "$OUT/fonts"

# Second-newest daily build: the newest may still be uploading.
BUILD=$(curl -fsS https://build-metadata.protomaps.dev/builds.json |
  node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const b=JSON.parse(s);console.log(b[b.length-2].key)})")
echo "Extracting Calgary from Protomaps build $BUILD (maxzoom $MAXZOOM)..."
pmtiles extract "https://build.protomaps.com/$BUILD" "$OUT/calgary.pmtiles" --bbox="$BBOX" --maxzoom="$MAXZOOM"

echo "Downloading sprites and fonts..."
for f in dark.json dark.png dark@2x.json dark@2x.png; do
  curl -fsS -o "$OUT/sprites/v4/$f" "$ASSETS/sprites/v4/$f"
done

IFS='|'
for font in $FONTS; do
  mkdir -p "$OUT/fonts/$font"
  encoded=$(printf '%s' "$font" | sed 's/ /%20/g')
  IFS=' '
  for range in $RANGES; do
    curl -fsS -o "$OUT/fonts/$font/$range.pbf" "$ASSETS/fonts/$encoded/$range.pbf" || echo "  skipped $font $range"
  done
  IFS='|'
done

echo "Done: $(du -sh "$OUT" | cut -f1) in $OUT"
