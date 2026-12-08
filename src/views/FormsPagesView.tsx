import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileText, Globe, Plus } from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import type { FormField, LandingPage, MarketingForm } from '../types/domain';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

export function FormsPagesView() {
  const {
    dataset,
    currentRole,
    saveForm,
    submitMarketingForm,
    saveLandingPage,
    notifyToast,
  } = useWorkspace();
  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const [tab, setTab] = useState<'forms' | 'pages' | 'submissions'>('forms');
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [pageModalOpen, setPageModalOpen] = useState(false);

  // Interactive test submission state
  const [testEmail, setTestEmail] = useState('');
  const [testFirstName, setTestFirstName] = useState('');
  const [testLastName, setTestLastName] = useState('');
  const [testCompany, setTestCompany] = useState('');
  const [testConsent, setTestConsent] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);

  // Create Form modal state
  const [newFormName, setNewFormName] = useState('');
  const [newFormSlug, setNewFormSlug] = useState('');
  const [newFormSuccess, setNewFormSuccess] = useState(
    'Thank you! Our team has received your inquiry.'
  );

  // Create Landing Page modal state
  const [lpTitle, setLpTitle] = useState('');
  const [lpSlug, setLpSlug] = useState('');
  const [lpHeadline, setLpHeadline] = useState('');
  const [lpSubheadline, setLpSubheadline] = useState('');
  const [lpHeroImage, setLpHeroImage] = useState('');
  const [lpFormId, setLpFormId] = useState('');

  const activeForm = useMemo(() => {
    if (!dataset) return null;
    return dataset.forms.find((f) => f.id === selectedFormId) || dataset.forms[0] || null;
  }, [dataset, selectedFormId]);

  if (!dataset) return null;

  const handleTestSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeForm) return;
    setSubmitting(true);
    setLastReceipt(null);
    try {
      await submitMarketingForm(activeForm.id, {
        email: testEmail,
        consentGranted: testConsent,
        fields: {
          firstName: testFirstName || 'Guest',
          lastName: testLastName || 'Lead',
          companyName: testCompany || '',
        },
      });
      setLastReceipt(activeForm.successMessage);
      setTestEmail('');
      setTestFirstName('');
      setTestLastName('');
      setTestCompany('');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Form submission rejected', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const defaultFields: FormField[] = [
      { id: 'ff_1', key: 'firstName', label: 'First Name', type: 'text', required: true },
      { id: 'ff_2', key: 'lastName', label: 'Last Name', type: 'text', required: true },
      { id: 'ff_3', key: 'email', label: 'Work Email', type: 'email', required: true },
      { id: 'ff_4', key: 'companyName', label: 'Company', type: 'text', required: false },
      {
        id: 'ff_5',
        key: 'consent',
        label: 'I agree to receive relevant marketing communications.',
        type: 'consent',
        required: false,
      },
    ];
    await saveForm({
      name: newFormName.trim(),
      slug: (newFormSlug || newFormName).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: 'Lead capture form with consent tracking and rate-limited server endpoint.',
      fields: defaultFields,
      submitLabel: 'Submit Request',
      successMessage: newFormSuccess.trim(),
      status: 'published',
    });
    setNewFormName('');
    setNewFormSlug('');
    setFormModalOpen(false);
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveLandingPage({
      title: lpTitle.trim(),
      slug: (lpSlug || lpTitle).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      headline: lpHeadline.trim(),
      subheadline: lpSubheadline.trim(),
      heroImageUrl: lpHeroImage || dataset.assets[0]?.url || '',
      ctaLabel: 'Request Access',
      formId: lpFormId || dataset.forms[0]?.id,
      status: 'published',
    });
    setLpTitle('');
    setLpSlug('');
    setLpHeadline('');
    setLpSubheadline('');
    setPageModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lead Capture Forms & Landing Pages"
        description="Build rate-limited marketing forms that capture explicit consent and automatically create or update CRM contacts."
        actions={
          canWrite ? (
            <>
              <SecondaryButton onClick={() => setPageModalOpen(true)}>
                <Globe className="w-4 h-4" />
                New Landing Page
              </SecondaryButton>
              <PrimaryButton onClick={() => setFormModalOpen(true)}>
                <Plus className="w-4 h-4" />
                New Form
              </PrimaryButton>
            </>
          ) : undefined
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['forms', 'pages', 'submissions'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
              tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t === 'forms'
              ? `Forms (${dataset.forms.length})`
              : t === 'pages'
              ? `Landing Pages (${dataset.landingPages.length})`
              : `Submissions (${dataset.formSubmissions.length})`}
          </button>
        ))}
      </div>

      {tab === 'forms' && (
        dataset.forms.length === 0 ? (
          <EmptyState
            title="No forms created"
            description="Create a lead capture form with honeypot spam protection and GDPR consent logging."
            action={
              canWrite ? (
                <PrimaryButton onClick={() => setFormModalOpen(true)}>Create Form</PrimaryButton>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5">
              <Panel title="Published & Draft Forms">
                <div className="divide-y divide-slate-100 -mx-5 -my-5">
                  {dataset.forms.map((f: MarketingForm) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setSelectedFormId(f.id);
                        setLastReceipt(null);
                      }}
                      className={`w-full text-left px-5 py-3.5 transition-colors ${
                        activeForm?.id === f.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{f.name}</span>
                        <StatusText
                          tone={f.status === 'published' ? 'positive' : 'neutral'}
                          label={f.status}
                        />
                      </div>
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        /api/public/forms/{f.slug}/submit · {f.submissionCount} submissions
                      </div>
                    </button>
                  ))}
                </div>
              </Panel>
            </div>

            <div className="lg:col-span-7">
              {activeForm && (
                <Panel
                  title={`Live Form Runner: ${activeForm.name}`}
                  subtitle="Submitting sends a validated request through /api/public/forms/:slug/submit and writes to CRM contacts."
                >
                  <form onSubmit={handleTestSubmission} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          First Name *
                        </label>
                        <input
                          required
                          value={testFirstName}
                          onChange={(e) => setTestFirstName(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Last Name *
                        </label>
                        <input
                          required
                          value={testLastName}
                          onChange={(e) => setTestLastName(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Work Email *
                        </label>
                        <input
                          required
                          type="email"
                          value={testEmail}
                          onChange={(e) => setTestEmail(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Company
                        </label>
                        <input
                          value={testCompany}
                          onChange={(e) => setTestCompany(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                    <label className="flex items-start gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={testConsent}
                        onChange={(e) => setTestConsent(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        Opt-in consent granted (updates CRM `consentStatus` to subscribed with attribution source)
                      </span>
                    </label>
                    <PrimaryButton type="submit" loading={submitting}>
                      <FileText className="w-4 h-4" />
                      {activeForm.submitLabel}
                    </PrimaryButton>
                    {lastReceipt && (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{lastReceipt}</span>
                      </div>
                    )}
                  </form>
                </Panel>
              )}
            </div>
          </div>
        )
      )}

      {tab === 'pages' && (
        <div className="grid gap-5 md:grid-cols-2">
          {dataset.landingPages.map((lp: LandingPage) => (
            <Panel
              key={lp.id}
              title={lp.title}
              subtitle={`/p/${lp.slug}`}
              action={
                <StatusText
                  tone={lp.status === 'published' ? 'positive' : 'neutral'}
                  label={`${lp.status} · ${lp.views} views`}
                />
              }
            >
              {lp.heroImageUrl && (
                <img
                  src={lp.heroImageUrl}
                  alt={lp.title}
                  className="w-full h-44 object-cover rounded-lg border border-slate-200 mb-4"
                />
              )}
              <h3 className="text-base font-semibold text-slate-900">{lp.headline}</h3>
              {lp.subheadline && (
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{lp.subheadline}</p>
              )}
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Linked Form:{' '}
                  {dataset.forms.find((f) => f.id === lp.formId)?.name || 'None'}
                </span>
                <span>CTA: {lp.ctaLabel || 'Submit'}</span>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {tab === 'submissions' && (
        <Panel title="Captured Form Submissions">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Form</th>
                  <th className="py-2.5 pr-4 font-medium">Email</th>
                  <th className="py-2.5 pr-4 font-medium">Consent</th>
                  <th className="py-2.5 font-medium">Submitted At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {dataset.formSubmissions.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{sub.formName}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{sub.email}</td>
                    <td className="py-2.5 pr-4">
                      <StatusText
                        tone={sub.consentGranted ? 'positive' : 'neutral'}
                        label={sub.consentGranted ? 'Opted In' : 'Pending'}
                      />
                    </td>
                    <td className="py-2.5 text-slate-500">
                      {new Date(sub.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <ModalDialog open={formModalOpen} title="Create Marketing Form" onClose={() => setFormModalOpen(false)}>
        <form onSubmit={handleCreateForm} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Form Name</label>
            <input
              required
              value={newFormName}
              onChange={(e) => setNewFormName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Endpoint Slug</label>
            <input
              placeholder="e.g. q1-enterprise-demo"
              value={newFormSlug}
              onChange={(e) => setNewFormSlug(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Success Confirmation Message</label>
            <input
              required
              value={newFormSuccess}
              onChange={(e) => setNewFormSuccess(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setFormModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Create Form</PrimaryButton>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={pageModalOpen} title="Create Landing Page" onClose={() => setPageModalOpen(false)}>
        <form onSubmit={handleCreatePage} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Page Title</label>
            <input
              required
              value={lpTitle}
              onChange={(e) => setLpTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">URL Slug</label>
            <input
              placeholder="executive-briefing"
              value={lpSlug}
              onChange={(e) => setLpSlug(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Headline</label>
            <input
              required
              value={lpHeadline}
              onChange={(e) => setLpHeadline(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subheadline</label>
            <textarea
              rows={2}
              value={lpSubheadline}
              onChange={(e) => setLpSubheadline(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hero Media</label>
              <select
                value={lpHeroImage}
                onChange={(e) => setLpHeroImage(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Default Hero</option>
                {dataset.assets.map((a) => (
                  <option key={a.id} value={a.url}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Linked Form</label>
              <select
                value={lpFormId}
                onChange={(e) => setLpFormId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {dataset.forms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setPageModalOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Publish Page</PrimaryButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
