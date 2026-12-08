import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { PageHeader, Panel, SecondaryButton, StatusText } from '../components/ui/Primitives';

export function AnalyticsView() {
  const { dataset, mode } = useWorkspace();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');

  const analytics = useMemo(() => {
    if (!dataset) return null;
    const events =
      selectedCampaignId === 'all'
        ? dataset.emailEvents
        : dataset.emailEvents.filter((e) => e.campaignId === selectedCampaignId);

    const accepted = events.filter((e) => e.eventType === 'accepted').length;
    const delivered = events.filter((e) => e.eventType === 'delivered').length;
    const simulated = events.filter((e) => e.eventType === 'simulated').length;
    const bounced = events.filter((e) => e.eventType === 'bounced').length;
    const unsubscribed = events.filter((e) => e.eventType === 'unsubscribed').length;

    const uniqueOpenedContacts = new Set(
      events.filter((e) => e.eventType === 'opened').map((e) => `${e.campaignId}:${e.contactId}`)
    ).size;
    const uniqueClickedContacts = new Set(
      events.filter((e) => e.eventType === 'clicked').map((e) => `${e.campaignId}:${e.contactId}`)
    ).size;

    const totalAttempted = accepted + delivered + bounced + simulated;
    const deliveryRate = delivered + bounced > 0 ? (delivered / (delivered + bounced)) * 100 : 0;
    const bounceRate = delivered + bounced > 0 ? (bounced / (delivered + bounced)) * 100 : 0;
    const openRate = delivered > 0 ? (uniqueOpenedContacts / delivered) * 100 : 0;
    const clickRate = delivered > 0 ? (uniqueClickedContacts / delivered) * 100 : 0;
    const ctor = uniqueOpenedContacts > 0 ? (uniqueClickedContacts / uniqueOpenedContacts) * 100 : 0;

    const totalContacts = dataset.contacts.length;
    const qualifiedCount = dataset.contacts.filter(
      (c) => c.qualificationStatus === 'qualified' || c.qualificationStatus === 'hot'
    ).length;

    const stageDistribution = (
      ['subscriber', 'lead', 'mql', 'sql', 'opportunity', 'customer'] as const
    ).map((stage) => ({
      stage,
      count: dataset.contacts.filter((c) => c.lifecycleStage === stage).length,
    }));

    return {
      totalAttempted,
      delivered,
      simulated,
      bounced,
      unsubscribed,
      uniqueOpenedContacts,
      uniqueClickedContacts,
      deliveryRate,
      bounceRate,
      openRate,
      clickRate,
      ctor,
      totalContacts,
      qualifiedCount,
      formSubmissions: dataset.formSubmissions.length,
      workflowRuns: dataset.workflowExecutions.length,
      stageDistribution,
      eventsCount: events.length,
    };
  }, [dataset, selectedCampaignId]);

  if (!dataset || !analytics) return null;

  const exportCsv = () => {
    const header = ['EventID', 'CampaignID', 'ContactEmail', 'EventType', 'DeliveryMode', 'Timestamp'];
    const rows = dataset.emailEvents.map((e) => [
      e.id,
      e.campaignId,
      e.contactEmail,
      e.eventType,
      e.deliveryMode,
      e.createdAt,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kestrel-analytics-events-${mode}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const maxStage = Math.max(1, ...analytics.stageDistribution.map((s) => s.count));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Event-Backed Performance Analytics"
        description="Every rate below is computed directly from stored EmailEvents, CRM contacts, form submissions, and workflow execution logs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter analytics by campaign"
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Campaigns ({dataset.emailEvents.length} events)</option>
              {dataset.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <SecondaryButton onClick={exportCsv}>
              <Download className="w-4 h-4" />
              Export Events CSV
            </SecondaryButton>
          </div>
        }
      />

      {/* Explicit Metric Cards with Formulas */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Delivery Rate</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1">
            {analytics.deliveryRate.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.delivered} delivered / {analytics.delivered + analytics.bounced} live attempts
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Unique Open Rate</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1">
            {analytics.openRate.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.uniqueOpenedContacts} unique opens (note: mail privacy proxies can inflate opens)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Click-to-Open (CTOR)</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1">
            {analytics.ctor.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.uniqueClickedContacts} unique clicks / {analytics.uniqueOpenedContacts} opens
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Bounce & Opt-out</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1">
            {analytics.bounceRate.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.bounced} bounced · {analytics.unsubscribed} unsubscribed · {analytics.simulated} simulated
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <Panel
            title="CRM Lifecycle Stage Distribution"
            subtitle={`Derived across ${analytics.totalContacts} contacts (${analytics.qualifiedCount} hot or qualified).`}
          >
            <div className="space-y-3 tabular-nums">
              {analytics.stageDistribution.map((row) => (
                <div key={row.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 uppercase">{row.stage}</span>
                    <span className="font-semibold text-slate-900">{row.count}</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all"
                      style={{ width: `${(row.count / maxStage) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-6">
          <Panel
            title="Campaign Comparison"
            subtitle="Event counts grouped per campaign with explicit Live vs Simulated status."
          >
            {dataset.campaigns.length === 0 ? (
              <p className="text-xs text-slate-500">No campaigns recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Campaign</th>
                      <th className="py-2 pr-3 font-medium">Mode</th>
                      <th className="py-2 pr-3 font-medium">Deliv/Sim</th>
                      <th className="py-2 pr-3 font-medium">Opens</th>
                      <th className="py-2 font-medium">Clicks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dataset.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">{c.name}</td>
                        <td className="py-2.5 pr-3">
                          <StatusText
                            tone={c.deliveryMode === 'live' ? 'positive' : 'neutral'}
                            label={c.deliveryMode === 'live' ? 'Live' : 'Simulated'}
                          />
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">
                          {c.stats.delivered || c.stats.simulatedCount}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">{c.stats.uniqueOpens}</td>
                        <td className="py-2.5 text-slate-700">{c.stats.uniqueClicks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Panel
        title="Stored Email Event Ledger"
        subtitle={`Showing latest ${Math.min(25, dataset.emailEvents.length)} stored events from ${analytics.eventsCount} matching records.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Timestamp</th>
                <th className="py-2 pr-4 font-medium">Recipient</th>
                <th className="py-2 pr-4 font-medium">Event</th>
                <th className="py-2 pr-4 font-medium">Mode</th>
                <th className="py-2 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dataset.emailEvents.slice(0, 25).map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2 pr-4 text-slate-500">
                    {new Date(ev.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 pr-4 text-slate-900">{ev.contactEmail}</td>
                  <td className="py-2 pr-4 font-mono text-slate-700">{ev.eventType}</td>
                  <td className="py-2 pr-4">
                    <StatusText
                      tone={ev.deliveryMode === 'live' ? 'positive' : 'neutral'}
                      label={ev.deliveryMode}
                    />
                  </td>
                  <td className="py-2 text-slate-600">{ev.reason || 'Recorded event'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
