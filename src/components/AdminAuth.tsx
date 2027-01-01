import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';
import type { AuthState } from '../shared/types';
import { apiRequest, setAuthTokens } from '../lib/api';
import { BrandLogo } from './BrandLogo';

interface AdminAuthProps {
  authState: AuthState;
  onAuthenticated: () => Promise<void>;
  onBackHome: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminAuth({ authState, onAuthenticated, onBackHome, notify }: AdminAuthProps) {
  const isSetup = authState.setup_required;
  const [username, setUsername] = useState(isSetup ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (isSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/admin/setup' : '/api/admin/login';
      const data = await apiRequest<{
        csrf_token: string;
        session_token?: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });

      setAuthTokens(data.csrf_token, data.session_token || null);
      notify('success', isSetup ? 'Admin account created. Welcome to AnbuSoft.' : 'Signed in successfully.');
      await onAuthenticated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#080D18] px-6 py-12 text-[#F8FAFC]">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={onBackHome}
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-[#94A3B8] transition-colors hover:text-[#F8FAFC]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to shortener
        </button>

        <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
          <BrandLogo markSize={32} textClassName="text-xl font-bold tracking-tight text-[#F8FAFC]" />

          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            {isSetup ? 'Initial admin setup' : 'Admin sign in'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
            {isSetup
              ? 'No admin account has been claimed yet. Choose a strong password to lock down the dashboard. Public registration is disabled once complete.'
              : 'Sign in with your administrator credentials to manage short links, analytics, and settings.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-username" className="block text-sm font-medium text-slate-200">
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder={isSetup ? 'admin' : 'Enter your username'}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-200">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={isSetup ? 8 : 1}
                placeholder={isSetup ? 'Minimum 8 characters' : 'Enter your password'}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none"
              />
            </div>

            {isSetup && (
              <div>
                <label htmlFor="admin-password-confirm" className="block text-sm font-medium text-slate-200">
                  Confirm password
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  placeholder="Re-enter your password"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="text-sm text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#748FFF] px-4 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] disabled:opacity-50"
            >
              {isSetup ? <ShieldCheck className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
              {submitting
                ? isSetup
                  ? 'Creating admin…'
                  : 'Signing in…'
                : isSetup
                  ? 'Create Admin Account'
                  : 'Sign In'}
            </button>
          </form>

          {isSetup && (
            <p className="mt-5 text-xs leading-relaxed text-slate-500">
              In production, you can also configure <span className="font-mono text-slate-400">ADMIN_USERNAME</span> and <span className="font-mono text-slate-400">ADMIN_PASSWORD</span> via Cloudflare Worker secrets or server environment variables.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
