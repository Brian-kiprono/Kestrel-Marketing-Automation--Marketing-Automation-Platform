import React, { useMemo, useState } from 'react';
import { Building2, Plus, Search } from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { CompanyInputSchema } from '../lib/validation';
import type { Company } from '../types/domain';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui/Primitives';

export function CompaniesView() {
  const { dataset, currentRole, saveCompany } = useWorkspace();
  const [search, setSearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [formState, setFormState] = useState({
    name: '',
    domain: '',
    industry: '',
    country: '',
    city: '',
    size: '11-50',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const filtered = useMemo(() => {
    const list = dataset?.companies || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.domain || '').toLowerCase().includes(q) ||
        (c.industry || '').toLowerCase().includes(q)
    );
  }, [dataset?.companies, search]);

  const openModal = (comp?: Company) => {
    setFormError(null);
    if (comp) {
      setEditing(comp);
      setFormState({
        name: comp.name,
        domain: comp.domain || '',
        industry: comp.industry || '',
        country: comp.country || '',
        city: comp.city || '',
        size: comp.size || '11-50',
      });
    } else {
      setEditing(null);
      setFormState({ name: '', domain: '', industry: '', country: '', city: '', size: '11-50' });
    }
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = CompanyInputSchema.safeParse(formState);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Invalid company input');
      return;
    }
    setSaving(true);
    try {
      await saveCompany({
        ...(editing ? { id: editing.id } : {}),
        ...parsed.data,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save company');
    } finally {
      setSaving(false);
    }
  };

  if (!dataset) return null;

  const associatedContacts = selectedCompany
    ? dataset.contacts.filter(
        (c) =>
          c.companyId === selectedCompany.id ||
          (c.companyName || '').toLowerCase() === selectedCompany.name.toLowerCase()
      )
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Companies"
        description="Manage B2B accounts and view associated CRM contacts."
        actions={
          canWrite ? (
            <PrimaryButton onClick={() => openModal()}>
              <Plus className="w-4 h-4" />
              Add Company
            </PrimaryButton>
          ) : null
        }
      />

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by company, domain, or industry..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No companies match your view"
          description="Create B2B company accounts to link contacts, track industry segments, and organize account-based marketing."
          action={
            canWrite ? (
              <PrimaryButton onClick={() => openModal()}>Create First Company</PrimaryButton>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Company</th>
                    <th className="py-3 px-4">Industry</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4 text-right">Contacts</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((comp) => {
                    const count = dataset.contacts.filter(
                      (c) =>
                        c.companyId === comp.id ||
                        (c.companyName || '').toLowerCase() === comp.name.toLowerCase()
                    ).length;
                    const active = selectedCompany?.id === comp.id;
                    return (
                      <tr
                        key={comp.id}
                        onClick={() => setSelectedCompany(comp)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{comp.name}</div>
                          <div className="text-xs text-slate-500 font-mono">{comp.domain || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{comp.industry || '—'}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {[comp.city, comp.country].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                          {count}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openModal(comp);
                              }}
                              className="text-xs font-medium text-blue-600 hover:underline"
                            >
                              Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <Panel
            title={selectedCompany ? selectedCompany.name : 'Account Details'}
            subtitle={selectedCompany ? selectedCompany.domain || selectedCompany.industry : 'Select a company row to inspect contacts'}
          >
            {!selectedCompany ? (
              <div className="py-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                <Building2 className="w-6 h-6 text-slate-300" />
                <span>Click any company row to inspect its profile and linked contacts.</span>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="text-slate-500">Industry</div>
                    <div className="font-medium text-slate-900 mt-0.5">{selectedCompany.industry || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Team Size</div>
                    <div className="font-medium text-slate-900 mt-0.5 font-mono">{selectedCompany.size || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Location</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {[selectedCompany.city, selectedCompany.country].filter(Boolean).join(', ') || '—'}
                    </div>
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-900 mb-2">
                    Associated Contacts ({associatedContacts.length})
                  </div>
                  {associatedContacts.length === 0 ? (
                    <p className="text-slate-500">No contacts linked to this company yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {associatedContacts.map((c) => (
                        <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {c.firstName} {c.lastName}
                            </div>
                            <div className="text-slate-500 truncate">{c.jobTitle || c.email}</div>
                          </div>
                          <span className="font-mono tabular-nums text-slate-700 shrink-0">
                            {c.leadScore} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        title={editing ? `Edit ${editing.name}` : 'Create Company'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
            <input
              required
              value={formState.name}
              onChange={(e) => setFormState({ ...formState, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Domain</label>
              <input
                value={formState.domain}
                onChange={(e) => setFormState({ ...formState, domain: e.target.value })}
                placeholder="example.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
              <input
                value={formState.industry}
                onChange={(e) => setFormState({ ...formState, industry: e.target.value })}
                placeholder="Financial Services"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <input
                value={formState.country}
                onChange={(e) => setFormState({ ...formState, country: e.target.value })}
                placeholder="Kenya"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                value={formState.city}
                onChange={(e) => setFormState({ ...formState, city: e.target.value })}
                placeholder="Nairobi"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          {formError && <p className="text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <SecondaryButton onClick={() => setModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" loading={saving}>
              {editing ? 'Save Changes' : 'Create Company'}
            </PrimaryButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
