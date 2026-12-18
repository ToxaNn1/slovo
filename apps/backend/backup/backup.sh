#!/usr/bin/env bash
# The daily Backup of the Deployment's Postgres: a pg_dump of Neon's `main`
# branch in the custom format, checked with pg_restore --list and put into
# the private Backups bucket in R2 as `slovo-<UTC date>.dump`. The bucket's
# lifecycle rule deletes a Backup after 30 days. Neon's own history keeps
# only 6 hours on the Free plan, and this copy lives outside Neon.
# A failure sends the owner one Telegram message. `.railway/railway.ts`
# runs it once a day; docs/deploy.md has the restore steps.
#
# DATABASE_URL       the backend's (pooled) connection string; the dump
#                    connects to the unpooled host, as Neon asks for pg_dump
# R2_ACCOUNT_ID      the Cloudflare account of R2
# BACKUP_R2_BUCKET, BACKUP_R2_ACCESS_KEY_ID, BACKUP_R2_SECRET_ACCESS_KEY
#                    the private Backups bucket and a key that may write it
# TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID   where a failure is reported
set -euo pipefail

report_failure() {
  local status=$?
  echo "Backup failed (exit ${status})" >&2
  if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
    curl -sS --max-time 30 -o /dev/null \
      "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
      --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
      --data-urlencode "text=⚠️ Бекап бази за $(date -u +%F) не вдався (код ${status}). Логи: Railway → backup." ||
      true
  fi
  exit "$status"
}
trap report_failure ERR

# A missing variable is a failure the owner hears of, too.
for variable in DATABASE_URL R2_ACCOUNT_ID BACKUP_R2_BUCKET BACKUP_R2_ACCESS_KEY_ID BACKUP_R2_SECRET_ACCESS_KEY; do
  [ -n "${!variable:-}" ] || { echo "${variable} is not set" >&2; false; }
done

# Neon's pooler (PgBouncer) is no place for pg_dump: the same endpoint
# without `-pooler` is the direct connection.
direct_url=${DATABASE_URL/-pooler./.}

name="slovo-$(date -u +%F).dump"
file="$(mktemp -d)/${name}"

pg_dump --format=custom --no-owner --no-privileges --file="$file" "$direct_url"
# A dump pg_restore can't read is no Backup.
pg_restore --list "$file" >/dev/null

size=$(stat -c %s "$file")
sha=$(sha256sum "$file" | cut -d' ' -f1)
curl -sS --fail-with-body --max-time 900 --retry 3 --retry-all-errors \
  --aws-sigv4 'aws:amz:auto:s3' \
  --user "${BACKUP_R2_ACCESS_KEY_ID}:${BACKUP_R2_SECRET_ACCESS_KEY}" \
  -H "x-amz-content-sha256: ${sha}" \
  -H 'Content-Type: application/octet-stream' \
  --upload-file "$file" \
  "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BACKUP_R2_BUCKET}/${name}"

rm -f "$file"
echo "Backup ${name} stored: ${size} bytes, sha256 ${sha}"
