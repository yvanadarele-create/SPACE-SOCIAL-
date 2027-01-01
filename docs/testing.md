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
- Marketplace: contact sharing in every kind of text, second looks, repeated attempts without suspension, delivered and read, live news, files, commission history, where each share of money is, payout confirmation, repeated webhooks, the money book, free-time search, and who may enter the video room
- Assistants: fitting recommendations, no invented facts, no private data, handing over to a person
- Texts: both languages are complete

**Browser tests** (`tests/e2e`) click through the site on computer and phone sizes: two new accounts, mentor approval, booking, a failed and a successful payment, messages, review, export and account deletion. A second test covers changes of time, refunds, disputes, payouts, evidence, reports, blocking, support and suspension. They check each page for accessibility problems, sideways scrolling and dead links. `SHOTS=folder` keeps a picture of each page.

**Video room.** `room.spec.ts` holds a real call between two browsers and runs only when a video server is there. Download [livekit-server](https://github.com/livekit/livekit/releases), then:

```bash
livekit-server --dev
LIVEKIT_URL=ws://127.0.0.1:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret npx playwright test room --project=computer
```

GitHub runs all of this for each pull request (`.github/workflows/checks.yml`).

**Not covered**: real payments, real email delivery, S3 storage, LiveKit Cloud and outside AI models. Try these on staging.
