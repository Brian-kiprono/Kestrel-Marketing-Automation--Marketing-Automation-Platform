import React, { useMemo, useState } from 'react';
import {
  Download,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { ContactInputSchema } from '../lib/validation';
import { evaluateLeadScore } from '../services/leadScoringEngine';
import type { ConsentStatus, Contact, LeadStatus, LifecycleStage } from '../types/domain';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

const PAGE_SIZE = 8;

export function ContactsView() {
  const {
    dataset,
    currentRole,
    saveContact,
    deleteContact,
    importContactsBulk,
    savePropertyDefinition,
    addSuppression,
  } = useWorkspace();

  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);
  const canManage = ROLE_PERMISSIONS.canManageOrg(currentRole);
  const canExport = ROLE_PERMISSIONS.canExportData(currentRole);

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [consentFilter, setConsentFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'score' | 'name' | 'recent'>('score');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailContactId, setDetailContactId] = useState<string | null>(null);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'firstName,lastName,email,companyName,jobTitle,country,lifecycleStage\nMercy,Kiprop,mercy@example.co.ke,Highland Tech,Marketing Lead,Kenya,mql'
  );

  const [propModalOpen, setPropModalOpen] = useState(false);
  const [propForm, setPropForm] = useState({
    key: '',
    label: '',
    fieldType: 'text' as 'text' | 'number' | 'date' | 'select' | 'boolean',
    optionsText: '',
    required: false,
  });

  const [formState, setFormState] = useState<{
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    companyName: string;
    jobTitle: string;
    country: string;
    city: string;
    lifecycleStage: LifecycleStage;
    leadStatus: LeadStatus;
    source: string;
    consentStatus: ConsentStatus;
    consentSource: string;
    tagsText: string;
    notes: string;
    customProperties: Record<string, string | number | boolean>;
  }>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    companyName: '',
    jobTitle: '',
    country: '',
    city: '',
    lifecycleStage: 'lead',
    leadStatus: 'new',
    source: 'Manual',
    consentStatus: 'subscribed',
    consentSource: 'Manual Entry',
    tagsText: '',
    notes: '',
    customProperties: {},
  });

  const filteredContacts = useMemo(() => {
    const list = dataset?.contacts || [];
    const q = search.trim().toLowerCase();
    const out = list.filter((c) => {
      if (stageFilter !== 'all' && c.lifecycleStage !== stageFilter) return false;
      if (consentFilter !== 'all' && c.consentStatus !== consentFilter) return false;
      if (!q) return true;
      return (
        `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.companyName || '').toLowerCase().includes(q) ||
        (c.country || '').toLowerCase().includes(q)
      );
    });

    out.sort((a, b) => {
      if (sortBy === 'score') return b.leadScore - a.leadScore;
      if (sortBy === 'name') return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });
    return out;
  }, [consentFilter, dataset?.contacts, search, sortBy, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredContacts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedContacts = filteredContacts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const detailContact = (dataset?.contacts || []).find((c) => c.id === detailContactId) || null;

  const openContactModal = (contact?: Contact) => {
    setFormError(null);
    if (contact) {
      setEditingContact(contact);
      setFormState({
        firstName: contact.firstName,
        lastName: contact.lastName,
        email: contact.email,
        phone: contact.phone || '',
        companyName: contact.companyName || '',
        jobTitle: contact.jobTitle || '',
        country: contact.country || '',
        city: contact.city || '',
        lifecycleStage: contact.lifecycleStage,
        leadStatus: contact.leadStatus,
        source: contact.source || 'Manual',
        consentStatus: contact.consentStatus,
        consentSource: contact.consentSource || 'Manual Entry',
        tagsText: (contact.tags || []).join(', '),
        notes: contact.notes || '',
        customProperties: contact.customProperties || {},
      });
    } else {
      setEditingContact(null);
      setFormState({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        companyName: '',
        jobTitle: '',
        country: '',
        city: '',
        lifecycleStage: 'lead',
        leadStatus: 'new',
        source: 'Manual',
        consentStatus: 'subscribed',
        consentSource: 'Manual Entry',
        tagsText: '',
        notes: '',
        customProperties: {},
      });
    }
    setEditModalOpen(true);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const tags = formState.tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = ContactInputSchema.safeParse({
      ...formState,
      tags,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Invalid contact fields');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveContact({
        ...(editingContact ? { id: editingContact.id } : {}),
        ...parsed.data,
        customProperties: formState.customProperties,
      });
      setEditModalOpen(false);
      setDetailContactId(saved.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save contact');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    const headers = [
      'firstName',
      'lastName',
      'email',
      'phone',
      'companyName',
      'jobTitle',
      'country',
      'city',
      'lifecycleStage',
      'leadStatus',
      'consentStatus',
      'leadScore',
    ];
    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredContacts.map((c) =>
      [
        c.firstName,
        c.lastName,
        c.email,
        c.phone,
        c.companyName,
        c.jobTitle,
        c.country,
        c.city,
        c.lifecycleStage,
        c.leadStatus,
        c.consentStatus,
        c.leadScore,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kestrel-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.trim());
    const parsedRows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((h, i) => {
        row[h] = cols[i] || '';
      });
      return {
        firstName: row.firstName || 'Contact',
        lastName: row.lastName || '',
        email: row.email,
        companyName: row.companyName || '',
        jobTitle: row.jobTitle || '',
        country: row.country || '',
        lifecycleStage: (row.lifecycleStage as LifecycleStage) || 'lead',
      };
    });
    await importContactsBulk(parsedRows);
    setImportOpen(false);
  };

  const handleBulkDelete = async () => {
    for (const id of selectedIds) {
      await deleteContact(id);
    }
    setSelectedIds([]);
  };

  if (!dataset) return null;

  const detailScoreBreakdown = detailContact
    ? evaluateLeadScore(
        detailContact,
        dataset.leadScoringRules,
        dataset.emailEvents,
        dataset.formSubmissions
      )
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contacts & Leads"
        description="Unified CRM directory with consent governance, custom properties, CSV import/export, and deterministic lead scoring."
        actions={
          <>
            {canManage && (
              <SecondaryButton onClick={() => setPropModalOpen(true)}>
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Custom Fields
              </SecondaryButton>
            )}
            {canExport && (
              <SecondaryButton onClick={handleExportCsv}>
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </SecondaryButton>
            )}
            {canWrite && (
              <SecondaryButton onClick={() => setImportOpen(true)}>
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </SecondaryButton>
            )}
            {canWrite && (
              <PrimaryButton onClick={() => openContactModal()}>
                <Plus className="w-4 h-4" />
                New Contact
              </PrimaryButton>
            )}
          </>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, company, country..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <select
            aria-label="Filter by lifecycle stage"
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All Stages</option>
            <option value="subscriber">Subscriber</option>
            <option value="lead">Lead</option>
            <option value="mql">MQL</option>
            <option value="sql">SQL</option>
            <option value="opportunity">Opportunity</option>
            <option value="customer">Customer</option>
          </select>
          <select
            aria-label="Filter by consent"
            value={consentFilter}
            onChange={(e) => {
              setConsentFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            <option value="all">All Consent</option>
            <option value="subscribed">Subscribed</option>
            <option value="pending">Pending</option>
            <option value="unsubscribed">Unsubscribed</option>
          </select>
          <select
            aria-label="Sort contacts"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'score' | 'name' | 'recent')}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg"
          >
            <option value="score">Sort: Highest Score</option>
            <option value="name">Sort: Name (A-Z)</option>
            <option value="recent">Sort: Most Recent</option>
          </select>
        </div>

        {canWrite && selectedIds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-600">{selectedIds.length} selected</span>
            <SecondaryButton onClick={handleBulkDelete}>
              <Trash2 className="w-3.5 h-3.5 text-red-600" />
              Delete Selected
            </SecondaryButton>
          </div>
        )}
      </div>

      {filteredContacts.length === 0 ? (
        <EmptyState
          title="No contacts found"
          description="Add a new contact manually, import a CSV list, or capture leads through your marketing forms."
          action={
            canWrite ? (
              <div className="flex gap-2">
                <SecondaryButton onClick={() => setImportOpen(true)}>Import CSV</SecondaryButton>
                <PrimaryButton onClick={() => openContactModal()}>Add Contact</PrimaryButton>
              </div>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    {canWrite && (
                      <th className="py-3 px-4 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select page contacts"
                          checked={
                            pagedContacts.length > 0 &&
                            pagedContacts.every((c) => selectedIds.includes(c.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(pagedContacts.map((c) => c.id));
                            } else {
                              setSelectedIds([]);
                            }
                          }}
                        />
                      </th>
                    )}
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Company & Role</th>
                    <th className="py-3 px-4">Stage / Consent</th>
                    <th className="py-3 px-4 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {pagedContacts.map((c) => {
                    const selected = detailContact?.id === c.id;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setDetailContactId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        {canWrite && (
                          <td
                            className="py-3 px-4"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(c.id)}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedIds((p) => [...p, c.id]);
                                else setSelectedIds((p) => p.filter((id) => id !== c.id));
                              }}
                            />
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {c.firstName} {c.lastName}
                          </div>
                          <div className="text-xs text-slate-500">{c.email}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="text-slate-800">{c.companyName || '—'}</div>
                          <div className="text-slate-500">{c.jobTitle || c.country || '—'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 text-xs text-slate-600">
                            <span className="uppercase font-medium text-slate-800">
                              {c.lifecycleStage}
                            </span>
                            <span aria-hidden="true">·</span>
                            <StatusText
                              tone={
                                c.consentStatus === 'subscribed'
                                  ? 'positive'
                                  : c.consentStatus === 'unsubscribed'
                                  ? 'danger'
                                  : 'warning'
                              }
                              label={c.consentStatus}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {c.leadScore}
                          </span>
                          <div className="text-[11px] text-slate-500 capitalize">
                            {c.qualificationStatus}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredContacts.length)} of {filteredContacts.length}
              </span>
              <div className="flex items-center gap-2">
                <SecondaryButton
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="py-1 px-2.5 text-xs"
                >
                  Previous
                </SecondaryButton>
                <SecondaryButton
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="py-1 px-2.5 text-xs"
                >
                  Next
                </SecondaryButton>
              </div>
            </div>
          </div>

          {/* Contact Profile Detail */}
          <Panel
            title={
              detailContact
                ? `${detailContact.firstName} ${detailContact.lastName}`
                : 'Contact Profile'
            }
            subtitle={detailContact ? detailContact.email : 'Select a contact to inspect profile and timeline'}
            action={
              detailContact && canWrite ? (
                <SecondaryButton onClick={() => openContactModal(detailContact)} className="py-1 px-2.5 text-xs">
                  Edit
                </SecondaryButton>
              ) : null
            }
          >
            {!detailContact ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Click any contact row to inspect properties, consent history, email events, and score breakdown.
              </p>
            ) : (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-slate-500">Company</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {detailContact.companyName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Location</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {[detailContact.city, detailContact.country].filter(Boolean).join(', ') || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Lifecycle</div>
                    <div className="font-medium text-slate-900 uppercase mt-0.5">
                      {detailContact.lifecycleStage}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Consent</div>
                    <div className="mt-0.5">
                      <StatusText
                        tone={
                          detailContact.consentStatus === 'subscribed'
                            ? 'positive'
                            : detailContact.consentStatus === 'unsubscribed'
                            ? 'danger'
                            : 'warning'
                        }
                        label={`${detailContact.consentStatus} (${detailContact.consentSource || 'Unknown'})`}
                      />
                    </div>
                  </div>
                </div>

                {detailContact.tags.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Tags</div>
                    <div className="text-slate-600">
                      {detailContact.tags.join(' · ')}
                    </div>
                  </div>
                )}

                {detailScoreBreakdown && (
                  <div className="space-y-2 pb-4 border-b border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">Lead Score Explanation</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {detailScoreBreakdown.newScore} pts ({detailScoreBreakdown.qualificationStatus})
                      </span>
                    </div>
                    {detailScoreBreakdown.matchedRules.length === 0 ? (
                      <p className="text-slate-500">No scoring rules currently matched.</p>
                    ) : (
                      <div className="space-y-1">
                        {detailScoreBreakdown.matchedRules.map(({ rule, reason }) => (
                          <div key={rule.id} className="flex items-center justify-between text-slate-600">
                            <span>{reason}</span>
                            <span
                              className={`font-mono tabular-nums font-medium ${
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
                )}

                <div className="space-y-2">
                  <div className="font-semibold text-slate-900">Engagement Timeline</div>
                  {(() => {
                    const events = dataset.emailEvents.filter(
                      (e) => e.contactId === detailContact.id
                    );
                    const subs = dataset.formSubmissions.filter(
                      (s) =>
                        s.contactId === detailContact.id ||
                        s.email.toLowerCase() === detailContact.email.toLowerCase()
                    );
                    if (events.length === 0 && subs.length === 0) {
                      return <p className="text-slate-500">No campaign or form events recorded yet.</p>;
                    }
                    return (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {subs.map((s) => (
                          <div key={s.id} className="text-slate-700">
                            Submitted form "{s.formName}" ·{' '}
                            <span className="font-mono text-slate-400">
                              {new Date(s.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                        {events.slice(0, 8).map((ev) => (
                          <div key={ev.id} className="text-slate-700">
                            Email {ev.eventType} ({ev.deliveryMode}) ·{' '}
                            <span className="font-mono text-slate-400">
                              {new Date(ev.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {canWrite && detailContact.consentStatus !== 'unsubscribed' && (
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        addSuppression(
                          detailContact.email,
                          'manual',
                          'CRM Profile Opt-Out'
                        )
                      }
                      className="text-xs font-medium text-red-700 hover:underline"
                    >
                      Unsubscribe & Add to Suppression List
                    </button>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* Create / Edit Contact Modal */}
      <ModalDialog
        open={editModalOpen}
        title={editingContact ? 'Edit Contact' : 'Create Contact'}
        onClose={() => setEditModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveContact} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">First Name</label>
              <input
                required
                value={formState.firstName}
                onChange={(e) => setFormState({ ...formState, firstName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Last Name</label>
              <input
                required
                value={formState.lastName}
                onChange={(e) => setFormState({ ...formState, lastName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                required
                type="email"
                value={formState.email}
                onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                value={formState.phone}
                onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
              <input
                value={formState.companyName}
                onChange={(e) => setFormState({ ...formState, companyName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
              <input
                value={formState.jobTitle}
                onChange={(e) => setFormState({ ...formState, jobTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <input
                value={formState.country}
                onChange={(e) => setFormState({ ...formState, country: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                value={formState.city}
                onChange={(e) => setFormState({ ...formState, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lifecycle Stage</label>
              <select
                value={formState.lifecycleStage}
                onChange={(e) =>
                  setFormState({ ...formState, lifecycleStage: e.target.value as LifecycleStage })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="subscriber">Subscriber</option>
                <option value="lead">Lead</option>
                <option value="mql">MQL</option>
                <option value="sql">SQL</option>
                <option value="opportunity">Opportunity</option>
                <option value="customer">Customer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Marketing Consent</label>
              <select
                value={formState.consentStatus}
                onChange={(e) =>
                  setFormState({ ...formState, consentStatus: e.target.value as ConsentStatus })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="subscribed">Subscribed</option>
                <option value="pending">Pending</option>
                <option value="unsubscribed">Unsubscribed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tags (comma-separated)</label>
            <input
              value={formState.tagsText}
              onChange={(e) => setFormState({ ...formState, tagsText: e.target.value })}
              placeholder="enterprise, nairobi-summit"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {dataset.propertyDefinitions.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-900">Custom Organization Properties</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {dataset.propertyDefinitions.map((pd) => (
                  <div key={pd.id}>
                    <label className="block text-xs font-medium text-slate-700 mb-1">{pd.label}</label>
                    {pd.fieldType === 'select' && pd.options ? (
                      <select
                        value={String(formState.customProperties[pd.key] || '')}
                        onChange={(e) =>
                          setFormState({
                            ...formState,
                            customProperties: { ...formState.customProperties, [pd.key]: e.target.value },
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">Select...</option>
                        {pd.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={pd.fieldType === 'number' ? 'number' : 'text'}
                        value={String(formState.customProperties[pd.key] || '')}
                        onChange={(e) =>
                          setFormState({
                            ...formState,
                            customProperties: {
                              ...formState.customProperties,
                              [pd.key]:
                                pd.fieldType === 'number' ? Number(e.target.value) : e.target.value,
                            },
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={formState.notes}
              onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {formError && <p className="text-xs text-red-700">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton onClick={() => setEditModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" loading={saving}>
              {editingContact ? 'Save Changes' : 'Create Contact'}
            </PrimaryButton>
          </div>
        </form>
      </ModalDialog>

      {/* CSV Import Modal */}
      <ModalDialog open={importOpen} title="Import Contacts via CSV" onClose={() => setImportOpen(false)}>
        <form onSubmit={handleCsvImport} className="space-y-4">
          <p className="text-xs text-slate-600">
            Paste CSV rows with headers including <code className="font-mono">email</code>,{' '}
            <code className="font-mono">firstName</code>, <code className="font-mono">lastName</code>,{' '}
            <code className="font-mono">companyName</code>, <code className="font-mono">country</code>.
          </p>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setImportOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Import Contacts</PrimaryButton>
          </div>
        </form>
      </ModalDialog>

      {/* Custom Property Schema Modal */}
      <ModalDialog
        open={propModalOpen}
        title="Define Custom Contact Property"
        onClose={() => setPropModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await savePropertyDefinition({
              key: propForm.key.replace(/[^a-zA-Z0-9_]/g, '_'),
              label: propForm.label,
              fieldType: propForm.fieldType,
              options: propForm.optionsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              required: propForm.required,
            });
            setPropModalOpen(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Display Label</label>
            <input
              required
              value={propForm.label}
              onChange={(e) => setPropForm({ ...propForm, label: e.target.value })}
              placeholder="e.g. Monthly Ad Spend"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Property Key</label>
              <input
                required
                pattern="^[a-zA-Z0-9_]+$"
                value={propForm.key}
                onChange={(e) => setPropForm({ ...propForm, key: e.target.value })}
                placeholder="monthly_ad_spend"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Field Type</label>
              <select
                value={propForm.fieldType}
                onChange={(e) =>
                  setPropForm({
                    ...propForm,
                    fieldType: e.target.value as 'text' | 'number' | 'date' | 'select' | 'boolean',
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="select">Dropdown Select</option>
                <option value="date">Date</option>
              </select>
            </div>
          </div>
          {propForm.fieldType === 'select' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Options (comma-separated)</label>
              <input
                value={propForm.optionsText}
                onChange={(e) => setPropForm({ ...propForm, optionsText: e.target.value })}
                placeholder="Starter, Growth, Enterprise"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setPropModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Add Property</PrimaryButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
