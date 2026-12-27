#!/usr/bin/env bash
# Creates the Python 3.12 environment of the Recordings generator's HolosTTS
# engine from its lockfile: ONNX Runtime has no wheels for the 3.10 that
# ukrainian-tts is locked to (setup.sh), so the engine has a Python of its own.
# The lockfile lists every package the engine runs on a CPU and nothing is
# resolved past it: off macOS holos-tts-onnx asks for onnxruntime-gpu and the
# gigabytes of CUDA, which the Recordings service has no use for. Each file is
# checked by the lockfile's SHA256; ipa-uk comes from git, pinned by commit and
# built with the locked setuptools.
#
#   apps/backend/recordings/setup-holos.sh <venv-dir>
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
venv="${1:?Usage: setup-holos.sh <venv-dir>}"

uv venv --clear --python 3.12 "$venv"
export VIRTUAL_ENV="$venv"
uv pip install --no-deps --require-hashes -r "$here/requirements-holos.lock"
uv pip install --no-deps --no-build-isolation \
  "ipa-uk @ git+https://github.com/patriotyk/ipa-uk.git@3faf05ec50fd4880965b6c76f8e479a4f82117f5"
