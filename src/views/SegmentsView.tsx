import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { evaluateSegmentMembers } from '../services/segmentEngine';
import type { Segment, SegmentCondition, SegmentOperator } from '../types/domain';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui/Primitives';

const FIELD_OPTIONS = [
  { value: 'country', label: 'Country' },
  { value: 'city', label: 'City' },
  { value: 'lifecycleStage', label: 'Lifecycle Stage' },
  { value: 'leadStatus', label: 'Lead Status' },
  { value: 'leadScore', label: 'Lead Score' },
  { value: 'consentStatus', label: 'Consent Status' },
  { value: 'companyName', label: 'Company Name' },
  { value: 'tags', label: 'Tag' },
  { value: 'lastActivityAt', label: 'Last Activity Date' },
];

const OPERATOR_OPTIONS: Array<{ value: SegmentOperator; label: string }> = [
  { value: 'equals', label: 'Equals' },
  { value: 'not_equals', label: 'Does not equal' },
  { value: 'contains', label: 'Contains' },
  { value: 'greater_than', label: 'Greater than' },
  { value: 'less_than', label: 'Less than' },
  { value: 'has_tag', label: 'Has tag' },
  { value: 'in_last_days', label: 'Within last N days' },
  { value: 'opened_campaign', label: 'Opened campaign ID' },
  { value: 'submitted_form', label: 'Submitted form ID' },
];

export function SegmentsView() {
  const { dataset, currentRole, saveSegment, deleteSegment } = useWorkspace();
  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Segment | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [segType, setSegType] = useState<'dynamic' | 'static'>('dynamic');
  const [operator, setOperator] = useState<'AND' | 'OR'>('AND');
  const [conditions, setConditions] = useState<SegmentCondition[]>([]);
  const [staticIds, setStaticIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const segments = dataset?.segments || [];
  const activeSegment = segments.find((s) => s.id === selectedId) || segments[0] || null;

  const evalCtx = useMemo(
    () => ({
      emailEvents: dataset?.emailEvents || [],
      formSubmissions: dataset?.formSubmissions || [],
    }),
    [dataset?.emailEvents, dataset?.formSubmissions]
  );

  const livePreviewContacts = useMemo(() => {
    if (!dataset) return [];
    const draft: Segment = {
      id: 'preview',
      orgId: dataset.organization.id,
      name,
      type: segType,
      operator,
      conditions,
      staticContactIds: staticIds,
      contactCount: 0,
      createdBy: '',
    };
    return evaluateSegmentMembers(draft, dataset.contacts, evalCtx);
  }, [conditions, dataset, evalCtx, name, operator, segType, staticIds]);

  const activeMembers = useMemo(() => {
    if (!dataset || !activeSegment) return [];
    return evaluateSegmentMembers(activeSegment, dataset.contacts, evalCtx);
  }, [activeSegment, dataset, evalCtx]);

  const openEditor = (seg?: Segment) => {
    if (seg) {
      setEditing(seg);
      setName(seg.name);
      setDescription(seg.description || '');
      setSegType(seg.type);
      setOperator(seg.operator);
      setConditions(seg.conditions.length ? seg.conditions : []);
      setStaticIds(seg.staticContactIds || []);
    } else {
      setEditing(null);
      setName('');
      setDescription('');
      setSegType('dynamic');
      setOperator('AND');
      setConditions([
        { id: `cond_${Date.now()}`, field: 'country', operator: 'equals', value: 'Kenya' },
      ]);
      setStaticIds([]);
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSegment({
        ...(editing ? { id: editing.id } : {}),
        name: name.trim(),
        description: description.trim(),
        type: segType,
        operator,
        conditions: segType === 'dynamic' ? conditions : [],
        staticContactIds: segType === 'static' ? staticIds : [],
      });
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  if (!dataset) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lists & Audience Segments"
        description="Build dynamic rule-driven segments and static curated lists evaluated against CRM properties and events."
        actions={
          canWrite ? (
            <PrimaryButton onClick={() => openEditor()}>
              <Plus className="w-4 h-4" />
              New Segment
            </PrimaryButton>
          ) : null
        }
      />

      {segments.length === 0 ? (
        <EmptyState
          title="No audience segments defined"
          description="Create dynamic segments using AND/OR property and behavioral conditions to target email campaigns."
          action={canWrite ? <PrimaryButton onClick={() => openEditor()}>Create Segment</PrimaryButton> : null}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-3">
            {segments.map((seg) => {
              const count = evaluateSegmentMembers(seg, dataset.contacts, evalCtx).length;
              const isSelected = activeSegment?.id === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setSelectedId(seg.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-white border-blue-600'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900">{seg.name}</div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 shrink-0">
                      {count}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {seg.type === 'dynamic' ? `Dynamic · ${seg.operator} (${seg.conditions.length} rules)` : 'Static List'}
                  </div>
                </button>
              );
            })}
          </div>

          <Panel
            className="lg:col-span-2"
            title={activeSegment?.name || 'Segment'}
            subtitle={activeSegment?.description || 'Live evaluated audience membership'}
            action={
              canWrite && activeSegment ? (
                <div className="flex items-center gap-2">
                  <SecondaryButton onClick={() => openEditor(activeSegment)}>Edit Rules</SecondaryButton>
                  <SecondaryButton onClick={() => deleteSegment(activeSegment.id)}>
                    <Trash2 className="w-3.5 h-3.5 text-red-600" />
                  </SecondaryButton>
                </div>
              ) : null
            }
          >
            {activeSegment && (
              <div className="space-y-4">
                {activeSegment.type === 'dynamic' && activeSegment.conditions.length > 0 && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1">
                    <div className="font-semibold text-slate-900">
                      Match {activeSegment.operator === 'AND' ? 'all' : 'any'} conditions:
                    </div>
                    {activeSegment.conditions.map((c) => (
                      <div key={c.id} className="font-mono text-[11px]">
                        {c.negate ? 'NOT ' : ''}
                        {c.field} {c.operator} "{c.value}"
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Users className="w-3.5 h-3.5" />
                    {activeMembers.length} qualifying contact{activeMembers.length === 1 ? '' : 's'}
                  </span>
                </div>

                {activeMembers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No contacts currently match these segment criteria.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-3">Contact</th>
                          <th className="py-2.5 px-3">Company</th>
                          <th className="py-2.5 px-3">Stage</th>
                          <th className="py-2.5 px-3 text-right">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeMembers.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-900">
                                {c.firstName} {c.lastName}
                              </div>
                              <div className="text-slate-500">{c.email}</div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{c.companyName || '—'}</td>
                            <td className="py-2.5 px-3 text-slate-600 uppercase">{c.lifecycleStage}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                              {c.leadScore}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        title={editing ? 'Edit Segment' : 'Create Audience Segment'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Segment Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Subscribed MQLs in Kenya"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Segment Type</label>
              <select
                value={segType}
                onChange={(e) => setSegType(e.target.value as 'dynamic' | 'static')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="dynamic">Dynamic (Rule-based)</option>
                <option value="static">Static (Manual Selection)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain the targeting intent for your team"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {segType === 'dynamic' ? (
            <div className="space-y-3 border border-slate-200 rounded-lg p-3.5 bg-slate-50">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-slate-700">Logical Operator:</span>
                  <select
                    value={operator}
                    onChange={(e) => setOperator(e.target.value as 'AND' | 'OR')}
                    className="px-2 py-1 border border-slate-200 rounded bg-white text-xs font-medium"
                  >
                    <option value="AND">AND (Match all)</option>
                    <option value="OR">OR (Match any)</option>
                  </select>
                </div>
                <SecondaryButton
                  onClick={() =>
                    setConditions((prev) => [
                      ...prev,
                      { id: `cond_${Date.now()}`, field: 'country', operator: 'equals', value: '' },
                    ])
                  }
                  className="py-1 px-2.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Condition
                </SecondaryButton>
              </div>

              <div className="space-y-2">
                {conditions.map((cond, idx) => (
                  <div key={cond.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <select
                      value={cond.field}
                      onChange={(e) => {
                        const val = e.target.value;
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, field: val } : c))
                        );
                      }}
                      className="sm:col-span-4 px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                    >
                      {FIELD_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                      {(dataset.propertyDefinitions || []).map((pd) => (
                        <option key={pd.key} value={`custom.${pd.key}`}>
                          Custom: {pd.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={cond.operator}
                      onChange={(e) => {
                        const val = e.target.value as SegmentOperator;
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, operator: val } : c))
                        );
                      }}
                      className="sm:col-span-3 px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                    >
                      {OPERATOR_OPTIONS.map((op) => (
                        <option key={op.value} value={op.value}>
                          {op.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={cond.value}
                      onChange={(e) => {
                        const val = e.target.value;
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, value: val } : c))
                        );
                      }}
                      placeholder="Value"
                      className="sm:col-span-3 px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                    />
                    <label className="sm:col-span-1 flex items-center gap-1 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={Boolean(cond.negate)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setConditions((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, negate: checked } : c))
                          );
                        }}
                      />
                      NOT
                    </label>
                    <button
                      type="button"
                      onClick={() => setConditions((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 text-slate-400 hover:text-red-600 flex justify-end"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {dataset.contacts.map((c) => {
                const checked = staticIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-slate-50"
                  >
                    <span>
                      {c.firstName} {c.lastName} ({c.email})
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) setStaticIds((prev) => [...prev, c.id]);
                        else setStaticIds((prev) => prev.filter((id) => id !== c.id));
                      }}
                    />
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-xs text-slate-600 font-mono tabular-nums">
              Live match preview: {livePreviewContacts.length} contact(s)
            </span>
            <div className="flex gap-2">
              <SecondaryButton onClick={() => setModalOpen(false)}>Cancel</SecondaryButton>
              <PrimaryButton type="submit" loading={saving}>
                Save Segment
              </PrimaryButton>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
