import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Mail,
  Monitor,
  Plus,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { compileEmailHtml } from '../lib/emailCompiler';
import { auth } from '../lib/firebase';
import { evaluateSegmentMembers } from '../services/segmentEngine';
import type { Campaign, EmailBlock, EmailBlockType } from '../types/domain';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

const DEFAULT_BLOCKS: EmailBlock[] = [
  {
    id: 'blk_1',
    type: 'header',
    content: 'Hello {{firstName | there}},',
    align: 'left',
  },
  {
    id: 'blk_2',
    type: 'text',
    content:
      'We put together this update for {{companyName | your team}} covering new customer lifecycle benchmarks and automation templates.',
    align: 'left',
  },
  {
    id: 'blk_3',
    type: 'button',
    content: 'Review Playbook',
    href: 'https://example.com/playbook',
    align: 'left',
    backgroundColor: '#2563eb',
  },
];

function makeBlock(type: EmailBlockType): EmailBlock {
  const id = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'header':
      return { id, type, content: 'Section Headline', align: 'left' };
    case 'text':
      return {
        id,
        type,
        content: 'Write your message for {{firstName | there}} here.',
        align: 'left',
      };
    case 'image':
      return {
        id,
        type,
        content: 'Campaign visual',
        imageUrl: '/src/assets/images/media_product_launch_hero_1796573108868.jpg',
        align: 'center',
      };
    case 'button':
      return {
        id,
        type,
        content: 'Take Action',
        href: 'https://example.com',
        align: 'left',
        backgroundColor: '#2563eb',
      };
    case 'divider':
      return { id, type, content: '' };
    case 'spacer':
      return { id, type, content: '' };
  }
}

export function CampaignsView() {
  const {
    dataset,
    mode,
    currentRole,
    providers,
    saveCampaign,
    duplicateCampaign,
    deleteCampaign,
    dispatchCampaign,
    notifyToast,
  } = useWorkspace();

  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | Campaign['status']>('all');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  // AI copy assistant modal state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiGoal, setAiGoal] = useState('');
  const [aiAudience, setAiAudience] = useState('B2B Operations & Growth Leaders');
  const [aiTone, setAiTone] = useState<'concise' | 'executive' | 'consultative'>('concise');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    configured: boolean;
    message?: string;
    subjects?: string[];
    openingCopy?: string;
  } | null>(null);

  const campaigns = useMemo(() => {
    if (!dataset) return [];
    return dataset.campaigns.filter((c) => statusFilter === 'all' || c.status === statusFilter);
  }, [dataset, statusFilter]);

  const activeCampaign = useMemo(() => {
    if (editing) return editing;
    if (!dataset) return null;
    return (
      dataset.campaigns.find((c) => c.id === selectedId) ||
      campaigns[0] ||
      dataset.campaigns[0] ||
      null
    );
  }, [campaigns, dataset, editing, selectedId]);

  const audienceMetrics = useMemo(() => {
    if (!dataset || !activeCampaign) return { matched: 0, eligible: 0, suppressed: 0 };
    const segment = dataset.segments.find((s) => s.id === activeCampaign.segmentId);
    const matchedContacts = segment
      ? evaluateSegmentMembers(segment, dataset.contacts, {
          emailEvents: dataset.emailEvents,
          formSubmissions: dataset.formSubmissions,
        })
      : dataset.contacts;

    const suppressedSet = new Set(dataset.suppressionList.map((s) => s.email.toLowerCase()));
    const eligible = matchedContacts.filter(
      (c) => c.consentStatus === 'subscribed' && !suppressedSet.has(c.email.toLowerCase())
    );
    return {
      matched: matchedContacts.length,
      eligible: eligible.length,
      suppressed: matchedContacts.length - eligible.length,
    };
  }, [activeCampaign, dataset]);

  const sampleContact = dataset?.contacts[0];

  const compiledPreview = useMemo(() => {
    if (!activeCampaign) return null;
    return compileEmailHtml({
      subject: activeCampaign.subject || 'Untitled Campaign',
      previewText: activeCampaign.previewText || '',
      senderName: activeCampaign.senderName || dataset?.organization.senderName || 'Kestrel Team',
      blocks: activeCampaign.blocks.length > 0 ? activeCampaign.blocks : DEFAULT_BLOCKS,
      context: {
        firstName: sampleContact?.firstName || 'Amina',
        lastName: sampleContact?.lastName || 'Ochieng',
        email: sampleContact?.email || 'amina@savannapay.example',
        companyName: sampleContact?.companyName || 'SavannaPay',
        customProperties: sampleContact?.customProperties || {},
      },
    });
  }, [activeCampaign, dataset?.organization.senderName, sampleContact]);

  if (!dataset) return null;

  const startNewCampaign = () => {
    const newDraft: Campaign = {
      id: '',
      orgId: dataset.organization.id,
      name: 'New Lifecycle Campaign',
      subject: 'Update for {{companyName | your team}}',
      previewText: 'Key highlights and benchmarks from this month.',
      senderName: dataset.organization.senderName || dataset.organization.name,
      senderEmail: dataset.organization.senderEmail || 'campaigns@kestrelhq.example',
      replyTo: dataset.organization.senderEmail || 'campaigns@kestrelhq.example',
      segmentId: dataset.segments[0]?.id || '',
      segmentName: dataset.segments[0]?.name || 'All Contacts',
      blocks: DEFAULT_BLOCKS.map((b) => ({ ...b })),
      status: 'draft',
      deliveryMode: providers.emailProvider === 'simulation' || mode === 'demo' ? 'simulated' : 'live',
      stats: {
        recipients: 0,
        accepted: 0,
        delivered: 0,
        opened: 0,
        uniqueOpens: 0,
        clicked: 0,
        uniqueClicks: 0,
        bounced: 0,
        unsubscribed: 0,
        complained: 0,
        conversions: 0,
        simulatedCount: 0,
      },
      createdBy: '',
    };
    setEditing(newDraft);
  };

  const applyTemplate = (templateId: string) => {
    if (!editing) return;
    const tpl = dataset.emailTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    setEditing({
      ...editing,
      subject: tpl.subject,
      previewText: tpl.previewText || '',
      blocks: tpl.blocks.map((b) => ({ ...b })),
    });
    notifyToast(`Loaded template "${tpl.name}".`, 'info');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const seg = dataset.segments.find((s) => s.id === editing.segmentId);
      const saved = await saveCampaign({
        ...(editing.id ? { id: editing.id } : {}),
        name: editing.name.trim() || 'Untitled Campaign',
        subject: editing.subject.trim() || 'Campaign Update',
        previewText: editing.previewText || '',
        senderName: editing.senderName.trim(),
        senderEmail: editing.senderEmail.trim(),
        replyTo: editing.replyTo?.trim() || editing.senderEmail.trim(),
        segmentId: editing.segmentId || undefined,
        segmentName: seg?.name || 'All Contacts',
        blocks: editing.blocks,
        status: editing.scheduledAt && editing.status === 'draft' ? 'scheduled' : editing.status,
        deliveryMode: editing.deliveryMode,
        scheduledAt: editing.scheduledAt || undefined,
        sentAt: editing.sentAt,
        stats: editing.stats,
      });
      setSelectedId(saved.id);
      setEditing(null);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Failed to save campaign', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDispatch = async (campaign: Campaign) => {
    setSendingId(campaign.id);
    try {
      await dispatchCampaign(campaign.id);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Dispatch error', 'error');
    } finally {
      setSendingId(null);
    }
  };

  const updateBlock = (blockId: string, patch: Partial<EmailBlock>) => {
    if (!editing) return;
    setEditing({
      ...editing,
      blocks: editing.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
    });
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    if (!editing) return;
    const next = [...editing.blocks];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    setEditing({ ...editing, blocks: next });
  };

  const handleAiSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    setAiResult(null);
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/ai/suggest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          goal: aiGoal,
          audience: aiAudience,
          tone: aiTone,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        setAiResult({
          configured: false,
          message:
            'Sign in with a verified account in Production mode and configure GEMINI_API_KEY in server secrets to use live AI copy generation.',
        });
        return;
      }
      const data = await res.json();
      setAiResult(data);
    } catch {
      setAiResult({
        configured: false,
        message: 'Could not reach AI suggestion endpoint.',
      });
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Campaigns"
        description={
          mode === 'demo' || providers.emailProvider === 'simulation'
            ? 'Structured HTML email composer and audience targeting. Dispatches run in explicit Simulation mode until Resend or SendGrid is configured.'
            : `Live email provider active: ${providers.emailProvider.toUpperCase()}. Suppression and consent checks enforced before send.`
        }
        actions={
          <>
            <SecondaryButton onClick={() => setAiOpen(true)}>
              <Sparkles className="w-4 h-4" />
              AI Copy Assistant
            </SecondaryButton>
            {canWrite && !editing && (
              <PrimaryButton onClick={startNewCampaign}>
                <Plus className="w-4 h-4" />
                New Campaign
              </PrimaryButton>
            )}
          </>
        }
      />

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'draft', 'scheduled', 'sent'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-600">
          Delivery Channel:{' '}
          <span className="font-semibold text-slate-900">
            {mode === 'demo'
              ? 'Demo Simulation'
              : providers.emailProvider === 'simulation'
              ? 'Simulation (No API Key Configured)'
              : `${providers.emailProvider.toUpperCase()} Live`}
          </span>
        </div>
      </div>

      {dataset.campaigns.length === 0 && !editing ? (
        <EmptyState
          title="No campaigns created yet"
          description="Create your first structured email campaign, select an audience segment, preview across desktop and mobile, and dispatch or simulate sends."
          action={
            canWrite ? (
              <PrimaryButton onClick={startNewCampaign}>
                <Plus className="w-4 h-4" />
                Create First Campaign
              </PrimaryButton>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-12 items-start">
          {/* Campaign List */}
          <div className="xl:col-span-4 space-y-3">
            <Panel title={`Campaigns (${campaigns.length})`}>
              <div className="divide-y divide-slate-100 -mx-5 -my-5">
                {campaigns.map((c) => {
                  const isActive = activeCampaign?.id === c.id && !editing;
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        setEditing(null);
                        setSelectedId(c.id);
                      }}
                      className={`px-5 py-3.5 cursor-pointer transition-colors ${
                        isActive ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">{c.name}</div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">{c.subject}</div>
                        </div>
                        <StatusText
                          tone={
                            c.status === 'sent'
                              ? c.deliveryMode === 'live'
                                ? 'positive'
                                : 'neutral'
                              : c.status === 'scheduled'
                              ? 'warning'
                              : 'neutral'
                          }
                          label={
                            c.status === 'sent'
                              ? c.deliveryMode === 'live'
                                ? 'Sent (Live)'
                                : 'Simulated'
                              : c.status.charAt(0).toUpperCase() + c.status.slice(1)
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2 tabular-nums">
                        <span>Audience: {c.segmentName || 'All Contacts'}</span>
                        <span>
                          {c.stats.recipients > 0
                            ? `${c.stats.recipients} recipients`
                            : 'Not dispatched'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          {/* Right Workspace: Either Visual Editor or Preview & Dispatch Panel */}
          <div className="xl:col-span-8 space-y-6">
            {editing ? (
              <Panel
                title={editing.id ? `Edit Campaign: ${editing.name}` : 'New Email Campaign'}
                subtitle="Use {{firstName | there}}, {{lastName}}, or {{companyName}} for safe personalization."
                action={
                  <SecondaryButton onClick={() => setEditing(null)}>Cancel</SecondaryButton>
                }
              >
                <form onSubmit={handleSave} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Campaign Name
                      </label>
                      <input
                        required
                        value={editing.name}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Load From Template
                      </label>
                      <select
                        defaultValue=""
                        onChange={(e) => e.target.value && applyTemplate(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">Choose a reusable template...</option>
                        {dataset.emailTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Subject Line
                      </label>
                      <input
                        required
                        value={editing.subject}
                        onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Preview Text
                      </label>
                      <input
                        value={editing.previewText || ''}
                        onChange={(e) => setEditing({ ...editing, previewText: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Sender Name
                      </label>
                      <input
                        required
                        value={editing.senderName}
                        onChange={(e) => setEditing({ ...editing, senderName: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Sender Email
                      </label>
                      <input
                        required
                        type="email"
                        value={editing.senderEmail}
                        onChange={(e) => setEditing({ ...editing, senderEmail: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Target Segment
                      </label>
                      <select
                        value={editing.segmentId || ''}
                        onChange={(e) => setEditing({ ...editing, segmentId: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">All Subscribed Contacts</option>
                        {dataset.segments.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.contactCount} matched)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Schedule Send (Optional)
                      </label>
                      <input
                        type="datetime-local"
                        value={editing.scheduledAt ? editing.scheduledAt.slice(0, 16) : ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            scheduledAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Structured Email Block Builder */}
                  <div className="pt-2 border-t border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Email Content Blocks ({editing.blocks.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(['header', 'text', 'image', 'button', 'divider', 'spacer'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() =>
                              setEditing({ ...editing, blocks: [...editing.blocks, makeBlock(t)] })
                            }
                            className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 capitalize"
                          >
                            + {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      {editing.blocks.map((blk, idx) => (
                        <div
                          key={blk.id}
                          className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50 space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                              {blk.type}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveBlock(idx, -1)}
                                disabled={idx === 0}
                                aria-label="Move block up"
                                className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveBlock(idx, 1)}
                                disabled={idx === editing.blocks.length - 1}
                                aria-label="Move block down"
                                className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditing({
                                    ...editing,
                                    blocks: editing.blocks.filter((b) => b.id !== blk.id),
                                  })
                                }
                                aria-label="Delete block"
                                className="p-1 text-slate-500 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {(blk.type === 'header' || blk.type === 'text' || blk.type === 'button') && (
                            <textarea
                              rows={blk.type === 'text' ? 3 : 1}
                              value={blk.content}
                              onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                            />
                          )}

                          {blk.type === 'button' && (
                            <div className="grid gap-2 sm:grid-cols-2">
                              <input
                                type="url"
                                placeholder="https://..."
                                value={blk.href || ''}
                                onChange={(e) => updateBlock(blk.id, { href: e.target.value })}
                                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                              />
                              <select
                                value={blk.align || 'left'}
                                onChange={(e) =>
                                  updateBlock(blk.id, {
                                    align: e.target.value as EmailBlock['align'],
                                  })
                                }
                                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                              >
                                <option value="left">Align Left</option>
                                <option value="center">Align Center</option>
                                <option value="right">Align Right</option>
                              </select>
                            </div>
                          )}

                          {blk.type === 'image' && (
                            <div className="grid gap-2 sm:grid-cols-2">
                              <select
                                value={blk.imageUrl || ''}
                                onChange={(e) => updateBlock(blk.id, { imageUrl: e.target.value })}
                                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                              >
                                <option value="">Choose from Media Library...</option>
                                {dataset.assets.map((a) => (
                                  <option key={a.id} value={a.url}>
                                    {a.name}
                                  </option>
                                ))}
                              </select>
                              <input
                                placeholder="Alt text"
                                value={blk.content}
                                onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                    <SecondaryButton onClick={() => setEditing(null)}>Cancel</SecondaryButton>
                    <PrimaryButton type="submit" loading={saving}>
                      Save Campaign
                    </PrimaryButton>
                  </div>
                </form>
              </Panel>
            ) : activeCampaign ? (
              <>
                <Panel
                  title={activeCampaign.name}
                  subtitle={`Subject: ${activeCampaign.subject} · From ${activeCampaign.senderName} <${activeCampaign.senderEmail}>`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      {canWrite && (
                        <>
                          <SecondaryButton onClick={() => setEditing(activeCampaign)}>
                            Edit
                          </SecondaryButton>
                          <SecondaryButton onClick={() => duplicateCampaign(activeCampaign.id)}>
                            <Copy className="w-3.5 h-3.5" />
                            Duplicate
                          </SecondaryButton>
                          <SecondaryButton
                            onClick={() => deleteCampaign(activeCampaign.id)}
                            className="text-red-700 hover:text-red-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </SecondaryButton>
                          <PrimaryButton
                            loading={sendingId === activeCampaign.id}
                            onClick={() => handleDispatch(activeCampaign)}
                          >
                            <Send className="w-3.5 h-3.5" />
                            {mode === 'demo' || providers.emailProvider === 'simulation'
                              ? 'Simulate Dispatch'
                              : 'Send Campaign'}
                          </PrimaryButton>
                        </>
                      )}
                    </div>
                  }
                >
                  <div className="grid gap-4 sm:grid-cols-4 pb-5 border-b border-slate-100 tabular-nums">
                    <div>
                      <div className="text-xs text-slate-500">Matched Segment</div>
                      <div className="text-lg font-semibold text-slate-900 mt-0.5">
                        {audienceMetrics.matched}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {audienceMetrics.eligible} eligible · {audienceMetrics.suppressed} suppressed
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Delivered / Simulated</div>
                      <div className="text-lg font-semibold text-slate-900 mt-0.5">
                        {activeCampaign.stats.delivered || activeCampaign.stats.simulatedCount}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {activeCampaign.deliveryMode === 'live' ? 'Live provider' : 'Simulated queue'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Unique Opens</div>
                      <div className="text-lg font-semibold text-slate-900 mt-0.5">
                        {activeCampaign.stats.uniqueOpens}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {activeCampaign.stats.delivered > 0
                          ? `${((activeCampaign.stats.uniqueOpens / activeCampaign.stats.delivered) * 100).toFixed(1)}% open rate`
                          : 'No live opens yet'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Unique Clicks</div>
                      <div className="text-lg font-semibold text-slate-900 mt-0.5">
                        {activeCampaign.stats.uniqueClicks}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {activeCampaign.stats.conversions} attributed conversions
                      </div>
                    </div>
                  </div>

                  {/* Compiled Sandboxed HTML Preview */}
                  <div className="pt-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <Mail className="w-4 h-4 text-slate-400" />
                        <span>
                          Rendered preview for{' '}
                          <strong className="text-slate-900">
                            {sampleContact ? `${sampleContact.firstName} ${sampleContact.lastName}` : 'Sample Contact'}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setPreviewDevice('desktop')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${
                            previewDevice === 'desktop' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          Desktop
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewDevice('mobile')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${
                            previewDevice === 'mobile' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          Mobile
                        </button>
                      </div>
                    </div>

                    {compiledPreview && (
                      <div className="bg-slate-100 rounded-xl p-4 flex justify-center overflow-x-auto">
                        <iframe
                          title="Compiled Email Preview"
                          sandbox=""
                          srcDoc={compiledPreview.html}
                          style={{
                            width: previewDevice === 'desktop' ? '640px' : '375px',
                            height: '460px',
                          }}
                          className="bg-white border border-slate-200 rounded-lg transition-all"
                        />
                      </div>
                    )}
                  </div>
                </Panel>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* AI Copy Assistant Modal */}
      <ModalDialog open={aiOpen} title="AI Email Copy Assistant" onClose={() => setAiOpen(false)}>
        <form onSubmit={handleAiSuggest} className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Uses server-side Gemini (`GEMINI_API_KEY`) when configured to draft subject lines and opening copy. Never required for core campaign sending.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Campaign Goal</label>
            <input
              required
              placeholder="e.g. Invite qualified MQLs to our Q1 API architecture briefing"
              value={aiGoal}
              onChange={(e) => setAiGoal(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Audience</label>
              <input
                value={aiAudience}
                onChange={(e) => setAiAudience(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tone</label>
              <select
                value={aiTone}
                onChange={(e) => setAiTone(e.target.value as typeof aiTone)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="concise">Concise</option>
                <option value="executive">Executive</option>
                <option value="consultative">Consultative</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setAiOpen(false)}>Close</SecondaryButton>
            <PrimaryButton type="submit" loading={aiLoading}>
              Generate Suggestions
            </PrimaryButton>
          </div>
        </form>

        {aiResult && (
          <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
            {!aiResult.configured ? (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {aiResult.message}
              </div>
            ) : (
              <>
                <div>
                  <div className="text-xs font-semibold text-slate-900 mb-1.5">Subject Ideas</div>
                  <div className="space-y-1.5">
                    {(aiResult.subjects || []).map((subj, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800"
                      >
                        <span>{subj}</span>
                        {editing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing({ ...editing, subject: subj });
                              setAiOpen(false);
                            }}
                            className="text-blue-600 font-medium hover:underline shrink-0"
                          >
                            Use Subject
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                {aiResult.openingCopy && (
                  <div>
                    <div className="text-xs font-semibold text-slate-900 mb-1">Opening Paragraph</div>
                    <p className="text-xs text-slate-700 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      {aiResult.openingCopy}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
