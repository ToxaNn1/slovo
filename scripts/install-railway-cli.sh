#!/usr/bin/env bash
# Puts the Railway CLI's binary next to the @railway/cli wrapper the lockfile
# pins, for the deploy jobs. The package's own postinstall (off in
# pnpm-workspace.yaml) would download it with no checksum; this downloads the
# same release asset and refuses it unless its sha256 is the pinned one.
# Bumping @railway/cli means updating VERSION and SHA256 here.
set -euo pipefail

VERSION=5.71.0
TRIPLE=x86_64-unknown-linux-musl
SHA256=2e682fd2ddf8d6fdf9e46d9d99d99646ff0022a6abb0c2bca93011348a269fb9

package=node_modules/@railway/cli
if [[ ! -f "$package/package.json" ]]; then
  echo "::error::@railway/cli is not installed: run pnpm install --frozen-lockfile first (a ref from before #2734 has no pinned Railway CLI)" >&2
  exit 1
fi
installed=$(node -p "require('./$package/package.json').version")
if [[ "$installed" != "$VERSION" ]]; then
  echo "::error::@railway/cli is $installed in the lockfile but scripts/install-railway-cli.sh pins $VERSION" >&2
  exit 1
fi

archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
curl -fsSL -o "$archive" \
  "https://github.com/railwayapp/cli/releases/download/v$VERSION/railway-v$VERSION-$TRIPLE.tar.gz"
echo "$SHA256  $archive" | sha256sum --check --strict --quiet -
tar -xzf "$archive" -C "$package/bin" railway
"$package/bin/railway" --version
