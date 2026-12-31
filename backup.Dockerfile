# The image of the Backup service, built from the repository root:
# docker build --file backup.Dockerfile --tag slovo-backup .
# pg_dump must be as new as Neon's Postgres (18), so the image is Postgres's
# own, plus curl for the upload to R2 and the failure message.
# `.railway/railway.ts` names its daily command.
# The tag names the version; the digest pins the image, which Dependabot moves.
FROM postgres:19.0-bookworm@sha256:4883da92f5782327992f60b6ce96c4f20040c73bad8486cf8c40f9ed4c0b578b
RUN apt-get update -q \
    && apt-get install -yq --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --chmod=755 apps/backend/backup/backup.sh /usr/local/bin/backup
USER postgres
ENTRYPOINT []
CMD ["backup"]
