# SkillBridge frontend

The website of SkillBridge, in English and Bangla. Built with Next.js 16, React 19, TypeScript and Tailwind CSS.

## What is ready

| Page                                                   | Address                                         |
| ------------------------------------------------------ | ----------------------------------------------- |
| Landing page, how it works, terms, privacy             | `/`, `/how-it-works`, `/terms`, `/privacy`      |
| Registration and email confirmation                    | `/register`, `/confirm-email`                   |
| Login and password reset                               | `/login`, `/forgot-password`, `/reset-password` |
| Job search and job page                                | `/jobs`, `/jobs/JOB-01`                         |
| Jobs of a client, and the form in four steps           | `/client/jobs`, `/client/jobs/new`              |
| Account overview and signed-in devices                 | `/dashboard`                                    |
| Student verification                                   | `/student/verification`                         |
| Verification queue for moderators and administrators   | `/admin/verification`                           |
| Student profile and skills                             | `/student/profile`, `/student/skills`           |
| Organisation profile of a client                       | `/client/profile`                               |
| Public student profile, and client profile for members | `/students/STU-01`, `/clients/CLI-01`           |
| Certificates and proposed skills, for staff            | `/admin/skill-reviews`                          |
| Skill list for administrators                          | `/admin/skills`                                 |
| Simulated inbox for administrators                     | `/dev/mail-inbox`                               |
| Demo accounts                                          | `/dev/demo-accounts`                            |

Bids, contracts, wallet and the other staff pages are not built yet. Their API can be tried at `http://localhost:4000/docs`.

## Run it

Start the [backend](../backend/README.md) first. Then, in this folder:

```bash
npm install
npm run dev
```

Open **http://localhost:3000** and choose **Demo accounts** at the bottom of the page. If the backend runs at another address, copy `.env.example` to `.env.local` and change it there.

New accounts must confirm their email. No real email is sent: log in as the administrator, open **Simulated inbox**, and follow the link in the message. The two-factor codes of the administrator and the moderator come from `npm run demo:code` in the backend folder.

## Commands

| Command                                                     | Purpose                                       |
| ----------------------------------------------------------- | --------------------------------------------- |
| `npm run dev`                                               | Start for development                         |
| `npm run build`, `npm start`                                | Build and start the finished website          |
| `npm run check`                                             | Every check below, one after another          |
| `npm run format:check`, `npm run lint`, `npm run typecheck` | Code checks                                   |
| `npm run test:e2e`                                          | Browser tests on a desktop and a phone screen |

The browser tests need the backend's packages and `.env`. They start their own backend with a separate database, `skillbridge_browser_e2e`, which is created again for every run. Install the browser once with `npx playwright install chromium`.

## Where things are

| Folder              | Content                                           |
| ------------------- | ------------------------------------------------- |
| `src/app`           | Pages                                             |
| `src/components`    | Shared buttons, fields, tables, header and footer |
| `src/features`      | Parts that belong to one feature, such as login   |
| `src/i18n/messages` | All texts, in `en.json` and `bn.json`             |
| `src/lib`           | API client, session, forms and money formatting   |
| `e2e`               | Browser tests                                     |

## Rules that the tests check

- Every page works on small and large screens, and passes automatic accessibility checks in both languages.
- A page loads at most 200 KB of scripts. The API client and the form rules are therefore loaded only when they are needed.
- A busy or unreachable backend never logs anyone out. The page offers to try again.
- The access token stays in memory. The refresh token is in a cookie that scripts cannot read.
