/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { AppShell, type NavSectionKey } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadingSkeleton, PrimaryButton, SecondaryButton } from './components/ui/Primitives';
import { ThemeProvider } from './context/ThemeContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AnalyticsView } from './views/AnalyticsView';
import { CampaignsView } from './views/CampaignsView';
import { CompaniesView } from './views/CompaniesView';
import { ContactsView } from './views/ContactsView';
import { DashboardView } from './views/DashboardView';
import { FormsPagesView } from './views/FormsPagesView';
import { LeadScoringView } from './views/LeadScoringView';
import { SegmentsView } from './views/SegmentsView';
import { SettingsView } from './views/SettingsView';
import { TemplatesMediaView } from './views/TemplatesMediaView';
import { WorkflowsView } from './views/WorkflowsView';

function WorkspaceRouter() {
  const {
    mode,
    setMode,
    authReady,
    user,
    activeOrgId,
    dataset,
    loadingData,
    dataError,
    reloadWorkspace,
  } = useWorkspace();

  const [activeNav, setActiveNav] = useState<NavSectionKey>('dashboard');

  if (mode === 'production') {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-slate-50 p-6 max-w-4xl mx-auto">
          <LoadingSkeleton rows={6} />
        </div>
      );
    }

    if (!user || !user.emailVerified || !activeOrgId) {
      return <AuthGate />;
    }

    if (loadingData && !dataset) {
      return (
        <AppShell activeNav={activeNav} onNavigate={setActiveNav}>
          <LoadingSkeleton rows={7} />
        </AppShell>
      );
    }

    if (dataError && !dataset) {
      return (
        <AppShell activeNav={activeNav} onNavigate={setActiveNav}>
          <div className="bg-white border border-red-200 rounded-xl p-6 max-w-xl mx-auto mt-10 space-y-4">
            <div className="flex items-center gap-2 text-red-700">
              <AlertCircle className="w-5 h-5" />
              <h2 className="text-base font-semibold text-slate-900">
                Could not load workspace records
              </h2>
            </div>
            <p className="text-sm text-slate-600">{dataError}</p>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton onClick={() => reloadWorkspace()}>
                <RefreshCw className="w-4 h-4" />
                Retry Connection
              </PrimaryButton>
              <SecondaryButton onClick={() => setMode('demo')}>
                Open Demo Sandbox
              </SecondaryButton>
            </div>
          </div>
        </AppShell>
      );
    }
  }

  return (
    <AppShell activeNav={activeNav} onNavigate={setActiveNav}>
      {activeNav === 'dashboard' && <DashboardView onNavigate={setActiveNav} />}
      {activeNav === 'contacts' && <ContactsView />}
      {activeNav === 'companies' && <CompaniesView />}
      {activeNav === 'segments' && <SegmentsView />}
      {activeNav === 'lead-scoring' && <LeadScoringView />}
      {activeNav === 'campaigns' && <CampaignsView />}
      {activeNav === 'workflows' && <WorkflowsView />}
      {activeNav === 'forms' && <FormsPagesView />}
      {activeNav === 'templates' && <TemplatesMediaView />}
      {activeNav === 'analytics' && <AnalyticsView />}
      {activeNav === 'settings' && <SettingsView />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <WorkspaceProvider>
          <WorkspaceRouter />
        </WorkspaceProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
