import React, { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  ChevronDown,
  FileText,
  Filter,
  GitBranch,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  Target,
  Users,
  X,
} from 'lucide-react';
import { BRAND, ROLE_LABELS } from '../config/brand';
import { useTheme, type ThemePreference } from '../context/ThemeContext';
import { useWorkspace } from '../context/WorkspaceContext';

export type NavSectionKey =
  | 'dashboard'
  | 'contacts'
  | 'companies'
  | 'segments'
  | 'lead-scoring'
  | 'campaigns'
  | 'workflows'
  | 'forms'
  | 'templates'
  | 'analytics'
  | 'settings';

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{ key: NavSectionKey; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    group: 'Overview',
    items: [{ key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'CRM',
    items: [
      { key: 'contacts', label: 'Contacts & Leads', icon: Users },
      { key: 'companies', label: 'Companies', icon: Building2 },
      { key: 'segments', label: 'Segments & Lists', icon: Filter },
      { key: 'lead-scoring', label: 'Lead Scoring', icon: Target },
    ],
  },
  {
    group: 'Marketing',
    items: [
      { key: 'campaigns', label: 'Email Campaigns', icon: Mail },
      { key: 'forms', label: 'Forms & Pages', icon: FileText },
      { key: 'templates', label: 'Templates & Media', icon: ImageIcon },
    ],
  },
  {
    group: 'Automation',
    items: [{ key: 'workflows', label: 'Workflow Builder', icon: GitBranch }],
  },
  {
    group: 'Analytics',
    items: [{ key: 'analytics', label: 'Performance', icon: BarChart3 }],
  },
  {
    group: 'Workspace',
    items: [{ key: 'settings', label: 'Settings & Team', icon: Settings }],
  },
];

export function AppShell({
  activeNav,
  onNavigate,
  children,
}: {
  activeNav: NavSectionKey;
  onNavigate: (nav: NavSectionKey) => void;
  children: ReactNode;
}) {
  const {
    mode,
    setMode,
    user,
    memberships,
    activeOrgId,
    switchOrganization,
    currentRole,
    dataset,
    resetDemoData,
    logout,
    markNotificationRead,
    toasts,
    dismissToast,
  } = useWorkspace();
  const { preference, setPreference } = useTheme();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = (dataset?.notifications || []).filter((n) => !n.read).length;
  const activeLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.key === activeNav)?.label || 'Dashboard';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-100/90 text-slate-700 border-r border-slate-200 select-none">
      <div className="px-5 h-14 flex items-center justify-between border-b border-slate-200/80 shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          {BRAND.name}
        </span>
        <span className="text-[11px] font-mono text-slate-500">
          {mode === 'demo' ? 'DEMO' : 'PROD'}
        </span>
      </div>

      {/* Organization Switcher */}
      <div className="px-3 py-3 border-b border-slate-200/80">
        {mode === 'demo' ? (
          <div className="px-2.5 py-2 rounded-lg bg-white/80 border border-slate-200/70">
            <div className="text-xs font-medium text-slate-900 truncate">
              {dataset?.organization.name || 'Demo Organization'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Isolated Sample Sandbox
            </div>
          </div>
        ) : (
          <div className="relative">
            <select
              aria-label="Switch organization"
              value={activeOrgId || ''}
              onChange={(e) => switchOrganization(e.target.value)}
              className="w-full appearance-none bg-white text-slate-900 text-xs font-medium rounded-lg px-3 py-2 pr-8 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              {memberships.map((m) => (
                <option key={m.orgId} value={m.orgId}>
                  {m.orgName} ({ROLE_LABELS[m.role]})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-2.5 pointer-events-none" />
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.group}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-500">
              {group.group}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onNavigate(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 font-medium border border-slate-200/90 shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-slate-900' : 'text-slate-500'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Profile & Environment Controls */}
      <div className="p-3 border-t border-slate-200/80 space-y-2 text-xs">
        <div className="sm:hidden flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
          {(
            [
              ['light', 'Light', Sun],
              ['dark', 'Dark', Moon],
              ['system', 'System', Monitor],
            ] as Array<[ThemePreference, string, React.ComponentType<{ className?: string }>]>
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreference(key)}
              className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                preference === key
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          ))}
        </div>
        {mode === 'demo' ? (
          <button
            type="button"
            onClick={resetDemoData}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo Data
          </button>
        ) : (
          <div className="flex items-center justify-between px-2 py-1.5 text-slate-700">
            <div className="min-w-0">
              <div className="font-medium text-slate-900 truncate">{user?.displayName || user?.email}</div>
              <div className="text-[11px] text-slate-500">{ROLE_LABELS[currentRole]}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-900"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, Environment + Notifications on right */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="font-medium text-slate-500 hidden sm:inline truncate">
                {dataset?.organization.name || BRAND.name}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Theme Preference Switcher: Light / Dark / System */}
            <div
              role="group"
              aria-label="Theme preference"
              className="hidden sm:flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  ['light', 'Light', Sun],
                  ['dark', 'Dark', Moon],
                  ['system', 'System', Monitor],
                ] as Array<[ThemePreference, string, React.ComponentType<{ className?: string }>]>
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  title={`${label} theme`}
                  aria-pressed={preference === key}
                  onClick={() => setPreference(key)}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    preference === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{label}</span>
                </button>
              ))}
            </div>

            {/* Explicit Environment Switcher */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('demo')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'demo'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Demo Sandbox
              </button>
              <button
                type="button"
                onClick={() => setMode('production')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'production'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Production
              </button>
            </div>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-slate-800 text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {(dataset?.notifications || []).length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">No notifications yet.</div>
                    ) : (
                      (dataset?.notifications || []).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            if (n.linkView) {
                              onNavigate(n.linkView as NavSectionKey);
                            }
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                            n.read ? 'opacity-70' : 'bg-blue-50/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                            {!n.read && <span className="text-[10px] font-medium text-blue-600">New</span>}
                          </div>
                          <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Explicit Environment Banner */}
        {mode === 'demo' && (
          <div className="bg-slate-100/70 border-b border-slate-200 px-4 lg:px-6 py-2 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-slate-900 font-medium">Demo Sandbox Mode:</strong> Sample CRM contacts, event-backed analytics, and simulated email dispatches are isolated from production data.
            </span>
            <button
              type="button"
              onClick={() => setMode('production')}
              className="font-medium text-slate-900 underline hover:no-underline whitespace-nowrap"
            >
              Switch to Production Workspace
            </button>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium shadow-sm ${
                t.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : t.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
