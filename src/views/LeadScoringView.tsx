import React, { useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { evaluateLeadScore } from '../services/leadScoringEngine';
import type { LeadScoringRule } from '../types/domain';
import {
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

export function LeadScoringView() {
  const {
    dataset,
    currentRole,
    saveLeadScoringRule,
    deleteLeadScoringRule,
    recomputeAllLeadScores,
  } = useWorkspace();

  const canManage = ROLE_PERMISSIONS.canManageOrg(currentRole);
  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [formState, setFormState] = useState<{
    name: string;
    category: LeadScoringRule['category'];
    field: string;
    operator: LeadScoringRule['operator'];
    value: string;
    points: number;
    active: boolean;
  }>({
    name: '',
    category: 'attribute',
    field: 'jobTitle',
    operator: 'contains',
    value: 'Director',
    points: 20,
    active: true,
  });

  if (!dataset) return null;

  const rankedContacts = [...dataset.contacts].sort((a, b) => b.leadScore - a.leadScore);
  const inspectedContact =
    rankedContacts.find((c) => c.id === selectedContactId) || rankedContacts[0] || null;
  const inspectedEval = inspectedContact
    ? evaluateLeadScore(
        inspectedContact,
        dataset.leadScoringRules,
        dataset.emailEvents,
        dataset.formSubmissions
      )
    : null;

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveLeadScoringRule(formState);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lead Scoring Engine"
        description="Deterministic, auditable scoring rules combining firmographic attributes, engagement behavior, and opt-out decay."
        actions={
          <>
            {canWrite && (
              <SecondaryButton onClick={() => recomputeAllLeadScores()}>
                <Calculator className="w-4 h-4" />
                Recompute All Scores
              </SecondaryButton>
            )}
            {canManage && (
              <PrimaryButton onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" />
                Add Scoring Rule
              </PrimaryButton>
            )}
          </>
        }
      />

      {/* Threshold Legend */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { tier: 'Cold', range: '< 25 pts', count: rankedContacts.filter((c) => c.qualificationStatus === 'cold').length },
          { tier: 'Warm', range: '25 – 49 pts', count: rankedContacts.filter((c) => c.qualificationStatus === 'warm').length },
          { tier: 'Hot', range: '50 – 79 pts', count: rankedContacts.filter((c) => c.qualificationStatus === 'hot').length },
          { tier: 'Qualified', range: '80+ pts', count: rankedContacts.filter((c) => c.qualificationStatus === 'qualified').length },
        ].map((box) => (
          <div key={box.tier} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium text-slate-700">{box.tier}</span>
              <span className="font-mono">{box.range}</span>
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
              {box.count}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scoring Rules Table */}
        <Panel title="Configured Scoring Rules" subtitle="Positive and negative deterministic point rules">
          {dataset.leadScoringRules.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No scoring rules configured.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {dataset.leadScoringRules.map((rule) => (
                <div key={rule.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900">{rule.name}</div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      {rule.category} · {rule.field} {rule.operator} "{rule.value}"
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-sm font-mono tabular-nums font-semibold ${
                        rule.points >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {rule.points >= 0 ? `+${rule.points}` : rule.points}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => deleteLeadScoringRule(rule.id)}
                        className="text-slate-400 hover:text-red-600"
                        aria-label={`Delete ${rule.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        {/* Transparent Score Explainability Inspector */}
        <Panel
          title="Score Breakdown Inspector"
          subtitle="Select a lead to audit every rule contributing to their score"
        >
          {rankedContacts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Add contacts to inspect lead scores.</p>
          ) : (
            <div className="space-y-4">
              <select
                aria-label="Select contact to inspect score"
                value={inspectedContact?.id || ''}
                onChange={(e) => setSelectedContactId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {rankedContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.firstName} {c.lastName} — {c.leadScore} pts ({c.qualificationStatus})
                  </option>
                ))}
              </select>

              {inspectedContact && inspectedEval && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-500">Computed Deterministic Score</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {inspectedEval.newScore} pts
                      </div>
                    </div>
                    <StatusText
                      tone={
                        inspectedEval.qualificationStatus === 'qualified'
                          ? 'positive'
                          : inspectedEval.qualificationStatus === 'hot'
                          ? 'warning'
                          : 'neutral'
                      }
                      label={inspectedEval.qualificationStatus.toUpperCase()}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-900">Contributing Factors</div>
                    {inspectedEval.matchedRules.length === 0 ? (
                      <p className="text-xs text-slate-500">No active rules matched this contact yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {inspectedEval.matchedRules.map(({ rule, reason }) => (
                          <div key={rule.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                            <div>
                              <div className="font-medium text-slate-900">{rule.name}</div>
                              <div className="text-slate-500">{reason}</div>
                            </div>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                rule.points >= 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {rule.points >= 0 ? `+${rule.points}` : rule.points}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <ModalDialog open={modalOpen} title="Add Lead Scoring Rule" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSaveRule} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Rule Name</label>
            <input
              required
              value={formState.name}
              onChange={(e) => setFormState({ ...formState, name: e.target.value })}
              placeholder="e.g. Enterprise Country Bonus"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={formState.category}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    category: e.target.value as LeadScoringRule['category'],
                    operator: e.target.value === 'behavior' ? 'event_occurred' : 'contains',
                    field: e.target.value === 'behavior' ? 'email_opened' : 'jobTitle',
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="attribute">Attribute Match</option>
                <option value="behavior">Behavior Event</option>
                <option value="decay">Decay / Negative</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Points Delta</label>
              <input
                required
                type="number"
                min={-500}
                max={500}
                value={formState.points}
                onChange={(e) => setFormState({ ...formState, points: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Field / Event</label>
              {formState.operator === 'event_occurred' ? (
                <select
                  value={formState.field}
                  onChange={(e) => setFormState({ ...formState, field: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="email_opened">email_opened</option>
                  <option value="link_clicked">link_clicked</option>
                  <option value="form_submitted">form_submitted</option>
                  <option value="unsubscribed">unsubscribed</option>
                </select>
              ) : (
                <input
                  required
                  value={formState.field}
                  onChange={(e) => setFormState({ ...formState, field: e.target.value })}
                  placeholder="jobTitle, country, lifecycleStage"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Operator</label>
              <select
                value={formState.operator}
                onChange={(e) =>
                  setFormState({ ...formState, operator: e.target.value as LeadScoringRule['operator'] })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="equals">Equals</option>
                <option value="contains">Contains</option>
                <option value="greater_than">Greater Than</option>
                <option value="event_occurred">Event Occurred</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Match Value</label>
            <input
              required
              value={formState.value}
              onChange={(e) => setFormState({ ...formState, value: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton onClick={() => setModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Rule</PrimaryButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
