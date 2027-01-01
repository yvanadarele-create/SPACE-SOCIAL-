# Configuration

Settings are environment variables. On your computer they come from `.env`, which Git ignores. On a server, set them in the hosting provider's secret settings. The server checks them when it starts, and stops with a clear message if one is missing or unsafe.

## Basics

| Name | Meaning |
| --- | --- |
| `APP_ENV` | `development`, `test`, `staging` or `production`. Production refuses test payments, demo data, unsent email and plain http |
| `APP_URL` | Public address of the site, without a final slash |
| `DATABASE_URL`, `DATABASE_SSL` | PostgreSQL address. Set SSL to `true` when the database is reached over the internet |
| `AUTH_SECRET` | Signs sessions. Changing it signs everyone out |
| `ENCRYPTION_KEY` | 64 hex characters. Protects payout details. **If you lose it, saved payout details cannot be read.** Keep a copy apart from the backups |
| `CRON_SECRET` | Password of the scheduled jobs |
| `TRUST_PROXY_HOPS` | How many proxies stand in front of the server. Rate limits use it to find the visitor's address. See [deployment](deployment.md) |

## Business rules

| Name | Meaning |
| --- | --- |
| `PLATFORM_FEE_BPS` | Commission in hundredths of a percent. `1500` is 15%. Only the starting value: an administrator changes it on the site under Commission, for new bookings |
| `MENTOR_REVIEW_REQUIRED` | `true`: an administrator approves each mentor's first publication |

These are in the code: full refund up to 24 hours before (`services/bookings.ts`), 7 days on hold before a payout, 7 days to open a dispute, and how long data is kept (`RETENTION` in `services/privacy.ts`). If you change one, change the legal texts too.

## Payments

`PAYMENT_PROVIDERS` is a list in order of preference. The first one that supports the mentor's currency is used.

**Paystack (XOF).** Set `PAYSTACK_SECRET_KEY` and `PAYSTACK_WEBHOOK_SECRET`. The second is the signing secret (`whsec_...`) from Developers, API configuration, Webhook Signing Secrets, not the secret key. Add the webhook address `https://your-site/api/webhooks/paystack`.

**Stripe (USD, EUR).** Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Add the webhook address `https://your-site/api/webhooks/stripe` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `refund.created`, `refund.updated` and `refund.failed`.

Both were written from the companies' documentation and tested with simulated answers. They have **not** been run against a real account. Before launch, use the company's test keys on staging and try a payment, a failed payment, a refund, and a webhook sent twice.

Payouts to mentors are recorded, not sent: an administrator makes the transfer, enters its reference under Transactions, and marks it as paid only after the bank or operator confirmed it. If the transfer was made with Paystack and carries the same reference, its `transfer.success`, `transfer.failed` and `transfer.reversed` webhooks do this by themselves.

Under Transactions, the money book adds up every payment, refund, commission and payout, and lists records that disagree. Compare it with the payment company's own statement each month.

## Email

`EMAIL_PROVIDER` is `log` (printed only), `smtp` with `SMTP_URL`, or `brevo` with `BREVO_API_KEY`. Set `EMAIL_FROM` to an address on your own domain, and add the SPF and DKIM records your provider gives you. People must confirm their address when real email is on.

## Files

`STORAGE_PROVIDER` is `local` with `STORAGE_LOCAL_DIR`, `vercel-blob` with a private store connected to the Vercel project, or `s3` with the `S3_*` settings for any compatible service. The bucket must be private: the site checks permissions and then sends the file itself.

## Meetings

`livekit` is the site's own video room. Only the two people of a confirmed session can enter, from 15 minutes before to 30 minutes after it. Each entry uses a pass that ends after 10 minutes and that is never shown in a page. Set `LIVEKIT_URL` (`wss://...`), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` from a [LiveKit Cloud](https://livekit.io) project or your own LiveKit server. Recording is never started by this site.

`manual` uses the mentor's own link, from a fixed list of meeting services. `jitsi` creates a private room address on `MEETING_BASE_URL` for each session.

## Assistants

`AI_PROVIDER=rules` needs nothing else and sends nothing outside. To use a model, set `AI_API_KEY` and `AI_MODEL` with:

- `anthropic`, for example with the model `claude-opus-5-6`. That model requires the provider to keep data for 30 days, so say so in your privacy policy
- `openai`, for any service that offers the same interface, with its address in `AI_BASE_URL`

If the provider fails or is slow, the written rules answer instead.

## Shown to visitors

`OPERATOR_NAME`, `OPERATOR_ADDRESS` and `CONTACT_EMAIL` appear in the legal pages. `LEGAL_REVIEWED=true` removes the "draft" note: use it only when a lawyer has approved the texts. `ERROR_WEBHOOK_URL` is explained in [deployment](deployment.md).
