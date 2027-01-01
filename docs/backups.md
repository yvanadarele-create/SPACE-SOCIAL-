# Backups

Use your host's automatic daily database backups, and also keep your own copy with another company. You need `pg_dump` and `psql` of the same major version as the database, or newer.

## Save

```bash
DATABASE_URL=... STORAGE_LOCAL_DIR=/data npm run backup -- /safe/place
```

This writes `database.dump`, and `files.tar.gz` when files are kept on the same machine. With `s3`, turn on versioning in the bucket instead. The command fails if the dump cannot be read back.

Run it every day and before each release. Backups hold personal data: encrypt the place where you keep them, limit who can open it, and delete them after 30 days. Otherwise people who deleted their account would stay in them. Keep `ENCRYPTION_KEY` somewhere else, because payout details cannot be read without it.

## Restore

Always restore into a new, empty database. The command refuses any other.

```bash
createdb space_social_restored
TARGET_DATABASE_URL=postgresql://.../space_social_restored TARGET_STORAGE_DIR=/data-restored \
  npm run restore -- /safe/place/20270101T000000Z
```

1. Compare the numbers of accounts and bookings that it prints with what you expect.
2. Run `DATABASE_URL=...restored npm run db:migrate`.
3. Point the site at the restored database, and keep the old one until you are sure.
4. Run `npm run cron`. It checks unfinished payments with the payment company and erases accounts whose deletion was due.
5. Compare recent payments with the payment company's own list. Payments made after the backup must be added by hand.

Rehearse this every three months and write down how long it took.
