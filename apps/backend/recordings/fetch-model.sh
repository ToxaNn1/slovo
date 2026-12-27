#!/usr/bin/env bash
# Downloads the ukrainian-tts v6.0.0 model files from the upstream release
# into the given folder, and into its `stanza` folder the Ukrainian Stanza
# model the engine's stress step parses with, each from one commit; checks
# each file by SHA256, and a mismatch fails.
#
#   apps/backend/recordings/fetch-model.sh <model-dir>
set -euo pipefail

release="https://github.com/robinhad/ukrainian-tts/releases/download/v6.0.0"
# Stanza 1.15.0 (requirements.lock): its index of models and the models.
stanza_index="https://raw.githubusercontent.com/stanfordnlp/stanza-resources/c5644ef16a92917aff46dd23aa940f8fa95fe6b9/resources_1.15.0.json"
stanza_models="https://huggingface.co/stanfordnlp/stanza-uk/resolve/2e5963f7101fbb94f9e4f32bbfc2d0ef6d70bb12/models"
here="$(cd "$(dirname "$0")" && pwd)"
dir="${1:?Usage: fetch-model.sh <model-dir>}"

mkdir -p "$dir/stanza"
cd "$dir"
while read -r _ file; do
  [ -f "$file" ] || curl -fsSL --retry 3 -o "$file" "$release/$file"
done < "$here/model.sha256"
sha256sum --check --strict "$here/model.sha256"

cd stanza
while read -r _ file; do
  case "$file" in
    resources.json) url="$stanza_index" ;;
    *) url="$stanza_models/${file#uk/}" ;;
  esac
  # Not `curl --create-dirs`: its folders are closed to the user the Cron runs as.
  mkdir -p "$(dirname "$file")"
  [ -f "$file" ] || curl -fsSL --retry 3 -o "$file" "$url"
done < "$here/stanza-model.sha256"
sha256sum --check --strict "$here/stanza-model.sha256"
