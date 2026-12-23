<div align="center">

# HACKFORGE

**Private Multi-Hackathon Command Center & Engineering Operations OS**

*Isolated team workspaces · Deterministic task intelligence · Global admin oversight · Dual Obsidian Dark & Porcelain Light themes · Vercel-ready*

</div>

---

## Overview

**HACKFORGE** is a private, full-stack hackathon management operating system engineered for teams juggling multiple hackathons, projects, deadlines, and contributors simultaneously.

Unlike generic to-do boards, HACKFORGE gives **one central administrator** complete cross-hackathon visibility while keeping **every hackathon workspace strictly isolated** with its own team members, permanent hashed access codes, projects, tasks, dependency graph, activity trail, announcements, and uploaded logo branding.

---

## Core Capabilities

### 1. Three Isolated Environments
- **Public Hackathon Discovery (`/`)**: Dark-first & light-adaptive showcase displaying publicly listed hackathons, logos, institutions, team names, project ideas, member counts, and live completion rings controlled by the administrator.
- **Dedicated Team Login & Workspace (`/h/:slug/login` → `/h/:slug/overview`)**: Hackathon-specific authentication using normalized lowercase first names and permanent, cryptographically generated access codes.
- **Private Administrator Command Vault (`/admin/login` → `/admin/command-center`)**: Single-operator vault protected by environment-configured bcrypt password hashes, rate limiting, and HTTP-only JWT cookies.

### 2. Global Administrator Command Center
- **Cross-Hackathon Telemetry**: Real-time totals for active/completed hackathons, active members, projects, pending/in-progress/blocked/overdue tasks, and global completion rate.
- **Pending Work Across Hackathons**: Unified cross-hackathon task table filterable by hackathon, project, member, priority, status, and deadline bucket, with sorting by urgency score, nearest deadline, overdue first, priority, or recent updates.
- **Global Deadline Monitoring**: Dynamic buckets for Overdue, Due Today, Due Tomorrow, Within 3 Days, Within 7 Days, and Upcoming Hackathon Deadlines.
- **Hackathon Health Overview**: Transparently computed health status (`On Track`, `Needs Attention`, `At Risk`, `Completed`) based on completion rate, overdue tasks, critical blockers, and deadline proximity.
- **Needs Your Attention Alerts**: Automated detection of overdue critical tasks, overloaded team members, projects with multiple blocked tasks, approaching hackathon deadlines, and stale tasks nearing deadlines.
- **Member Credentials Vault**: One-time secure code reveal during issuance, masked hints (`TF-••••2Q`), credential regeneration, instant revocation, and controlled reactivation.

### 3. Workspace & Task Intelligence
- **Multi-Project Management**: Run multiple projects (e.g., `SHIVAR`, `NIRDESH`) inside any hackathon with simple completion percentage (`completed / total`) and hour-weighted effort progress.
- **Deterministic Priority & Recommended Next Actions**: Transparent scoring (`urgencyScore`) with human-readable explanations (*"Critical priority — due today."*, *"Blocking 2 dependent tasks."*, *"Overdue by 2 days."*).
- **DAG Dependency Engine**: Tracks prerequisite tasks, surfaces blocked states, prevents misleading readiness, and rejects circular dependencies via depth-first cycle detection.
- **Multiple Task Views**:
  - **Kanban Board** with drag-and-drop status persistence across 6 columns (`Backlog`, `Not Started`, `In Progress`, `Under Review`, `Blocked`, `Completed`).
  - **Filterable List View** with multi-facet sorting and search.
  - **My Tasks** scoped to the authenticated member's assigned responsibilities.
  - **Development Timeline** visualizing project and task date spans against hackathon dates.
- **Workload Balancing**: Tracks per-member pending/active/completed/overdue counts and remaining estimated hours, highlighting overloaded contributors and enabling one-click task redistribution.
- **Real-Time Event Activity & Notification Center**: Chronological audit logs, recipient-isolated unread counters, in-app notification dropdown, optional Browser Web Notifications, and background/manual deadline reminder sweeps.
- **Hackathon Announcements**: Pinned and priority-tagged team broadcasts restricted strictly to the target hackathon.

### 4. Dual Themes & Motion System
- **Obsidian Dark** & **Porcelain Light** themes with zero-flash pre-paint boot (`themeBoot.js`) and circular View Transition ripple switching (`theme.js`).
- **Kinetic Visual Craft**: Adaptive particle constellation canvas, aurora conic backdrop, rotating border beams (`@property --beam-angle`), cursor-tracking 3D tilt spotlights, magnetic sheen buttons, GSAP staggered entrances, animated counters, and `⌘K` / `Ctrl+K` Command Palette (`prefers-reduced-motion` respected).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | HTML5, Modular CSS3 (Design Tokens + View Transitions), Vanilla ES Modules, GSAP, Lucide Icons |
| **Backend** | Node.js (≥20), Express.js, Helmet, CORS, Express Rate Limit, Multer |
| **Database** | MongoDB Atlas + Mongoose ODM (including binary `MediaAsset` storage for uploaded logos) |
| **Authentication** | `bcryptjs` password/code hashing, `jsonwebtoken` HTTP-only cookies |
| **Deployment** | Unified Vercel deployment (Static CDN `public/` + Serverless `api/index.js`) |

---

## Project Structure

```text
hackforge/
├── api/
│   └── index.js                  # Vercel serverless handler wrapping Express + cached MongoDB
├── public/
│   ├── index.html                # App shell & layered backdrop
│   ├── css/                      # tokens.css, base.css, animations.css, components.css, views.css
│   └── js/
│       ├── main.js               # Client router & session bootstrap
│       ├── core/                 # api.js, router.js, ui.js, motion.js, theme.js, themeBoot.js, notifications.js, commandPalette.js
│       └── views/                # landingView.js, authViews.js, workspaceView.js, adminView.js, taskModals.js
├── scripts/
│   ├── hash-password.js          # CLI utility to generate ADMIN_PASSWORD_HASH
│   └── prepare-vendor.js         # Copies lucide.min.js into public/vendor/ for Vercel CDN
├── server/
│   ├── app.js                    # Express app, security headers, CORS/CSRF, routes
│   ├── index.js                  # Local Node server + deadline reminder scheduler
│   ├── config/                   # env.js, db.js (serverless connection cache)
│   ├── middleware/               # auth.js, rateLimit.js, upload.js, requireDb.js
│   ├── models/                   # Hackathon, TeamMember, Project, Task, Activity, Notification, Announcement, MediaAsset
│   ├── routes/                   # publicRoutes, authRoutes, adminRoutes, workspaceRoutes, notificationRoutes
│   ├── services/                 # intelligenceService, dependencyService, activityService, notificationService, deadlineScheduler
│   └── utils/                    # crypto.js, errors.js
├── tests/
│   ├── core.test.js              # Unit, security, intelligence, and Vercel handler tests
│   └── api.test.js               # Full MongoDB integration test suite
├── vercel.json                   # Vercel build, outputDirectory, and /api rewrites
└── .env.example                  # Environment variable template
```

---

## Security Architecture

- **No Public Registration**: Neither administrators nor team members can self-register.
- **Single Admin via Environment Hash**: `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` live exclusively on the backend; plaintext admin secrets never touch frontend files or API responses.
- **Hashed Permanent Member Codes**: Generated via `crypto.randomBytes`, stored as bcrypt hashes, revealed **once** upon issuance or regeneration, and validated per-hackathon.
- **Strict Hackathon Isolation**: Every `/api/workspaces/:hackathonId/*` route verifies that the authenticated member's `hackathonId` matches the requested workspace.
- **Safe File Uploads**: Logo uploads validate both MIME type and image magic bytes (`PNG`, `JPEG`, `WEBP`, max 3 MB) before persisting to MongoDB.

---

## Local Development

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment**:
   ```bash
   cp .env.example .env
   ```
   Generate your administrator bcrypt hash (minimum 12 characters):
   ```bash
   npm run hash-password
   ```
   Fill in `MONGODB_URI`, `JWT_SECRET` (64+ random chars), `ADMIN_USERNAME`, and `ADMIN_PASSWORD_HASH` in `.env`.
3. **Build vendor assets and start**:
   ```bash
   npm run build
   npm run dev
   ```
   Open `http://localhost:5000` (and `/admin/login` for the Administrator Command Vault).

---

## Deploying to Vercel

`vercel.json` and `api/index.js` are configured so you can deploy both the frontend and backend to a single free `*.vercel.app` project with no custom domain required:

1. Ensure your MongoDB Atlas cluster allows network access from Vercel (`0.0.0.0/0` in Atlas Network Access).
2. Import this repository in [Vercel](https://vercel.com) (or run `npx vercel --prod`).
3. Configure these **Environment Variables** in Vercel Project Settings:
   - `MONGODB_URI`
   - `JWT_SECRET`
   - `ADMIN_USERNAME`
   - `ADMIN_PASSWORD_HASH`
   - `NODE_ENV` = `production`
4. Deploy — Vercel automatically runs `npm run build`, serves `public/` from the edge CDN, and routes `/api/*` to `api/index.js`.

---

## Testing

```bash
# Fast unit, security, intelligence, and Vercel handler suite
npm test

# Full MongoDB integration suite (set TEST_MONGODB_URI or uses mongodb-memory-server)
npm run test:db
```
