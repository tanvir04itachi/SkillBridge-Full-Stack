# SkillBridge Backend

NestJS 11 backend for the locally hosted SkillBridge demonstration. It currently covers accounts and login, student verification with document review, the simulated email inbox and health checks.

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
npm run test:cov
npm run audit
npm run migration:show
npm run migration:revert
```

The end-to-end tests create and replace their own databases (`skillbridge_1_e2e` and so on), so the PostgreSQL user needs permission to create databases. They never use the database named in `.env`. PostgreSQL must be running for `npm run check`, and the audit step needs an internet connection.

## Implemented endpoint groups

- Registration for students and clients, simulated email confirmation and login
- Refresh-token rotation, session list, and logout from one or all sessions
- Password recovery through the simulated inbox
- Current-user profile
- Fake university listing
- Student verification with a demo document (PDF, JPEG or PNG, up to 10 MB), resubmission, approval and rejection
- Development mail inbox
- Health and readiness checks

## Security notes

- Passwords are hashed with bcrypt. Common passwords are refused, using the [SecLists](https://github.com/danielmiessler/SecLists) 10,000-password list (MIT licence).
- Only students and clients can register. Staff accounts come from the seed.
- Six failed logins within an hour lock an account. Authentication endpoints are also limited per address and per account.
- Access tokens are JWTs.
- Refresh tokens are JWTs stored hashed in the database and sent in HttpOnly cookies. Reusing an old one closes the session.
- Changing a password ends every session immediately.
- Verification documents are checked by content, viewable only by staff, logged on every view, and deleted within 30 days of the decision.
- No real identity documents or payment details are accepted.
- `MAIL_MODE=smtp` sends real email through Nodemailer and is optional. For Gmail, use an App Password rather than a regular account password.
- Database synchronization is disabled; use migrations.
