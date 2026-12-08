# Security Specification & Threat Model

## 1. Core Data Invariants

1. **Tenant Isolation**: Every CRM, campaign, workflow, form, asset, notification, and analytics document lives under `/organizations/{orgId}/...` and carries an immutable `orgId` matching `{orgId}`. Only verified members present in `/organizations/{orgId}/members/{uid}` can read or mutate tenant records.
2. **RBAC Enforcement**:
   - `read_only` and `analyst` roles can read tenant data but cannot create, update, or delete contacts, campaigns, workflows, or team settings.
   - `marketing_specialist` and `marketing_manager` can manage CRM records, segments, templates, campaigns, workflows, forms, landing pages, and assets.
   - `admin` and `owner` can additionally manage organization settings, team members, invitations, custom property definitions, and lead scoring rules.
3. **Zero Self-Escalation**: A user cannot assign themselves a higher role in `/organizations/{orgId}/members/{uid}` or `/users/{uid}/memberships/{orgId}`—membership documents mirror the authoritative role verified on `/organizations/{orgId}/members/{uid}`.
4. **Immutable Audit & Event Logs**: `emailEvents`, `workflowExecutions`, `leadScoreHistory`, and `activityLogs` cannot be modified after creation (`allow update: if false`).
5. **Email Verification Gate**: All authenticated Firestore operations require `request.auth.token.email_verified == true`.
6. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on update.

## 2. Adversarial "Dirty Dozen" Payloads

1. **Cross-Tenant Read/List**: User A (member of `org-alpha`) attempts `list` on `/organizations/org-beta/contacts` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Contact Create**: Authenticated member sends valid contact payload plus extra field `isAdmin: true` -> rejected by `data.keys().hasOnly(...)`.
3. **Unverified Email Spoofing**: Token with `email_verified: false` matching an org owner email attempts write -> rejected by `isEmailVerified()`.
4. **Role Escalation via User Membership Index**: `read_only` member attempts to update `/users/{uid}/memberships/{orgId}` with `role: 'owner'` -> rejected because `getAfter(.../members/$(uid)).data.role != 'owner'`.
5. **Read-Only Member Mutation**: User with `role: 'read_only'` attempts to create or update a campaign or contact -> rejected by `canWriteMarketing(orgId)`.
6. **Organization ID Poisoning**: Payload inside `/organizations/org-alpha/contacts/c1` sets `orgId: 'org-beta'` -> rejected by `incoming().orgId == orgId`.
7. **Path ID Poisoning**: Request writes document with 500-character ID or invalid characters (`../etc`) -> rejected by `isValidId()`.
8. **Immutable Audit Log Tampering**: Org admin attempts to `update` or `delete` an `activityLogs` or `emailEvents` entry -> rejected (`allow update, delete: if false`).
9. **Terminal Campaign Status Reopen**: Attempt to mutate a `sent` campaign back to `draft` -> rejected by terminal status lock unless duplicated to a new record.
10. **Client Timestamp Forgery**: Payload sets `createdAt` to a past timestamp instead of `request.time` -> rejected by `incoming().createdAt == request.time`.
11. **Oversized String DoS**: Contact `notes` field exceeds 4,000 characters or `firstName` exceeds 100 characters -> rejected by explicit `.size()` constraints.
12. **PII Cross-User Read**: Signed-in user attempts `get` on `/users/{otherUid}` -> rejected by `isOwner(userId)`.
