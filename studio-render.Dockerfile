# The image of `studio-render` (spec #2242, ADR 0219), built from the
# repository root: docker build --file studio-render.Dockerfile --tag slovo-studio-render .
# It renders a Scenario, or an uploaded video with our overlay, with Remotion:
# its compositions in packages/studio-scenes, bundled on the first job, Chrome
# Headless Shell and Remotion's own ffmpeg. It keeps no state; the backend
# wakes it over Railway's private network. `.railway/railway.ts` names it.
# The tag names the version; the digest pins the image, which Dependabot moves.
FROM node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS base
ENV NODE_ENV=production \
    COREPACK_HOME=/usr/local/share/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    CI=true
# The libraries Chrome Headless Shell needs on Debian (Remotion's Linux list).
RUN apt-get update -q \
    && apt-get install -yq --no-install-recommends \
      ca-certificates libnss3 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libgbm1 \
      libasound2 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 \
      libpango-1.0-0 libcairo2 libcups2 fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app

# The install sees the whole workspace, as the lockfile needs, and installs
# studio-render's production dependencies alone. Remotion downloads its
# Chrome Headless Shell here, into studio-render's node_modules, so a job
# never waits on a download.
FROM base AS install
COPY . .
RUN pnpm install --frozen-lockfile --prod \
      --filter @slovo/studio-render... --filter '!@slovo/config'
WORKDIR /app/apps/studio-render
RUN node --input-type=module \
      -e "import { ensureBrowser } from '@remotion/renderer'; await ensureBrowser();"

# The image keeps studio-render, the two workspace packages it renders with,
# the Edition's files studio-scenes draws with (ADR 0223) and their installs:
# no other app and no package store.
FROM base
COPY --from=install /usr/local/share/corepack /usr/local/share/corepack
COPY --from=install /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=install /app/node_modules node_modules
COPY --from=install /app/packages/contracts packages/contracts
COPY --from=install /app/packages/studio-scenes packages/studio-scenes
COPY --from=install /app/editions/uk/tokens.json editions/uk/tokens.json
COPY --from=install /app/editions/uk/decor editions/uk/decor
COPY --from=install /app/editions/uk/assets/fonts editions/uk/assets/fonts
# studio-render writes its webpack cache under its own node_modules.
COPY --from=install --chown=node:node /app/apps/studio-render apps/studio-render

WORKDIR /app/apps/studio-render
USER node
ENV PORT=8790
EXPOSE 8790
# The server itself, not pnpm, takes the host's SIGTERM.
CMD ["node", "--import", "tsx", "src/main.ts"]
