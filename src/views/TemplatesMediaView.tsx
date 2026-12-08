import React, { useState } from 'react';
import { Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { isSafeHttpUrl } from '../lib/validation';
import type { EmailBlock, EmailTemplate } from '../types/domain';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui/Primitives';

export function TemplatesMediaView() {
  const {
    dataset,
    currentRole,
    saveEmailTemplate,
    addMediaAsset,
    deleteMediaAsset,
    notifyToast,
  } = useWorkspace();
  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const [tab, setTab] = useState<'templates' | 'media'>('templates');
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('Lifecycle');
  const [tplSubject, setTplSubject] = useState('');
  const [tplHeadline, setTplHeadline] = useState('');
  const [tplBody, setTplBody] = useState('');

  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaName, setMediaName] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaAlt, setMediaAlt] = useState('');

  if (!dataset) return null;

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const blocks: EmailBlock[] = [
      { id: 't_1', type: 'header', content: tplHeadline || tplSubject, align: 'left' },
      { id: 't_2', type: 'text', content: tplBody || 'Write your update for {{firstName | there}}.', align: 'left' },
      {
        id: 't_3',
        type: 'button',
        content: 'Learn More',
        href: 'https://example.com',
        align: 'left',
        backgroundColor: '#2563eb',
      },
    ];
    await saveEmailTemplate({
      name: tplName.trim(),
      category: tplCategory.trim(),
      subject: tplSubject.trim(),
      previewText: tplHeadline.trim(),
      blocks,
    });
    setTplName('');
    setTplSubject('');
    setTplHeadline('');
    setTplBody('');
    setTplOpen(false);
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSafeHttpUrl(mediaUrl.trim())) {
      notifyToast('Media URL must start with https://, http://, or /', 'error');
      return;
    }
    await addMediaAsset({
      name: mediaName.trim(),
      fileType: mediaUrl.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
      sizeBytes: 128000,
      url: mediaUrl.trim(),
      altText: mediaAlt.trim() || mediaName.trim(),
    });
    setMediaName('');
    setMediaUrl('');
    setMediaAlt('');
    setMediaOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Templates & Media Library"
        description="Manage reusable structured email templates and organization-scoped visual assets."
        actions={
          canWrite ? (
            tab === 'templates' ? (
              <PrimaryButton onClick={() => setTplOpen(true)}>
                <Plus className="w-4 h-4" />
                New Template
              </PrimaryButton>
            ) : (
              <PrimaryButton onClick={() => setMediaOpen(true)}>
                <Plus className="w-4 h-4" />
                Add Media Asset
              </PrimaryButton>
            )
          ) : undefined
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('templates')}
          className={`px-3 py-1 text-xs font-medium rounded-md ${
            tab === 'templates' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Email Templates ({dataset.emailTemplates.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('media')}
          className={`px-3 py-1 text-xs font-medium rounded-md ${
            tab === 'media' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Media Library ({dataset.assets.length})
        </button>
      </div>

      {tab === 'templates' ? (
        dataset.emailTemplates.length === 0 ? (
          <EmptyState
            title="No email templates yet"
            description="Create reusable structured templates to accelerate campaign production across your workspace."
            action={
              canWrite ? (
                <PrimaryButton onClick={() => setTplOpen(true)}>Create First Template</PrimaryButton>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {dataset.emailTemplates.map((tpl: EmailTemplate) => (
              <Panel
                key={tpl.id}
                title={tpl.name}
                subtitle={`${tpl.category || 'General'} · ${tpl.blocks.length} blocks`}
              >
                <div className="text-xs font-medium text-slate-700">Subject: {tpl.subject}</div>
                {tpl.previewText && (
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">{tpl.previewText}</p>
                )}
                <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                  Use inside Campaigns → New Campaign → Load From Template.
                </div>
              </Panel>
            ))}
          </div>
        )
      ) : dataset.assets.length === 0 ? (
        <EmptyState
          title="No media assets registered"
          description="Register validated image URLs or uploaded campaign visuals for use in emails and landing pages."
          action={
            canWrite ? (
              <PrimaryButton onClick={() => setMediaOpen(true)}>Add Media Asset</PrimaryButton>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {dataset.assets.map((asset) => (
            <div
              key={asset.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="h-40 bg-slate-100 relative overflow-hidden">
                <img
                  src={asset.url}
                  alt={asset.altText || asset.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 truncate">{asset.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {asset.fileType} · {Math.round(asset.sizeBytes / 1024)} KB
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(asset.url);
                      notifyToast('Asset URL copied to clipboard.', 'info');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Copy URL
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => deleteMediaAsset(asset.id)}
                      aria-label={`Delete ${asset.name}`}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ModalDialog open={tplOpen} title="New Email Template" onClose={() => setTplOpen(false)}>
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Template Name</label>
              <input
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Subject</label>
            <input
              required
              value={tplSubject}
              onChange={(e) => setTplSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Header Text</label>
            <input
              value={tplHeadline}
              onChange={(e) => setTplHeadline(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Body Copy</label>
            <textarea
              rows={3}
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setTplOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Save Template</PrimaryButton>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={mediaOpen} title="Register Media Asset" onClose={() => setMediaOpen(false)}>
        <form onSubmit={handleAddMedia} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Asset Name</label>
            <input
              required
              value={mediaName}
              onChange={(e) => setMediaName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Image URL (https:// or /src/assets/...)
            </label>
            <input
              required
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="/src/assets/images/media_product_launch_hero_1796573108868.jpg"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Alt Text</label>
            <input
              value={mediaAlt}
              onChange={(e) => setMediaAlt(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setMediaOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">Add Asset</PrimaryButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
