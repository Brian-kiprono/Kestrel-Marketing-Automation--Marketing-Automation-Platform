# Security Policy & Architecture Safeguards

## 1. Multi-Tenancy & Authorization Architecture
- **Strict Tenant Isolation**: Every CRM contact, company, segment, campaign, workflow, form submission, asset, notification, and audit log lives under `/organizations/{orgId}/...` in Firestore (and carries `org_id` in the accompanying PostgreSQL/Supabase migration schema).
- **Role-Based Access Control (RBAC)**: Enforced at the database boundary (`firestore.rules`) across six roles: `owner`, `admin`, `marketing_manager`, `marketing_specialist`, `analyst`, and `read_only`.
- **Verified Email Requirement**: Production tenant data and server-side dispatch endpoints reject unverified accounts (`email_verified === true` enforced both in `firestore.rules` and Express middleware).
- **Atomic Onboarding & Invites**: Organization creation and invitation acceptance execute via atomic Firestore batched writes validated by `getAfter()` checks in security rules so orphaned workspaces or privilege escalations are impossible.

## 2. Demo vs. Production Data Separation
- **Zero Cross-Contamination**: Demo Sandbox mode operates purely inside isolated browser state (`sessionStorage` under `kestrel_demo_workspace_v1`). Switching to Production clears Demo state from the active view and loads only records scoped to the authenticated user's verified organization.

## 3. Input Validation, XSS, & Injection Prevention
- **No Raw HTML Rendering**: Email templates are structured block arrays compiled via `src/lib/emailCompiler.ts`, escaping all interpolated text (`escapeHtml`) and rendering inside `<iframe sandbox="" srcDoc={...}>`.
- **Protocol Allow-List (`isSafeHttpUrl`)**: Rejects `javascript:`, `data:`, `vbscript:`, and protocol-relative `//` URLs on links and media assets.
- **Zod Boundary Validation**: All server payloads (`/api/email/compile`, `/api/email/send`, `/api/public/forms/:slug/submit`, `/api/ai/suggest`) are schema-validated via Zod (`src/lib/validation.ts`).

## 4. Public Endpoint Abuse & Webhook Security
- **Public Form Protection**: `/api/public/forms/:slug/submit` enforces sliding-window IP rate limiting (20 requests per 5 minutes per IP), a hidden honeypot field check, and strict payload size caps (`1mb` JSON limit).
- **Webhook Verification**: `/api/webhooks/email` verifies HMAC-SHA256 signatures using constant-time comparison (`crypto.timingSafeEqual`) when `WEBHOOK_SIGNING_SECRET` is configured.
- **Worker Cron Authentication**: `/api/worker/tick` verifies `Authorization: Bearer ${WORKER_CRON_SECRET}` when set.

## 5. Secrets & Credential Handling
- Private keys (`RESEND_API_KEY`, `SENDGRID_API_KEY`, `GEMINI_API_KEY`, `WEBHOOK_SIGNING_SECRET`, `STRIPE_SECRET_KEY`) remain strictly server-side in `process.env` and are never embedded in the Vite frontend bundle or `.env.example`.

## 6. Known Limitations & Hardening Recommendations
- In-memory IP rate limiting in `server.ts` resets per process restart; for multi-instance production scaling, swap `checkRateLimit` to Redis/Upstash.
- Static hosts without the Node Express runtime (e.g., static Vercel/Netlify deployments without serverless API functions) serve only the client SPA and Firestore layer; deploy `server.ts` on Node hosting (Cloud Run / Render / Fly.io / Railway) or wrap `/api/*` endpoints as serverless functions if server-side email API proxying is required.
