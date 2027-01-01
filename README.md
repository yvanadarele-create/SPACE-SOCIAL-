# Space Social

A trusted marketplace connecting people seeking knowledge with experienced mentors through secure on-platform conversations, bookings, and paid mentoring sessions.

People can be Seekers, Mentors, or both with one account. Seekers find a mentor, ask for a time, pay after the mentor accepts, meet, and leave a review. Mentors publish their experience, set prices and hours, and follow their earnings. Administrators check applications and evidence, handle reports and disputes, and record payouts. The site is in English and French.

## Run it on your computer

You need Node.js 22.12 or later and PostgreSQL 16.

```bash
npm install
createuser space --pwprompt          # the example file expects the password "space"
createdb space_social --owner space
cp .env.example .env                 # then fill in AUTH_SECRET, ENCRYPTION_KEY and CRON_SECRET:
openssl rand -hex 32                 # run once for each of the three
npm run db:migrate && npm run db:seed
npm run dev                          # http://localhost:3000
```

Emails are printed in the terminal, and payments are simulated, until you connect real services.

**Example profiles.** `npm run db:demo` fills an empty development database with invented people, all marked "(demo)". It prints their password, or uses `DEMO_PASSWORD`. Set `SHOW_DEMO_NOTICE=true` to show a notice on every page. Both are refused in production.

**First administrator.** Create an account on the website, then run `npm run admin:grant -- person@example.com` on the server. There is no way to become an administrator through the website.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build`, `npm start` | Production build, and the server that runs it |
| `npm run check` | Types, code style, and the server tests |
| `npm run test:e2e` | Browser tests on computer and phone sizes, after a build |
| `npm run db:migrate`, `npm run db:seed` | Update the database, and add the 10 areas of expertise |
| `npm run db:generate` | Write a migration after changing `src/db/schema.ts` |
| `npm run backup`, `npm run restore` | See [backups](docs/backups.md) |
| `npm run cron` | Run the scheduled jobs once |

## Guides

- [Architecture](docs/architecture.md): how the parts fit together, the database, and the security rules
- [Configuration](docs/configuration.md): every setting, and how to connect payments, email, files and AI
- [Deployment](docs/deployment.md): staging, production, scheduled jobs, monitoring and error alerts
- [Backups](docs/backups.md): saving and restoring
- [Testing](docs/testing.md): what the tests cover and how to run them

The legal texts in `content/legal` are drafts. A qualified lawyer must review them before launch.
