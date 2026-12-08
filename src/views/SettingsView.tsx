import React, { useState } from 'react';
import { Download, Monitor, Moon, Plus, ShieldCheck, Sun, Trash2, UserPlus } from 'lucide-react';
import { PLAN_CONFIG, ROLE_LABELS, ROLE_PERMISSIONS } from '../config/brand';
import { useTheme, type ThemePreference } from '../context/ThemeContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Role } from '../types/domain';
import {
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

type SettingsTab =
  | 'org'
  | 'team'
  | 'deliverability'
  | 'integrations'
  | 'billing'
  | 'audit';

export function SettingsView() {
  const {
    dataset,
    mode,
    currentRole,
    providers,
    updateOrganizationSettings,
    inviteTeamMember,
    updateMemberRole,
    removeMember,
    addSuppression,
    notifyToast,
  } = useWorkspace();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const canManage = ROLE_PERMISSIONS.canManageOrg(currentRole);

  const [tab, setTab] = useState<SettingsTab>('org');

  // Organization form
  const [orgName, setOrgName] = useState(dataset?.organization.name || '');
  const [senderName, setSenderName] = useState(dataset?.organization.senderName || '');
  const [senderEmail, setSenderEmail] = useState(dataset?.organization.senderEmail || '');
  const [sendingDomain, setSendingDomain] = useState(dataset?.organization.sendingDomain || '');
  const [retentionDays, setRetentionDays] = useState(
    dataset?.organization.dataRetentionDays || 365
  );

  // Team invite
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<Role, 'owner'>>('marketing_specialist');

  // Suppression
  const [suppEmail, setSuppEmail] = useState('');

  if (!dataset) return null;

  const activePlan = PLAN_CONFIG[dataset.organization.planTier];

  const handleOrgSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateOrganizationSettings({
        name: orgName.trim(),
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
        sendingDomain: sendingDomain.trim(),
        dataRetentionDays: Number(retentionDays),
      });
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await inviteTeamMember(inviteEmail, inviteRole);
      setInviteEmail('');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Failed to create invite', 'error');
    }
  };

  const handleExportWorkspaceJson = () => {
    const payload = JSON.stringify(dataset, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kestrel-${dataset.organization.slug}-${mode}-export.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workspace Settings & Governance"
        description="Manage organization sender identity, RBAC team permissions, suppression compliance, provider integrations, plan quotas, and audit logs."
        actions={
          <SecondaryButton onClick={handleExportWorkspaceJson}>
            <Download className="w-4 h-4" />
            Export Org JSON
          </SecondaryButton>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            ['org', 'Organization & Privacy'],
            ['team', `Team & RBAC (${dataset.members.length})`],
            ['deliverability', `Deliverability & Suppression (${dataset.suppressionList.length})`],
            ['integrations', 'Integrations'],
            ['billing', 'Plan & Quotas'],
            ['audit', `Audit Log (${dataset.activityLogs.length})`],
          ] as Array<[SettingsTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'org' && (
        <div className="space-y-6">
          <Panel
            title="Appearance & Theme"
            subtitle="Choose how Kestrel renders on this device. System follows your operating system preference automatically."
          >
            <div className="grid gap-3 sm:grid-cols-3 max-w-2xl">
              {(
                [
                  {
                    key: 'light' as ThemePreference,
                    title: 'Light',
                    desc: 'Soft cool-slate daylight workspace',
                    Icon: Sun,
                  },
                  {
                    key: 'dark' as ThemePreference,
                    title: 'Dark',
                    desc: 'Low-glare charcoal slate surface',
                    Icon: Moon,
                  },
                  {
                    key: 'system' as ThemePreference,
                    title: 'System',
                    desc: `Follows OS setting (currently ${resolvedTheme})`,
                    Icon: Monitor,
                  },
                ]
              ).map(({ key, title, desc, Icon }) => {
                const selected = preference === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPreference(key)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      selected
                        ? 'bg-slate-100 border-slate-400 dark:border-slate-500'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Icon className="w-4 h-4 text-slate-600" />
                        {title}
                      </span>
                      {selected && (
                        <span className="text-[11px] font-medium text-slate-700">Active</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">{desc}</p>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel
            title="Organization Identity & Data Retention"
            subtitle="Configure default sender identity and compliance retention policy."
          >
            <form onSubmit={handleOrgSave} className="space-y-4 max-w-2xl">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Organization Name
                </label>
                <input
                  required
                  disabled={!canManage}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Organization ID
                </label>
                <input
                  disabled
                  value={dataset.organization.id}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Sender Name
                </label>
                <input
                  disabled={!canManage}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Sender Email
                </label>
                <input
                  type="email"
                  disabled={!canManage}
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Custom Sending Domain
                </label>
                <input
                  disabled={!canManage}
                  placeholder="mail.yourdomain.com"
                  value={sendingDomain}
                  onChange={(e) => setSendingDomain(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Log Retention (Days)
                </label>
                <input
                  type="number"
                  min={30}
                  max={3650}
                  disabled={!canManage}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>
            {canManage && <PrimaryButton type="submit">Save Settings</PrimaryButton>}
          </form>
        </Panel>
        </div>
      )}

      {tab === 'team' && (
        <div className="space-y-6">
          {canManage && (
            <Panel
              title="Invite Team Member"
              subtitle="Share the generated Organization ID and Invitation ID with the invitee so they can join after signing in."
            >
              <form onSubmit={handleInvite} className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[220px]">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Teammate Email
                  </label>
                  <input
                    required
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@company.com"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as Exclude<Role, 'owner'>)}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="admin">Administrator</option>
                    <option value="marketing_manager">Marketing Manager</option>
                    <option value="marketing_specialist">Marketing Specialist</option>
                    <option value="analyst">Analyst</option>
                    <option value="read_only">Read-only Member</option>
                  </select>
                </div>
                <PrimaryButton type="submit">
                  <UserPlus className="w-4 h-4" />
                  Create Invitation
                </PrimaryButton>
              </form>
            </Panel>
          )}

          <Panel title="Workspace Members">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Member</th>
                    <th className="py-2.5 pr-4 font-medium">Email</th>
                    <th className="py-2.5 pr-4 font-medium">Role</th>
                    <th className="py-2.5 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dataset.members.map((m) => (
                    <tr key={m.uid}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{m.displayName}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{m.email}</td>
                      <td className="py-2.5 pr-4">
                        {m.role === 'owner' || !canManage ? (
                          <span className="font-medium text-slate-800">{ROLE_LABELS[m.role]}</span>
                        ) : (
                          <select
                            value={m.role}
                            onChange={(e) =>
                              updateMemberRole(m.uid, e.target.value as Exclude<Role, 'owner'>)
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                          >
                            <option value="admin">Administrator</option>
                            <option value="marketing_manager">Marketing Manager</option>
                            <option value="marketing_specialist">Marketing Specialist</option>
                            <option value="analyst">Analyst</option>
                            <option value="read_only">Read-only Member</option>
                          </select>
                        )}
                      </td>
                      <td className="py-2.5">
                        {canManage && m.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => removeMember(m.uid)}
                            className="text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {dataset.invitations.length > 0 && (
            <Panel title="Pending & Accepted Invitations">
              <div className="divide-y divide-slate-100 text-xs">
                {dataset.invitations.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-slate-900">{inv.email}</span> ·{' '}
                      <span className="text-slate-600">{ROLE_LABELS[inv.role]}</span>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                        Org ID: {inv.orgId} · Invite ID: {inv.id}
                      </div>
                    </div>
                    <StatusText
                      tone={inv.status === 'accepted' ? 'positive' : inv.status === 'pending' ? 'warning' : 'neutral'}
                      label={inv.status}
                    />
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      )}

      {tab === 'deliverability' && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-6">
            <Panel
              title="Domain Authentication (SPF, DKIM, DMARC)"
              subtitle="DNS verification requires live DNS propagation with your configured Resend or SendGrid domain."
            >
              <div className="space-y-3 text-xs text-slate-700">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span>Configured Sending Domain</span>
                  <StatusText
                    tone={dataset.organization.domainVerified ? 'positive' : 'warning'}
                    label={
                      dataset.organization.domainVerified
                        ? 'Verified'
                        : 'Pending DNS Verification'
                    }
                  />
                </div>
                <div>
                  <div className="font-semibold text-slate-900">Recommended SPF TXT Record</div>
                  <code className="block mt-1 p-2 rounded-md bg-slate-50 border border-slate-200 font-mono text-[11px]">
                    v=spf1 include:_spf.resend.com include:sendgrid.net ~all
                  </code>
                </div>
                <div>
                  <div className="font-semibold text-slate-900">Recommended DMARC TXT Record</div>
                  <code className="block mt-1 p-2 rounded-md bg-slate-50 border border-slate-200 font-mono text-[11px]">
                    _dmarc TXT "v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.com"
                  </code>
                </div>
              </div>
            </Panel>
          </div>

          <div className="lg:col-span-6">
            <Panel
              title="Suppression List"
              subtitle="Suppressed addresses are automatically skipped during campaign dispatches."
            >
              {canManage && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await addSuppression(suppEmail, 'manual', 'Workspace Settings');
                    setSuppEmail('');
                  }}
                  className="flex gap-2 mb-4"
                >
                  <input
                    required
                    type="email"
                    placeholder="Add email to suppress..."
                    value={suppEmail}
                    onChange={(e) => setSuppEmail(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                  <PrimaryButton type="submit">
                    <Plus className="w-3.5 h-3.5" />
                    Suppress
                  </PrimaryButton>
                </form>
              )}
              <div className="divide-y divide-slate-100 text-xs">
                {dataset.suppressionList.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-900">{s.email}</div>
                      <div className="text-[11px] text-slate-500">{s.source || 'Automated'}</div>
                    </div>
                    <StatusText tone="danger" label={s.reason} />
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === 'integrations' && (
        <Panel
          title="External Provider Readiness"
          subtitle="Credentials live strictly in server environment variables (never in client code or database)."
        >
          <div className="divide-y divide-slate-100">
            {[
              {
                name: 'Resend Email Delivery',
                configured: providers.resendConfigured,
                envVar: 'RESEND_API_KEY',
                detail: 'Transactional and campaign email delivery via Resend REST API.',
              },
              {
                name: 'SendGrid Email Delivery',
                configured: providers.sendgridConfigured,
                envVar: 'SENDGRID_API_KEY',
                detail: 'Alternative enterprise email provider adapter.',
              },
              {
                name: 'Gemini AI Copy Assistant',
                configured: providers.geminiConfigured,
                envVar: 'GEMINI_API_KEY',
                detail: 'Optional server-side subject line and copy brainstorming.',
              },
              {
                name: 'Email Webhook HMAC Verification',
                configured: providers.webhookSigningConfigured,
                envVar: 'WEBHOOK_SIGNING_SECRET',
                detail: 'Verifies signed delivery/bounce/open callbacks at /api/webhooks/email.',
              },
              {
                name: 'Stripe Commercial Billing',
                configured: providers.stripeConfigured,
                envVar: 'STRIPE_SECRET_KEY',
                detail: 'Future subscription billing adapter; plan limits are currently enforced in app config.',
              },
            ].map((item) => (
              <div key={item.name} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-slate-400" />
                    {item.name}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{item.detail}</p>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    Server Env: {item.envVar}
                  </div>
                </div>
                <StatusText
                  tone={item.configured ? 'positive' : 'warning'}
                  label={item.configured ? 'Configured on Server' : 'Not Configured (Fallback Active)'}
                />
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'billing' && (
        <div className="space-y-6">
          <Panel
            title={`Current Plan: ${activePlan.label}`}
            subtitle={`${activePlan.targetAudience}. Billing adapter is informational unless STRIPE_SECRET_KEY is configured.`}
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
              {[
                {
                  label: 'Contacts',
                  used: dataset.contacts.length,
                  max: activePlan.maxContacts,
                },
                {
                  label: 'Team Members',
                  used: dataset.members.length,
                  max: activePlan.maxTeamMembers,
                },
                {
                  label: 'Active Workflows',
                  used: dataset.workflows.filter((w) => w.status === 'active').length,
                  max: activePlan.maxActiveWorkflows,
                },
                {
                  label: 'Published Forms',
                  used: dataset.forms.length,
                  max: activePlan.maxForms,
                },
              ].map((q) => {
                const pct = Math.min(100, Math.round((q.used / q.max) * 100));
                return (
                  <div key={q.label} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div className="text-xs text-slate-600">{q.label}</div>
                    <div className="text-lg font-semibold text-slate-900 mt-1">
                      {q.used} / {q.max.toLocaleString()}
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full mt-2 overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'audit' && (
        <Panel
          title="Security & Activity Audit Log"
          subtitle="Append-only record of membership, campaign, contact, and configuration changes."
        >
          {dataset.activityLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No audit log events recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {dataset.activityLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-slate-700 font-semibold">{log.action}</span> ·{' '}
                    <span className="text-slate-900">{log.summary}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Actor: {log.actorEmail || log.actorUid}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
