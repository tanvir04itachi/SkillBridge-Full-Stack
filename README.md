# SkillBridge

A micro-freelancing platform where verified university students earn money from small digital jobs, and local clients get affordable help.

> **Demo project.** SkillBridge runs entirely on your own computer. Payments are simulated and no real money ever moves.

## The problem

Students have useful skills but struggle to win their first freelance job without a track record. Small businesses, teachers and NGOs need affordable help but have little reason to trust a stranger online.

SkillBridge addresses both sides: students are verified, payment is held safely until the work is approved, and every finished contract builds a visible reputation.

## How it works

1. A student registers and submits a student ID, which a moderator reviews.
2. A client posts a small job with a budget and deadline.
3. Students find it through search or skill matching, and send bids.
4. The client awards one bid and funds a simulated escrow.
5. The student delivers the work. The client approves it, asks for a revision or raises a dispute.
6. On approval, the escrow is released to the student, less a 10% platform fee.
7. Both sides review each other.

## Main features

| Area | What it covers |
|---|---|
| Trust | Student verification, two-way reviews, disputes, reporting and blocking |
| Marketplace | Job posting, search, explainable skill matching, invitations and bidding |
| Money | Simulated wallet, escrow and double-entry ledger |
| Delivery | Versioned submissions, up to three revisions, clear deadline and cancellation rules |
| Student wellbeing | Limit on active contracts and a study-break mode for exam periods |
| Academic integrity | Tutoring is welcome; paid assignments, theses and exam help are prohibited |

## Project status

SkillBridge is under active development.

| Part | Status |
|---|---|
| Registration, login, sessions and password reset | Built |
| Student verification with moderator review | Built |
| Simulated email inbox and health checks | Built |
| Jobs, search, matching and bids | Built |
| Contracts, simulated escrow and wallet | Built |
| Reviews, disputes, messaging and admin tools | Built |
| Website: accounts, student verification, profiles, skills, job search and job posting | Built, in English and Bangla |
| Website: bids, contracts, wallet and other staff pages | Not built yet |

## Technology

| Layer | Tools |
|---|---|
| Backend | NestJS 11, TypeScript, TypeORM, JWT, Socket.IO, Swagger |
| Database | PostgreSQL 16 |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Testing | Jest, Supertest and Playwright |

Every tool is free to use. No paid service, API key, cloud account or payment card is needed.

## Run the backend

You need [Node.js 20 LTS](https://nodejs.org), [PostgreSQL 16](https://www.postgresql.org/download/) and an empty database named `skillbridge`.

```bash
git clone https://github.com/tanvir04itachi/SkillBridge-Full-Stack.git
cd SkillBridge-Full-Stack/backend
npm install
cp .env.example .env
```

Edit `.env` and set your own PostgreSQL password. Emails stay in a local simulated inbox, so no email account is needed. Then:

```bash
npm run migration:run
npm run seed
npm run start:dev
```

Open **http://localhost:4000/docs** to explore the API.

## Run the website

Keep the backend running. In a second terminal:

```bash
cd SkillBridge-Full-Stack/frontend
npm install
npm run dev
```

Open **http://localhost:3000**.

## Demo accounts

All accounts are fake and use the password `DemoPass!123`.

| Role | Email |
|---|---|
| Administrator | `admin@skillbridge.demo` |
| Moderator | `moderator@skillbridge.demo` |
| Student | `student.one@aiub.demo` |
| Client | `client.one@skillbridge.demo` |

The administrator and the moderator also need a two-factor code: run `npm run demo:code` to see it.

The [backend README](backend/README.md) lists every account and command.

## Documentation

- [Backend README](backend/README.md): setup, commands, demo accounts and security notes
- [Frontend README](frontend/README.md): pages, commands and folders
- Interactive API reference: `http://localhost:4000/docs` while the backend is running

## Using it safely

- Never upload a real identity document or enter real payment details.
- Change every secret in `.env` before using this anywhere other than your own computer.
