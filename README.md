# Kestrel — Multi-Tenant Marketing Automation SaaS Platform

**Kestrel** is an original, multi-tenant all-in-one marketing automation platform engineered as a commercial-grade SaaS codebase. It pairs an enterprise CRM, dynamic boolean segmentation, deterministic explainable lead scoring, structured HTML email campaign compilation & dispatch adapters, a visual `@xyflow/react` workflow builder backed by an idempotent step execution queue, rate-limited lead capture forms, event-backed analytics, and strict RBAC multi-tenancy.

---

## Core Architectural Guarantee: Zero Mixing of Demo & Production Data

Kestrel strictly separates two runtime environments in the UI and persistence layer:

1. **Demo Sandbox Mode** (`sessionStorage`):
   - Pre-populated with internally consistent sample organizations, contacts, companies, dynamic segments, email events, and executable workflows.
   - All writes stay isolated in browser `sessionStorage` and never touch the production database or send real emails.
   - Click **Reset Demo Data** in the sidebar at any time to restore the initial sample state.
2. **Production Mode** (Firebase Auth + Firestore + Express API):
   - Requires verified user authentication (Google OAuth or Email/Password with email verification).
   - Creates isolated organization workspaces (`/organizations/{orgId}/...`) with zero demo records.
   - Enforces tenant boundaries and 6-tier RBAC (`owner`, `admin`, `marketing_manager`, `marketing_specialist`, `analyst`, `read_only`) inside `firestore.rules`.

---

## Honest Feature & Integration Status

Kestrel never pretends simulated actions are live deliveries. Server provider availability is probed live via `GET /api/health` and displayed under **Settings → Integrations**:

| Capability | Status | Details |
| :--- | :--- | :--- |
| Multi-tenant Auth, Orgs & RBAC | **Fully Implemented** | Google OAuth, Email/Password + verification, atomic org creation, invitations, 6 RBAC roles, `firestore.rules`. |
| CRM (Contacts, Companies, CSV) | **Fully Implemented** | Full CRUD, search/filter/sort, custom properties, bulk delete, RFC-4180 CSV import & export. |
| Dynamic Segmentation (`AND`/`OR`/`NOT`) | **Fully Implemented** | Evaluates contact attributes, custom properties, tags, campaign opens, form submissions, and inactivity days. |
| Deterministic Lead Scoring | **Fully Implemented** | Transparent point-based rules with per-lead audit breakdowns and inactivity decay. |
| Visual Workflow Builder & Worker | **Fully Implemented** | Drag-and-drop `@xyflow/react` canvas, DAG cycle detection, idempotent job queue (`automationJobs`), conditional branching, delays, retries, and execution audit logs. |
| Email Compiler & Safe Preview | **Fully Implemented** | XSS-escaped structured block compiler (`compileEmailHtml`) with `{{var \| fallback}}` interpolation and sandboxed desktop/mobile preview. |
| Live Email Delivery (`Resend` / `SendGrid`) | **Adapter Ready** | Automatically switches from `Simulated` to `Live` when `RESEND_API_KEY` or `SENDGRID_API_KEY` is configured on the server. |
| AI Email Copy Assistant (`Gemini`) | **Optional Adapter** | Calls `@google/genai` (`gemini-2.5-flash`) on `/api/ai/suggest` when `GEMINI_API_KEY` is configured; returns a clear configuration notice otherwise. |
| Webhook Signature Verification | **Adapter Ready** | HMAC-SHA256 verification via `crypto.timingSafeEqual` when `WEBHOOK_SIGNING_SECRET` is configured. |
| Subscription Billing (`Stripe`) | **Quota Model Ready** | Plan limits (`Free`, `Starter`, `Professional`, `Enterprise`) are enforced in config (`src/config/brand.ts`); Stripe checkout activates only when `STRIPE_SECRET_KEY` is integrated. |
| Relational SQL Reference (`Supabase/PostgreSQL`) | **Migration Included** | Reproducible PostgreSQL + RLS schema provided in `supabase/migrations/001_initial_schema.sql` alongside active Firebase/Firestore runtime. |

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, `@xyflow/react`
- **Backend API & Worker**: Node.js, Express (`server.ts`), Zod validation, `firebase-admin/auth`, `@google/genai`
- **Database & Auth**: Firebase Authentication + Cloud Firestore (`firestore.rules`), plus PostgreSQL/Supabase migration reference (`supabase/migrations/001_initial_schema.sql`)
- **Testing & Quality**: Vitest (`npm test`), TypeScript (`npm run lint`), ESLint Security Rules (`npm run lint:rules`)

---

## Local Setup (Windows 10/11 + VS Code & macOS/Linux)

### 1. Prerequisites
- **Node.js 20+ LTS** (`node -v`)
- **npm 10+** (`npm -v`)
- **Git** and **Visual Studio Code** (recommended extensions: *ESLint*, *Tailwind CSS IntelliSense*, *TypeScript Next*)

### 2. Install & Configure
```powershell
git clone <your-repo-url>
cd <repo-folder>
npm install
Copy-Item .env.example .env
```
*(On macOS/Linux use `cp .env.example .env`)*

Open `.env` in VS Code and configure only what you need (all external API keys are optional for local evaluation and Demo Sandbox):

```env
PORT=3000
GEMINI_API_KEY=
RESEND_API_KEY=
SENDGRID_API_KEY=
WEBHOOK_SIGNING_SECRET=
WORKER_CRON_SECRET=
```

### 3. Run Development Server & Worker
```powershell
npm run dev
```
Open `http://localhost:3000` in your browser.

To run the background workflow CLI worker independently:
```powershell
npm run worker
```

### 4. Verify Tests, Types & Security Rules
```powershell
npm test
npm run lint
npm run lint:rules
npm run build
```

Production start (cross-platform, works in Windows PowerShell/CMD and Linux):
```powershell
npm start
```

---

## Deployment Architecture: Vercel vs. Netlify vs. Full-Stack Node

Because Kestrel includes both a Vite React SPA and an Express backend (`server.ts`) that holds server-side API keys (`RESEND_API_KEY`, `GEMINI_API_KEY`, rate-limiting, webhook HMAC verification):

### Option A: Full-Stack Node Runtime (Recommended for Live Email + AI Proxies)
Deploy the repository directly to **Cloud Run**, **Render**, **Railway**, or **Fly.io** running:
- Build command: `npm install && npm run build`
- Start command: `npm start` (runs `tsx server.ts --production` on `PORT`)

### Option B: Vercel (SPA + Serverless Considerations)
- Included `vercel.json` builds `dist/` cleanly for the React + Firebase frontend.
- **Important Compatibility Note**: As configured in `vercel.json`, Vercel deploys the static SPA (`dist/`) and Firestore client persistence directly. If you want `/api/email/send`, `/api/ai/suggest`, or `/api/webhooks/email` on Vercel without a separate Node host, wrap those Express handlers as Vercel Serverless Functions under `/api/*.ts` and trigger `/api/worker/tick` via Vercel Cron (keeping in mind serverless function execution timeouts and stateless memory for IP rate limiting).

### Option C: Netlify
- Included `netlify.toml` builds `dist/` and sets SPA `/* -> /index.html` routing.
- **Important Compatibility Note**: Unlike a long-running Node server (`server.ts`), static Netlify hosting does not run `server.ts` continuously or keep in-memory rate limits across invocations. Use Netlify Functions (`netlify/functions/`) if hosting API routes natively on Netlify, or point `/api/*` proxies to a Node runtime.

---

## Project Structure

```text
├── server.ts                          # Express server, verified auth middleware, email/AI/form/webhook APIs
├── firestore.rules                    # Tenant-isolated RBAC Firestore security rules
├── firebase-blueprint.json            # 24-entity schema blueprint
├── security_spec.md                   # Threat model & security invariants
├── supabase/migrations/
│   └── 001_initial_schema.sql         # Reference PostgreSQL + RLS multi-tenant schema
├── scripts/
│   └── worker.ts                      # Standalone CLI workflow worker
├── src/
│   ├── config/brand.ts                # Brand constants, plan quotas, RBAC permissions matrix
│   ├── context/WorkspaceContext.tsx   # Strict Demo Sandbox vs Production Firestore state manager
│   ├── data/demoSeed.ts               # Consistent demo contacts, campaigns, workflows & events
│   ├── lib/
│   │   ├── emailCompiler.ts           # XSS-safe responsive HTML email compiler
│   │   ├── firebase.ts                # Firebase SDK & database initialization
│   │   └── validation.ts              # Zod validation schemas & safe URL checker
│   ├── server/emailProviders.ts       # Resend, SendGrid, and explicit Simulation adapters
│   ├── services/
│   │   ├── segmentEngine.ts           # Boolean AND/OR/NOT segment evaluator
│   │   ├── leadScoringEngine.ts       # Deterministic explainable scoring engine
│   │   └── workflowEngine.ts          # Graph validator & persistent job queue processor
│   ├── views/                         # 11 full-featured application views
│   └── __tests__/engines.test.ts      # Vitest unit & security regression tests
├── vercel.json                        # Vercel SPA build & rewrite config
├── netlify.toml                       # Netlify SPA build & redirect config
├── SECURITY.md                        # Security controls & deployment notes
└── LICENSE                            # MIT License
```

---

## Troubleshooting

- **Port 3000 already in use (Windows)**: Find and stop the conflicting process in PowerShell:
  `Get-NetTCPConnection -LocalPort 3000 | Select-Object OwningProcess` then `Stop-Process -Id <PID> -Force`, or set `PORT=3005` in `.env`.
- **"Simulated" sends even after setting API key**: Ensure the key is in `.env` without placeholder prefixes (`MY_...`), restart the dev server (`npm run dev`), and check **Settings → Integrations** to confirm the server reports `Configured on Server`.
- **Production Workspace asks for email verification**: Newly registered Email/Password users must click the verification link sent by Firebase Auth before `firestore.rules` permits tenant reads/writes. Google OAuth accounts are pre-verified.

---

## License

Licensed under the [MIT License](./LICENSE).
