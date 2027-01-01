# SkillBridge Backend

NestJS 11 backend for the locally hosted SkillBridge demonstration. It covers the complete flow: accounts, student verification, jobs, bids, contracts, simulated escrow, reviews, disputes, messaging and administration.

No real university, email, payment or identity-verification service is used.

## Prerequisites

- Node.js 20 LTS recommended
- npm
- PostgreSQL 16 installed and running locally

The current development machine used for scaffolding has Node.js 24 and npm 11. The project target remains Node.js 20 LTS.

## Setup

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Start PostgreSQL 16 separately and make sure the database named by `DATABASE_NAME` exists. The default local development values are:

```env
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_NAME=skillbridge
DATABASE_USER=postgres
DATABASE_PASSWORD=1234
MAIL_MODE=mock
UPLOAD_DIR=./uploads
```

`MAIL_MODE=mock` keeps every email in the local simulated inbox, so no email account is needed. `UPLOAD_DIR` is where uploaded demo documents are stored; it is never served to the web directly.

Run the migrations and the demo seed:

```powershell
npm run migration:run
npm run seed
```

To delete all application data, reset readable ID sequences to `01`, and recreate the demo dataset while preserving the schema and migration history:

```powershell
npm run seed:reset
```

Start the API:

```powershell
npm run start:dev
```

The API is available at `http://localhost:4000/api/v1`.

- Swagger: `http://localhost:4000/docs`
- Health: `http://localhost:4000/api/v1/health`
- Readiness: `http://localhost:4000/api/v1/health/readiness`
- Development mail inbox: `GET /api/v1/dev/mail-inbox` as an administrator

## Demo credentials

All seeded accounts use the password `DemoPass!123`.

| Role | Email |
|---|---|
| Administrator | `admin@skillbridge.demo` |
| Moderator | `moderator@skillbridge.demo` |
| Verified student | `student.one@aiub.demo` |
| Verified student | `student.two@sbit.demo` |
| Verified student | `student.three@example.test` |
| Client | `client.one@skillbridge.demo` |
| Client | `client.two@skillbridge.demo` |
| Pending student | `pending.student@example.test` |
| Rejected student | `rejected.student@example.test` |

The administrator and the moderator must also enter a two-factor code. Print the current codes with:

```powershell
npm run demo:code
```

Each code works once, so wait for the next one before you sign in to the same account again. The seed also creates jobs and contracts in every state, with reviews, messages and wallet balances.

## Useful commands

```powershell
npm run check           # every check below, in one command
npm run build
npm run typecheck
npm run format
npm run format:check
npm run lint
npm test                # unit tests
npm run test:e2e        # end-to-end tests
npm run test:cov        # all tests together, with coverage limits
npm run test:load       # speed targets
npm run audit
npm run migration:show
npm run migration:revert
```

The end-to-end tests create and replace their own databases (`skillbridge_1_e2e` and so on), so the PostgreSQL user needs permission to create databases. They never use the database named in `.env`. PostgreSQL must be running for `npm run check`, and the audit step needs an internet connection.

## Implemented endpoint groups

The full list, with examples, is in Swagger at `http://localhost:4000/docs`.

- **Accounts:** registration, simulated email, login with lockout, token rotation, sessions, two-factor login, deletion
- **Students:** verification, profiles, skills, quizzes, certificates, study breaks, alumni access
- **Jobs:** drafts, publishing, content check, search, matching with reasons, invitations, bids
- **Contracts:** award, escrow, submissions, revisions, extensions, cancellation, automatic deadlines
- **Virtual money:** wallet, double-entry ledger, simulated payment gateway, withdrawals
- **Trust:** reviews from both sides, disputes, reports, moderation, blocking, suspension
- **Communication:** messages, notifications, live updates over Socket.IO at `/realtime`
- **Administration:** settings, analytics with CSV export, audit log, reconciliation, failed background work

## Backup and restore

```powershell
npm run db:backup                          # writes a dump to backups/
npm run db:restore -- backups/<file>.dump  # stop the backend first
```

A restore keeps the former database under a new name and then applies newer migrations. Set `PG_BIN` in `.env` if the PostgreSQL programs are not in your `PATH`. Backups hold all data, so never publish them.

## Speed targets

`npm run test:load` fills a separate database (`skillbridge_load`) with 10,000 jobs and sends requests for 50 users at the same time. It takes about a minute and fails when a target is missed.

| Measured at the 95th percentile | Target |
|---|---|
| Job search | 500 ms |
| Other reads | 300 ms |
| Escrow funding and release | 1000 ms |

## Security notes

- Passwords are hashed with bcrypt. Common passwords are refused, using the [SecLists](https://github.com/danielmiessler/SecLists) 10,000-password list (MIT licence).
- Only students and clients can register. Staff accounts come from the seed.
- Six failed logins within an hour lock an account. Authentication endpoints are also limited per address and per account.
- Staff must use two-factor login. Two-factor secrets and payout accounts are encrypted with AES-256-GCM.
- Access tokens are JWTs.
- Every money operation is one database transaction, needs an idempotency key, and writes a balanced ledger entry.
- Refresh tokens are JWTs stored hashed in the database and sent in HttpOnly cookies. Reusing an old one closes the session.
- Changing a password ends every session immediately.
- Verification documents are checked by content, viewable only by staff, logged on every view, and deleted within 30 days of the decision.
- No real identity documents or payment details are accepted.
- `MAIL_MODE=smtp` sends real email through Nodemailer and is optional. For Gmail, use an App Password rather than a regular account password.
- Database synchronization is disabled; use migrations.
