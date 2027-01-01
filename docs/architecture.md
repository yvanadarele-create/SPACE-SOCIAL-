# Architecture

One Next.js application and one PostgreSQL database. There is no separate API server, queue or cache to operate.

```
Browser ── page (server component) ──────────────► service ──► PostgreSQL
   └────── form ──► action (checks the input) ──►  service ──► PostgreSQL
Payment company ── /api/webhooks/* ─────────────►  service ──► asks the company for the real state
Scheduler ──────── /api/cron ───────────────────►  booking, payment and privacy jobs
```

| Folder | Holds |
| --- | --- |
| `src/app/[locale]` | Pages: `(site)` public, `(auth)`, `(app)` dashboards, `admin` |
| `src/app/actions.ts` | Every form action: input rules, rate limits, then one service call |
| `src/server/services` | Business rules. **All permission checks are here**, so that no page can forget them |
| `src/server/adapters` | Payments, email, files and meetings, each behind one interface |
| `src/server/ai` | The assistants |
| `src/db/schema.ts`, `drizzle/` | Database tables and migrations |
| `messages/`, `content/legal/` | Interface texts and legal texts in both languages |

Interface texts live in `messages/en.json` and `messages/fr.json`. The compiler refuses a key that does not exist, and a test compares the two files.

## Database

- **People**: users, sessions, accounts, user_roles, profiles, seeker_preferences, consent_records, blocks
- **Mentors**: mentor_profiles, mentor_categories, mentor_skills, experience_records, portfolio_items, verification_requests, availability, availability_exceptions, saved_mentors
- **Sessions and money**: bookings, booking_events, payments, refunds, payouts, reviews, disputes
- **Messages**: conversations, conversation_members, messages, notifications
- **Running the site**: reports, support_tickets, privacy_requests, admin_actions, audit_logs, ai_interactions, rate_limits, files

Amounts are whole numbers in the smallest unit of the currency. Times are stored in UTC and shown in each person's time zone. The database itself prevents two accepted sessions from overlapping for one mentor.

## Booking states

`requested` → `accepted` → `awaiting_payment` → `confirmed` → `completed`. A request can be `declined`. A booking can be `cancelled`, `disputed` or `refunded`. A free session goes straight from accepted to confirmed. The allowed changes are listed once, in `TRANSITIONS` in `services/bookings.ts`.

## Security rules

- Passwords are hashed by Better Auth. Sessions are kept in the database and end on a password reset or suspension.
- Someone else's record answers "not found", not "forbidden", so that nobody can test which records exist.
- Administrators cannot read private conversations. They see a message only when it was reported.
- Prices, fees and amounts come from the database, never from the browser. A payment is confirmed only when the company's own API reports the same amount and currency.
- Card numbers never reach this server.
- Uploads are recognised by their content, not their name. Pictures are redrawn, which removes hidden data. Evidence is visible only to its owner and administrators.
- Payout details are encrypted, and every time an administrator opens them is recorded.
- Pages use a strict Content Security Policy.

Known limit: administrators sign in with a password only. Add a second step before the team grows.

## Assistants

Five assistants: finding mentors, mentor profiles, booking times, support, and safety checks. Each answer says it comes from software and offers a person. By default they follow written rules on our own server and nothing is sent outside.

With an AI provider, the model only helps to understand the question or to word an answer. Mentors always come from our database, contact details are removed first, and it is used only for people who agreed to it in Settings. Private messages are never sent. The safety check can open a report for an administrator, but it cannot restrict anyone.

## The homepage planet

`src/components/planet` draws the logo's planet with Three.js. The sphere, four ring bands and ten thin hoops are separate shapes (`scene.ts`); their light and colour are in `shaders.ts`; how it follows the cursor, a drag and its way back is in `motion.ts`. The code loads after the page (about 140 KB) and only on the homepage. It draws fewer pixels on slow devices, stops when it is out of sight, and follows the visitor's reduced-motion setting. Where 3D is not available, or the visitor is saving data, `public/brand/planet.webp` stays in its place. After changing the planet's look, redraw that picture with `npx tsx scripts/planet-poster.ts`.
