#!/usr/bin/env bash
# Downloads the HolosTTS ONNX model files (FP32, whole-utterance decoder) from
# one commit of the upstream Hugging Face repository into the given folder
# and checks each by SHA256; a mismatch fails.
#
#   apps/backend/recordings/fetch-holos-model.sh <model-dir>
set -euo pipefail

commit="5d40fbaa99e55ebd3359a161bc86728ffdbd5c5f"
source="https://huggingface.co/patriotyk/HolosTTS/resolve/$commit/onnx"
sums="$(cd "$(dirname "$0")" && pwd)/holos-model.sha256"
dir="${1:?Usage: fetch-holos-model.sh <model-dir>}"

mkdir -p "$dir"
cd "$dir"
while read -r _ file; do
  [ -f "$file" ] || curl -fsSL --retry 3 -o "$file" "$source/$file"
done < "$sums"
# macOS, where the owner records a backlog, has shasum and no sha256sum.
if command -v sha256sum > /dev/null; then
  sha256sum --check --strict "$sums"
else
  shasum --algorithm 256 --check --strict "$sums"
fi
