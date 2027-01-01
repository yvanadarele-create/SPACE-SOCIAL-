# Deployment

Any host that runs a Docker image or Node.js 22 next to PostgreSQL 16 works. Run two separate sites, each with its own database and secrets:

- **Staging** (`APP_ENV=staging`): test payment keys, for trying each change
- **Production** (`APP_ENV=production`): real keys

Never copy real people's data to staging.

## Any host

```bash
docker build -t space-social .
docker run --env-file production.env space-social sh -c "npm run db:migrate && npm run db:seed"   # before each release
docker run -p 3000:3000 --env-file production.env -v space-files:/data space-social
```

- Put an https proxy in front of the server. It must not buffer `/api/live`, which stays open for up to 5 minutes.
- The container listens on `0.0.0.0`. Do not set it to `127.0.0.1`: Next.js then redirects for ever behind a proxy. `BIND_ADDRESS` changes it if you must.
- With `STORAGE_PROVIDER=local`, set `STORAGE_LOCAL_DIR=/data` and give `/data` a lasting disk that the `node` user can write to. To run several copies of the server, use `s3`.

## Render

`render.yaml` describes the site, a database, a disk and the scheduled jobs. In Render, choose New, then Blueprint, and select this repository. It asks for the values that only you know. `ENCRYPTION_KEY` must come from `openssl rand -hex 32`. Check the prices that Render shows before you confirm. The file starts a staging site. After the first release, upload a photo to check that the disk can be written to. For production, create a second Blueprint with other names and real keys.

## Scheduled jobs

Every 15 minutes, run `npm run cron`, or send the request yourself:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron
```

Without it there are no reminders, old requests do not expire, unfinished payments are not checked again, and deleted accounts are not erased. Ask your host to warn you when this job fails.

## The visitor's address

Rate limits need `TRUST_PROXY_HOPS` to match your host. If it is too low, all visitors share one limit. If it is too high, someone can invent addresses to avoid limits. Ask your host how many proxies add to `X-Forwarded-For`. To check on staging, sign out, send the contact form from two networks, and look at the newest keys in the `rate_limits` table: each should hold the address of one network, and a made-up `X-Forwarded-For` header must not change it.

## Monitoring and errors

- **Uptime**: have a monitor open `/api/health` every minute. It answers 503 when the database cannot be reached.
- **Logs**: one JSON object per line. Search for `"level":"error"`. Secrets and message texts are not logged.
- **Errors**: server errors are logged as `request.failed` with a `digest`. Set `ERROR_WEBHOOK_URL` to a Slack or Discord incoming webhook to be told about them, at most once every 10 minutes for each kind.
- **Security**: sign-ins, role changes, suspensions and payouts are in the admin area under Security log.

## Before launch

1. `OPERATOR_NAME`, `OPERATOR_ADDRESS` and `CONTACT_EMAIL` are set, and a lawyer has approved the legal texts.
2. The payment tests in [configuration](configuration.md) pass on staging with the company's test keys.
3. Two people on two networks held a session in the video room, one of them on a phone.
4. A real confirmation email arrives, and not in spam.
5. A backup was restored once into an empty database. See [backups](backups.md).
6. The scheduled jobs and the uptime monitor run.
7. Only the right people are administrators.

## Going back

Deploy the previous version. Migrations only move forward, so write them in a way the previous version can live with: add first, remove in a later release. Make a backup before any migration that removes something.
