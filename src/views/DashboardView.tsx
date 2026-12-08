import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { NavSectionKey } from '../components/AppShell';
import { PageHeader, Panel, PrimaryButton, SecondaryButton, StatusText } from '../components/ui/Primitives';

export function DashboardView({ onNavigate }: { onNavigate: (nav: NavSectionKey) => void }) {
  const { dataset, mode } = useWorkspace();
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');

  const cutoffMs = useMemo(() => {
    if (range === 'all') return 0;
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }, [range]);

  const metrics = useMemo(() => {
    if (!dataset) return null;
    const inRange = (iso?: string) => {
      if (!iso || cutoffMs === 0) return true;
      const ms = Date.parse(iso);
      return Number.isNaN(ms) ? true : ms >= cutoffMs;
    };

    const newContacts = dataset.contacts.filter((c) => inRange(c.createdAt)).length;
    const qualifiedLeads = dataset.contacts.filter(
      (c) => c.qualificationStatus === 'qualified' || c.qualificationStatus === 'hot'
    ).length;
    const activeWorkflows = dataset.workflows.filter((w) => w.status === 'active').length;
    const eventsInRange = dataset.emailEvents.filter((e) => inRange(e.createdAt));

    const deliveredCount = eventsInRange.filter((e) => e.eventType === 'delivered').length;
    const acceptedCount = eventsInRange.filter((e) => e.eventType === 'accepted').length;
    const simulatedCount = eventsInRange.filter((e) => e.eventType === 'simulated').length;
    const openedCount = eventsInRange.filter((e) => e.eventType === 'opened').length;
    const clickedCount = eventsInRange.filter((e) => e.eventType === 'clicked').length;
    const bouncedCount = eventsInRange.filter((e) => e.eventType === 'bounced').length;

    const scheduledCampaigns = dataset.campaigns.filter((c) => c.status === 'scheduled');
    const recentCampaigns = dataset.campaigns.filter((c) => c.status === 'sent').slice(0, 4);

    return {
      totalContacts: dataset.contacts.length,
      newContacts,
      qualifiedLeads,
      activeWorkflows,
      deliveredCount,
      acceptedCount,
      simulatedCount,
      openedCount,
      clickedCount,
      bouncedCount,
      submissionsCount: dataset.formSubmissions.filter((s) => inRange(s.createdAt)).length,
      scheduledCampaigns,
      recentCampaigns,
    };
  }, [cutoffMs, dataset]);

  if (!dataset || !metrics) return null;

  const isEmptyWorkspace =
    dataset.contacts.length === 0 &&
    dataset.campaigns.length === 0 &&
    dataset.workflows.length === 0;

  const chartMax = Math.max(
    1,
    metrics.simulatedCount + metrics.acceptedCount,
    metrics.deliveredCount,
    metrics.openedCount,
    metrics.clickedCount
  );

  const chartBars = [
    { label: mode === 'demo' ? 'Simulated Sends' : 'Accepted / Sim', value: metrics.simulatedCount + metrics.acceptedCount, color: '#475569' },
    { label: 'Delivered', value: metrics.deliveredCount, color: '#3b82f6' },
    { label: 'Opened', value: metrics.openedCount, color: '#64748b' },
    { label: 'Clicked', value: metrics.clickedCount, color: '#0f766e' },
    { label: 'Bounced', value: metrics.bouncedCount, color: '#94a3b8' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing Overview"
        description={
          mode === 'demo'
            ? 'Metrics calculated from isolated Demo Sandbox records.'
            : `Live workspace telemetry for ${dataset.organization.name}.`
        }
        actions={
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  range === r
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r === 'all' ? 'All Time' : r.toUpperCase()}
              </button>
            ))}
          </div>
        }
      />

      {isEmptyWorkspace && (
        <Panel
          title="Workspace Setup Checklist"
          subtitle="Complete these foundational steps to launch your first automated campaign."
        >
          <div className="grid gap-3 md:grid-cols-3">
            {[
              {
                done: dataset.contacts.length > 0,
                title: '1. Import or add CRM contacts',
                desc: 'Create your first contact or upload a CSV list with consent tracking.',
                nav: 'contacts' as NavSectionKey,
                cta: 'Open Contacts',
              },
              {
                done: dataset.campaigns.length > 0,
                title: '2. Build an email campaign',
                desc: 'Compose structured blocks, preview personalization, and test delivery.',
                nav: 'campaigns' as NavSectionKey,
                cta: 'Create Campaign',
              },
              {
                done: dataset.workflows.length > 0,
                title: '3. Construct a workflow',
                desc: 'Design a trigger-to-action customer journey on the visual canvas.',
                nav: 'workflows' as NavSectionKey,
                cta: 'Open Builder',
              },
            ].map((step) => (
              <div
                key={step.title}
                className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    {step.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span>{step.title}</span>
                  </div>
                  <p className="text-xs text-slate-600">{step.desc}</p>
                </div>
                <SecondaryButton onClick={() => onNavigate(step.nav)} className="w-full">
                  {step.cta}
                </SecondaryButton>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Contacts',
            value: metrics.totalContacts,
            sub: `${metrics.newContacts} added in selected window`,
            nav: 'contacts' as NavSectionKey,
          },
          {
            label: 'Hot & Qualified Leads',
            value: metrics.qualifiedLeads,
            sub: 'Score >= 50 via deterministic rules',
            nav: 'lead-scoring' as NavSectionKey,
          },
          {
            label: 'Active Workflows',
            value: metrics.activeWorkflows,
            sub: `${dataset.automationJobs.filter((j) => j.status === 'pending' || j.status === 'delayed').length} jobs queued`,
            nav: 'workflows' as NavSectionKey,
          },
          {
            label: 'Form Conversions',
            value: metrics.submissionsCount,
            sub: `${dataset.forms.filter((f) => f.status === 'published').length} published forms`,
            nav: 'forms' as NavSectionKey,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.nav)}
            className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className="text-3xl font-semibold text-slate-900 mt-2 font-mono tabular-nums">
              {kpi.value}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">{kpi.sub}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Event-backed funnel chart */}
        <Panel
          title="Email Event Funnel"
          subtitle="Aggregated strictly from stored EmailEvent records"
          action={
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              Full Analytics <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
          className="lg:col-span-2"
        >
          <div className="space-y-4">
            {chartBars.map((bar) => {
              const pct = Math.round((bar.value / chartMax) * 100);
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{bar.label}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {bar.value}
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: bar.color }}
                    />
                  </div>
                </div>
              );
            })}
            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              Open tracking relies on image pixel loads and can be over- or under-reported by email client privacy proxies. Clicks and conversions provide stronger engagement signals.
            </p>
          </div>
        </Panel>

        {/* Upcoming Scheduled & Quick Actions */}
        <Panel title="Campaign Pipeline" subtitle="Scheduled & recent dispatches">
          <div className="space-y-4">
            {metrics.scheduledCampaigns.length === 0 && metrics.recentCampaigns.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center space-y-3">
                <p>No campaigns created yet.</p>
                <PrimaryButton onClick={() => onNavigate('campaigns')}>
                  Create Campaign
                </PrimaryButton>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {[...metrics.scheduledCampaigns, ...metrics.recentCampaigns].slice(0, 5).map((c) => (
                  <div key={c.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{c.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {c.segmentName || 'All Subscribed'} · {c.deliveryMode === 'simulated' ? 'Simulated' : 'Live'}
                      </div>
                    </div>
                    <StatusText
                      tone={c.status === 'sent' ? 'positive' : c.status === 'scheduled' ? 'warning' : 'neutral'}
                      label={c.status.charAt(0).toUpperCase() + c.status.slice(1)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>
      </div>

      {/* Recent Workflow Execution & Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel
          title="Recent Workflow Executions"
          subtitle="Step-by-step backend automation log"
          action={
            <button
              type="button"
              onClick={() => onNavigate('workflows')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Open Builder
            </button>
          }
        >
          {dataset.workflowExecutions.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No workflow steps have executed yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {dataset.workflowExecutions.slice(0, 5).map((ex) => (
                <div key={ex.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900">
                      {ex.contactName || ex.contactId} · {ex.nodeLabel || ex.nodeType}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{ex.detail}</div>
                  </div>
                  <StatusText
                    tone={ex.status === 'completed' ? 'positive' : ex.status === 'failed' ? 'danger' : 'warning'}
                    label={ex.status}
                  />
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Security & Workspace Activity"
          subtitle="Audit trail of team and marketing operations"
          action={
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              View Audit Log
            </button>
          }
        >
          {dataset.activityLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No recorded audit events yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {dataset.activityLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="text-xs font-medium text-slate-900">{log.summary}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    {log.actorEmail} · {new Date(log.createdAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
