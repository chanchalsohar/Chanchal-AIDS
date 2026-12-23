import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  FolderOpen,
  Lock,
  MessageSquare,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import { Wordmark } from './Wordmark';
import { getApiUrl, scriptAdminList, scriptLogin, setCustomApiUrl } from '../lib/scriptApi';
import { isValidBtId, normalizeBtId } from '../lib/utils';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  isGoogleSigningIn: boolean;
  googleNotice: string | null;
  onScriptStudentLogin: (studentId: string) => void;
  onScriptAdminLogin: (adminKey: string) => void;
  initialAdminMode?: boolean;
  pendingItemNotice?: boolean;
}

export function AuthScreen({
  onGoogleSignIn,
  isGoogleSigningIn,
  googleNotice,
  onScriptStudentLogin,
  onScriptAdminLogin,
  initialAdminMode = false,
  pendingItemNotice = false,
}: AuthScreenProps) {
  const [authTab, setAuthTab] = useState<'google' | 'campus'>(initialAdminMode ? 'campus' : 'google');
  const [btId, setBtId] = useState('');
  const [adminMode, setAdminMode] = useState(initialAdminMode);
  const [adminPassword, setAdminPassword] = useState('');
  const [apiUrlInput, setApiUrlInput] = useState(getApiUrl());
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasApiUrl = Boolean(getApiUrl());

  const handleBtSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeBtId(btId);
    if (!isValidBtId(normalized) && normalized !== 'ADMIN') {
      setError('Enter a valid BT ID (for example 24BT0076).');
      return;
    }

    if (!getApiUrl()) {
      setShowApiConfig(true);
      setError('Campus API URL (VITE_API_URL) is not configured yet. Add it below or sign in with Google.');
      return;
    }

    setBusy(true);
    try {
      const res = await scriptLogin(normalized);
      if (!res.ok) {
        setError(res.error || 'Could not sign in. Please try again.');
        return;
      }
      if (res.isAdmin) {
        setAdminMode(true);
        return;
      }
      onScriptStudentLogin(normalized);
    } finally {
      setBusy(false);
    }
  };

  const handleSigningAsAdmin = async () => {
    setError(null);
    if (!getApiUrl()) {
      setAuthTab('campus');
      setAdminMode(true);
      setShowApiConfig(true);
      return;
    }
    setBusy(true);
    try {
      await scriptLogin('ADMIN');
    } catch {
      // still reveal password screen if backend is reachable later
    } finally {
      setBusy(false);
      setAuthTab('campus');
      setAdminMode(true);
    }
  };

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!adminPassword.trim()) {
      setError('Enter the admin password.');
      return;
    }
    if (!getApiUrl()) {
      setShowApiConfig(true);
      setError('Campus API URL (VITE_API_URL) is required for admin login.');
      return;
    }
    setBusy(true);
    try {
      const res = await scriptAdminList(adminPassword);
      if (!res.ok) {
        setError(res.error || 'Wrong password.');
        return;
      }
      onScriptAdminLogin(adminPassword);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveApiUrl = () => {
    const clean = apiUrlInput.trim();
    if (clean && !clean.startsWith('https://')) {
      setError('Enter a valid https:// Google Apps Script Web App URL.');
      return;
    }
    setCustomApiUrl(clean);
    setError(null);
    setShowApiConfig(false);
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-surface shadow-[var(--shadow-elevated)] items-stretch">
        {/* Left brand panel */}
        <div className="lg:col-span-5 bg-lost text-white p-7 sm:p-10 flex flex-col justify-between gap-8">
          <div>
            <Wordmark inverted size="lg" />
            <h1 className="mt-6 text-2xl sm:text-[1.75rem] font-semibold leading-snug text-balance">
              Reuniting campus belongings, fast and safely.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              Connect your Google account to manage reports in Google Sheets, store item photos in Google Drive, and post alerts to Google Chat—or sign in with your campus BT ID.
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-white/15">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/12 flex items-center justify-center shrink-0">
                <Table2 className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium">Google Sheets</p>
                <p className="text-xs text-white/75">Live Items and Comments ledger</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/12 flex items-center justify-center shrink-0">
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium">Google Drive</p>
                <p className="text-xs text-white/75">Resized photo uploads in one folder</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/12 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium">Google Chat</p>
                <p className="text-xs text-white/75">Confirmed alerts to campus spaces</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right sign-in panel */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
          {pendingItemNotice && (
            <div className="mb-5 px-4 py-3 rounded-2xl bg-lost-soft text-lost-ink text-sm">
              Sign in to view the shared item report.
            </div>
          )}

          {/* Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-2xl mb-6" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'google'}
              onClick={() => {
                setAuthTab('google');
                setError(null);
              }}
              className={`flex-1 min-h-[44px] rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap px-3 ${
                authTab === 'google'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Google Account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'campus'}
              onClick={() => {
                setAuthTab('campus');
                setError(null);
              }}
              className={`flex-1 min-h-[44px] rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap px-3 ${
                authTab === 'campus'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Campus BT ID
            </button>
          </div>

          {authTab === 'google' ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-semibold text-ink">Connect Google Workspace</h2>
                <p className="mt-1.5 text-sm text-ink-muted leading-relaxed">
                  With your permission, sign in to create or connect a Lost &amp; Found spreadsheet, save item photos to Drive, and share confirmed alerts in Google Chat.
                </p>
              </div>

              {googleNotice && (
                <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
                  {googleNotice}
                </div>
              )}

              <button
                type="button"
                className="gsi-material-button"
                onClick={() => void onGoogleSignIn()}
                disabled={isGoogleSigningIn}
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon" aria-hidden="true">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block', width: '20px', height: '20px' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span>{isGoogleSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </div>
              </button>

              <p className="text-xs text-ink-muted leading-relaxed">
                Google Chat alerts require a Business or Enterprise Google Workspace account and one-time Chat app configuration in Google Cloud Console. Drive and Sheets work with any Google account.
              </p>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                <span className="text-xs text-ink-muted">Have an Apps Script campus deployment?</span>
                <button
                  type="button"
                  onClick={() => void handleSigningAsAdmin()}
                  className="min-h-[44px] text-sm font-medium text-lost hover:text-lost-hover hover:underline cursor-pointer whitespace-nowrap"
                >
                  Signing in as admin?
                </button>
              </div>
            </div>
          ) : adminMode ? (
            <form onSubmit={handleAdminSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-lost-soft text-lost flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold text-ink">Admin Sign In</h2>
                    <p className="text-xs text-ink-muted">Password is kept in memory only.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAdminMode(false);
                    setAdminPassword('');
                    setError(null);
                  }}
                  className="min-h-[44px] px-3 rounded-xl text-sm font-medium text-ink-muted hover:text-ink hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              </div>

              {!hasApiUrl && (
                <div className="px-4 py-3 rounded-2xl bg-warn-soft text-warn text-sm">
                  Set <code className="font-mono text-xs">VITE_API_URL</code> in your environment or paste your deployed Google Apps Script Web App URL below.
                </div>
              )}

              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-ink mb-1.5">
                  Admin password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-password"
                    type="password"
                    autoComplete="current-password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40 focus:border-lost"
                  />
                </div>
              </div>

              {error && (
                <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Verifying...' : 'Open Admin Panel'}
              </button>

              <button
                type="button"
                onClick={() => setShowApiConfig((s) => !s)}
                className="min-h-[44px] text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                {showApiConfig ? 'Hide API URL setup' : 'Configure Apps Script API URL'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleBtSubmit} className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-ink">Student Sign In</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Enter your BT ID to browse, comment, and report items. No campus code is needed to sign in.
                </p>
              </div>

              {!hasApiUrl && (
                <div className="px-4 py-3 rounded-2xl bg-warn-soft text-warn text-sm">
                  Set <code className="font-mono text-xs">VITE_API_URL</code> to your Google Apps Script Web App URL, or use the Google Account tab above.
                </div>
              )}

              <div>
                <label htmlFor="bt-id" className="block text-sm font-medium text-ink mb-1.5">
                  BT ID
                </label>
                <input
                  id="bt-id"
                  type="text"
                  autoComplete="username"
                  value={btId}
                  onChange={(e) => setBtId(e.target.value)}
                  placeholder="24BT0076"
                  className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-canvas text-ink text-sm uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-lost/40 focus:border-lost"
                />
                <p className="mt-1.5 text-xs text-ink-muted">
                  Accepts 24BT, 25BT, or 26BT followed by 3 or 4 digits.
                </p>
              </div>

              {error && (
                <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Signing in...' : 'Continue'}
              </button>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleSigningAsAdmin()}
                  disabled={busy}
                  className="min-h-[44px] text-sm font-medium text-lost hover:text-lost-hover hover:underline cursor-pointer whitespace-nowrap"
                >
                  Signing in as admin?
                </button>
                <button
                  type="button"
                  onClick={() => setShowApiConfig((s) => !s)}
                  className="min-h-[44px] text-xs font-medium text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap"
                >
                  {showApiConfig ? 'Hide API URL' : 'API URL setup'}
                </button>
              </div>
            </form>
          )}

          {showApiConfig && authTab === 'campus' && (
            <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
              <label htmlFor="custom-api-url" className="block text-xs font-medium text-ink">
                Deployed Google Apps Script Web App URL
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="custom-api-url"
                  type="url"
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-canvas text-ink text-xs focus:outline-none focus:ring-2 focus:ring-lost/40"
                />
                <button
                  type="button"
                  onClick={handleSaveApiUrl}
                  className="min-h-[44px] px-4 rounded-xl bg-ink text-white text-xs font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Save URL
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
