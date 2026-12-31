# SkillBridge Backend

NestJS 11 backend for the locally hosted SkillBridge demonstration. This first milestone implements the application foundation, authentication, mock email inbox and simulated student verification.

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
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=
MAIL_PASS=
MAIL_FROM=""
MAIL_SECURE=false
MAIL_MODE=mock
```

`.env.example` currently sets `MAIL_MODE=smtp`. Change it to `mock` in your `.env` so that emails stay in the local simulated inbox and no email account is needed.

Run the initial migration and demo seed:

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
npm run build
npm run format
npm run format:check
npm run lint
npm test
npm run test:cov
npm run migration:show
npm run migration:revert
```

## Implemented endpoint groups

- Registration, simulated email confirmation and login
- Refresh-token rotation and logout
- Password recovery through the simulated inbox
- Current-user profile
- Fake university listing
- Student verification submission, resubmission, approval and rejection
- Development mail inbox
- Health and readiness checks

## Security notes

- Passwords are hashed with bcrypt.
- Access tokens are JWTs.
- Refresh tokens are JWTs stored hashed in the database and sent in HttpOnly cookies.
- No real identity documents or payment details are accepted.
- `MAIL_MODE=smtp` uses Nodemailer for confirmation and password-reset emails. For offline demo use, set `MAIL_MODE=mock`. For Gmail, use an App Password rather than a regular account password.
- Database synchronization is disabled; use migrations.
