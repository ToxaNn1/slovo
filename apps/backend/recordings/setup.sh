#!/usr/bin/env bash
# Creates the Python 3.10 environment of the Recordings generator from its
# lockfiles: CPU-only torch, the tools that build the packages with no wheel,
# then every other package. Each file is checked by the SHA256 of its
# lockfile, and nothing is resolved past them. The packages that come from git
# are pinned by commit and built with the locked tools.
#
#   apps/backend/recordings/setup.sh <venv-dir>
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
venv="${1:?Usage: setup.sh <venv-dir>}"

uv venv --clear --python 3.10 "$venv"
export VIRTUAL_ENV="$venv"
uv pip install --no-deps --require-hashes \
  --index-url https://download.pytorch.org/whl/cpu -r "$here/requirements-torch.lock"
uv pip install --no-deps --require-hashes -r "$here/requirements-build.lock"
uv pip install --no-deps --require-hashes --no-build-isolation -r "$here/requirements.lock"
uv pip install --no-deps --no-build-isolation \
  "num2words @ git+https://github.com/savoirfairelinux/num2words.git@3e39091d052829fc9e65c18176ce7b7ff6169772" \
  "ukrainian-accentor @ git+https://github.com/egorsmkv/ukrainian-accentor.git@5b7971c4e135e3ff3283336962e63fc0b1c80f4c" \
  "ukrainian-tts @ git+https://github.com/robinhad/ukrainian-tts.git@ffbd0673bab13c3a8c5040e494653d1e549e141f"
