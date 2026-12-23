# Hackforge

**A private command center for running multiple hackathons, teams, projects, and deadlines.**

Hackforge gives an administrator a global view of progress while each team works in its own hackathon workspace. It combines member access, project and task tracking, dependencies, announcements, notifications, and deadline monitoring in one web app.

## Contents

- [What it does](#what-it-does)
- [Technology](#technology)
- [Requirements](#requirements)
- [Run locally](#run-locally)
- [Environment variables](#environment-variables)
- [Deploy to Vercel](#deploy-to-vercel)
- [Tests](#tests)
- [Project layout](#project-layout)

## What it does

### Public discovery and private workspaces

- The landing page lists hackathons made public by the administrator.
- Every hackathon has a separate team login and workspace.
- Members sign in with their name and an administrator-issued access code.
- Workspace data includes projects, tasks, member assignments, activity, announcements, and notifications.

### Administrator command center

- View hackathon, member, project, and task totals across the installation.
- Review work across hackathons and filter or sort it by status, priority, project, member, and deadline.
- See deadline buckets and hackathon health indicators.
- Issue, regenerate, revoke, and reactivate member access codes. A code is revealed when issued or regenerated; the stored credential is hashed.
- Create and manage hackathons, teams, projects, and announcements.

### Project and task management

- Track multiple projects within a hackathon, with completion and estimated-effort progress.
- Use a Kanban board, task list, member-specific task view, and development timeline.
- Assign priorities, deadlines, estimated hours, and owners.
- Link prerequisite tasks. The dependency service identifies blocked work and rejects circular dependencies.
- Review workload, task activity, and notifications, including deadline reminders.

### Interface

- Dark and light themes with saved preference and reduced-motion support.
- Responsive interface with a command palette (`Ctrl+K` or `⌘K`).
- Optional browser notifications.

## Technology

- **Client:** HTML, CSS, and vanilla JavaScript ES modules; GSAP and Lucide
- **Server:** Node.js 20+, Express
- **Database:** MongoDB with Mongoose
- **Authentication:** bcryptjs, JWT, and HTTP-only cookies
- **Hosting:** Vercel static output plus an Express serverless function, or a Node server

## Requirements

- Node.js 20 or later and npm
- A MongoDB connection string
- An administrator username and bcrypt password hash

## Run locally

1. Install packages:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD_HASH`. See [Environment variables](#environment-variables).

3. Generate the administrator password hash. The script prompts for a password and prints a hash to place in `.env`:

   ```bash
   npm run hash-password
   ```

4. Build the browser vendor asset and start the server:

   ```bash
   npm run build
   npm run dev
   ```

5. Open `http://localhost:5000`. The public page is at `/`; administrator sign-in is at `/admin/login`. Hackathon team sign-in links use `/h/<slug>/login`.

For a normal non-watch server process, use `npm start`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string. |
| `JWT_SECRET` | Yes | Secret used to sign sessions; use a long, random value. |
| `ADMIN_USERNAME` | Yes | Username for the single administrator account. |
| `ADMIN_PASSWORD_HASH` | Yes | bcrypt hash generated with `npm run hash-password`. |
| `NODE_ENV` | No | Set to `production` when deployed. |
| `PORT` | No | Local server port; defaults to `5000`. |
| `CLIENT_ORIGIN` | No | Allowed client origin when frontend and API are hosted separately. |
| `JWT_EXPIRES_IN` | No | Member session lifetime; example default is `7d`. |
| `ADMIN_JWT_EXPIRES_IN` | No | Admin session lifetime; example default is `12h`. |
| `COOKIE_SAME_SITE` | No | Cookie SameSite setting; example default is `lax`. |
| `COOKIE_SECURE` | No | Secure-cookie override, useful for split-origin hosting. |
| `DEADLINE_CHECK_INTERVAL_MINUTES` | No | Local deadline reminder sweep interval; example default is `30`. |

Use your own database credentials and secrets. Keep `.env` out of version control.

## Deploy to Vercel

The included `vercel.json` runs `npm run build`, serves `public/`, and sends `/api/*` requests to `api/index.js`.

1. Import the repository into Vercel or deploy with `npx vercel --prod`.
2. Add `MONGODB_URI`, `JWT_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD_HASH` to the project environment variables. Set `NODE_ENV=production`.
3. Ensure MongoDB network access permits connections from your deployment environment.
4. Deploy. Vercel runs the configured build and serves the app and API from the same project.

For a split frontend/API deployment, set `CLIENT_ORIGIN` and review the cookie settings (`COOKIE_SAME_SITE` and `COOKIE_SECURE`) for the domains in use.

## Tests

```bash
# Core unit and behavior tests
npm test

# API tests using MongoDB
npm run test:db
```

The database suite can use `TEST_MONGODB_URI` or `mongodb-memory-server` (declared as a development dependency).

## Project layout

```text
api/                   Vercel serverless entry point
public/                Browser app shell, styles, and JavaScript modules
  css/                 Design tokens, base styles, components, and views
  js/core/             API client, router, theme, notifications, UI utilities
  js/views/            Landing, authentication, workspace, and admin views
scripts/               Vendor asset build and password hash utility
server/                Express app and local server
  config/              Environment and MongoDB setup
  middleware/          Authentication, rate limiting, uploads, DB checks
  models/              MongoDB/Mongoose schemas
  routes/              Public, auth, admin, workspace, and notification APIs
  services/            Task intelligence, dependencies, activity, reminders
tests/                 Core and API test suites
```
