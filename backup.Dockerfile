# The image of the Backup service, built from the repository root:
# docker build --file backup.Dockerfile --tag slovo-backup .
# pg_dump must be as new as Neon's Postgres (18), so the image is Postgres's
# own, plus curl for the upload to R2 and the failure message.
# `.railway/railway.ts` names its daily command.
# The tag names the version; the digest pins the image, which Dependabot moves.
FROM postgres:18.6-bookworm@sha256:f1ea2a1a4fb7b68d4836be1fdcb8a6466a89b072158bf9d97663600538c294c5
RUN apt-get update -q \
    && apt-get install -yq --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --chmod=755 apps/backend/backup/backup.sh /usr/local/bin/backup
USER postgres
ENTRYPOINT []
CMD ["backup"]
