import React, { useState } from 'react';
import { Building2, KeyRound, MailCheck, ShieldCheck } from 'lucide-react';
import { BRAND } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { PrimaryButton, SecondaryButton } from './ui/Primitives';

export function AuthGate() {
  const {
    user,
    memberships,
    setMode,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    requestPasswordReset,
    createOrganization,
    acceptInvitation,
    logout,
  } = useWorkspace();

  const [tab, setTab] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [joinOrgId, setJoinOrgId] = useState('');
  const [joinInviteId, setJoinInviteId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        await loginWithEmail(email, password);
      } else if (tab === 'register') {
        await registerWithEmail(name, email, password);
        setInfo('Account created. Check your inbox to verify your email before accessing workspace records.');
      } else {
        await requestPasswordReset(email);
        setInfo('Password reset email requested.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  // Signed in, waiting for email verification
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <MailCheck className="w-5 h-5 text-blue-600" />
            <h1 className="text-lg font-semibold">Verify your email address</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Signed in as <span className="font-medium text-slate-900">{user.email}</span>. Production security rules require a verified email before creating or reading organization data.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <PrimaryButton onClick={() => resendVerificationEmail()}>Resend Verification</PrimaryButton>
            <SecondaryButton onClick={() => window.location.reload()}>I Verified My Email</SecondaryButton>
            <SecondaryButton onClick={() => logout()}>Sign Out</SecondaryButton>
          </div>
          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setMode('demo')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Switch to Isolated Demo Sandbox
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Signed in & verified, needs to create or join an organization
  if (user && user.emailVerified && memberships.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-2xl w-full grid gap-6 md:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setBusy(true);
              try {
                await createOrganization(orgName);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to create organization.');
              } finally {
                setBusy(false);
              }
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <Building2 className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold">Create Organization Workspace</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Provision a clean, isolated production tenant for your marketing team. No demo data is mixed into production workspaces.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Organization Name</label>
              <input
                required
                minLength={2}
                maxLength={120}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="e.g. Acme Growth Ops"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            {error && <p className="text-xs text-red-700">{error}</p>}
            <PrimaryButton type="submit" loading={busy} className="w-full">
              Create Workspace
            </PrimaryButton>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setBusy(true);
              try {
                await acceptInvitation(joinOrgId.trim(), joinInviteId.trim());
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to accept invitation.');
              } finally {
                setBusy(false);
              }
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <KeyRound className="w-5 h-5 text-slate-700" />
                <h2 className="text-base font-semibold">Accept Team Invitation</h2>
              </div>
              <p className="text-xs text-slate-600">
                Joining an existing organization as <span className="font-medium">{user.email}</span>? Enter the Organization ID and Invitation ID shared by your administrator.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Organization ID</label>
                <input
                  required
                  value={joinOrgId}
                  onChange={(e) => setJoinOrgId(e.target.value)}
                  placeholder="org_..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Invitation ID</label>
                <input
                  required
                  value={joinInviteId}
                  onChange={(e) => setJoinInviteId(e.target.value)}
                  placeholder="inv_..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="space-y-2">
              <SecondaryButton type="submit" disabled={busy} className="w-full">
                Join Workspace
              </SecondaryButton>
              <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                <button type="button" onClick={() => setMode('demo')} className="text-blue-600 hover:underline">
                  Explore Demo Sandbox
                </button>
                <button type="button" onClick={() => logout()} className="hover:text-slate-900">
                  Sign Out
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Signed-out login screen for Production Workspace
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900">{BRAND.name}</span>
            <span className="text-xs text-slate-500 font-medium">Production Access</span>
          </div>
          <p className="text-sm text-slate-600">
            Sign in to access your multi-tenant organization workspace.
          </p>
        </div>

        <PrimaryButton onClick={handleGoogle} loading={busy} className="w-full">
          <ShieldCheck className="w-4 h-4" />
          Continue with Google
        </PrimaryButton>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink mx-3 text-xs text-slate-400">or email credentials</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['login', 'register', 'reset'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setTab(item);
                setError(null);
                setInfo(null);
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === item ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item === 'login' ? 'Sign In' : item === 'register' ? 'Create Account' : 'Reset'}
            </button>
          ))}
        </div>

        <form onSubmit={handleAuthSubmit} className="space-y-3">
          {tab === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Grace Wanjiku"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          {tab !== 'reset' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
              <input
                required
                minLength={6}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}
          {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{error}</p>}
          {info && <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">{info}</p>}
          <SecondaryButton type="submit" disabled={busy} className="w-full">
            {tab === 'login' ? 'Sign In with Email' : tab === 'register' ? 'Register & Send Verification' : 'Send Reset Link'}
          </SecondaryButton>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>No account yet?</span>
          <button
            type="button"
            onClick={() => setMode('demo')}
            className="font-medium text-blue-600 hover:underline"
          >
            Enter Demo Sandbox
          </button>
        </div>
      </div>
    </div>
  );
}
