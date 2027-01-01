# Testing

```bash
createdb space_social_test --owner space && createdb space_social_e2e --owner space
npm run check                                 # types, code style, server tests
npx playwright install chromium               # once
npm run build && npm run test:e2e             # browser tests
```

To use other databases, set `TEST_DATABASE_URL` and `E2E_DATABASE_URL`. **The server tests empty their database.** Both refuse a database whose name does not contain "test" (or "e2e").

**Server tests** (`tests/integration`) run the real services on a real database:

- Seekers: sign-up, search, booking, payment, cancellation rules, messages, reviews, export, deletion
- Mentors: onboarding, approval, evidence, hours, requests, earnings, payouts, disputes
- Security: other people's records, every admin function, role escalation, changed prices and amounts, forged webhooks, harmful uploads, rate limits, sessions after a reset or suspension
- Assistants: fitting recommendations, no invented facts, no private data, handing over to a person
- Texts: both languages are complete

**Browser tests** (`tests/e2e`) click through the site on computer and phone sizes: two new accounts, mentor approval, booking, a failed and a successful payment, messages, review, export and account deletion. A second test covers changes of time, refunds, disputes, payouts, evidence, reports, blocking, support and suspension. They check each page for accessibility problems, sideways scrolling and dead links. `SHOTS=folder` keeps a picture of each page.

GitHub runs all of this for each pull request (`.github/workflows/checks.yml`).

**Not covered**: real payments, real email delivery, S3 storage and outside AI models. Try these on staging.
