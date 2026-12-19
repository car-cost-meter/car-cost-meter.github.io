#!/usr/bin/env bash
# Vendors the built ts-cloud-storage-manager ES modules into web/vendor/ so
# the app (no bundler) can import them via relative paths, and the output can
# be committed for GitHub Pages. Re-run after any change in the library
# (bun run build there) or after bun install.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor/ts-cloud-storage-manager
cp -R node_modules/ts-cloud-storage-manager/dist/. vendor/ts-cloud-storage-manager/
# Runtime only: type declarations come from node_modules, maps are dev-only.
find vendor/ts-cloud-storage-manager \( -name '*.d.ts' -o -name '*.js.map' \) -delete
echo "Vendored ts-cloud-storage-manager -> vendor/ts-cloud-storage-manager"

# MapLibre GL JS (ESM + worker + CSS): imported lazily by the stations map.
# The worker URL is resolved relative to the module, so the files must stay
# side by side. Dev builds and source maps are not needed at runtime.
mkdir -p vendor/maplibre-gl
cp node_modules/maplibre-gl/dist/maplibre-gl.mjs \
   node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs \
   node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs \
   node_modules/maplibre-gl/dist/maplibre-gl.css \
   node_modules/maplibre-gl/LICENSE.txt vendor/maplibre-gl/
echo "Vendored maplibre-gl -> vendor/maplibre-gl"
