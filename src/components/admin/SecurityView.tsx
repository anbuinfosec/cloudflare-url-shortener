import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { PublicConfig, SessionInfo } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { ConfirmDialog } from '../ConfirmDialog';

interface SecurityViewProps {
  config: PublicConfig;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SecurityView({ config, notify }: SecurityViewProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const data = await apiRequest<{ sessions: SessionInfo[] }>('/api/admin/sessions');
      setSessions(data.sessions);
    } catch {
      // Quiet fallback
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('success', res.message || 'Password updated.');
      await loadSessions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to change password.';
      setError(msg);
      notify('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeOthers = async () => {
    setRevoking(true);
    try {
      const res = await apiRequest<{ revoked: number }>('/api/admin/sessions/others', {
        method: 'DELETE',
      });
      notify('success', `Revoked ${res.revoked} other active session(s).`);
      setRevokeOpen(false);
      await loadSessions();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to revoke sessions.');
    } finally {
      setRevoking(false);
    }
  };

  const otherCount = sessions.filter((s) => !s.is_current).length;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Security</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Manage your admin password, active sessions, and platform protections.
        </p>
      </div>

      {/* Password Change */}
      <form onSubmit={handlePasswordChange} className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-6">
        <h2 className="text-base font-semibold text-[#F8FAFC]">Change password</h2>
        <div>
          <label htmlFor="sec-current" className="block text-sm font-medium text-slate-200">
            Current password
          </label>
          <input
            id="sec-current"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sec-new" className="block text-sm font-medium text-slate-200">
              New password
            </label>
            <input
              id="sec-new"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sec-confirm" className="block text-sm font-medium text-slate-200">
              Confirm new password
            </label>
            <input
              id="sec-confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#748FFF] px-5 py-2 text-sm font-semibold text-[#080D18] hover:bg-[#8AA1FF] disabled:opacity-50"
          >
            {saving ? 'Updating…' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* Active Sessions */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Active sessions</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Session tokens are hashed with SHA-256 before database storage.
            </p>
          </div>
          {otherCount > 0 && (
            <button
              type="button"
              onClick={() => setRevokeOpen(true)}
              className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
            >
              Revoke Other Sessions ({otherCount})
            </button>
          )}
        </div>

        <div className="mt-4 divide-y divide-slate-800/70">
          {loadingSessions ? (
            <div className="h-14 animate-pulse rounded-lg bg-slate-800/50" />
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm text-slate-200">
                    {s.user_agent_summary}
                    {s.is_current && <span className="ml-2 text-xs font-medium text-emerald-400">Current</span>}
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    Signed in {new Date(s.created_at).toLocaleString()}
                  </p>
                </div>
                <p className="text-xs tabular-nums text-slate-500">
                  Expires {new Date(s.expires_at).toLocaleDateString()}
                </p>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Active Safeguards */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#748FFF]" />
          <h2 className="text-base font-semibold text-[#F8FAFC]">Configured safeguards</h2>
        </div>
        <ul className="mt-4 space-y-2.5 text-sm text-[#94A3B8]">
          <li>Password storage: PBKDF2-HMAC-SHA256 (100,000 iterations with random per-user salt)</li>
          <li>Database access: Parameterized SQL queries across every endpoint</li>
          <li>CSRF &amp; cookies: HttpOnly, Secure, SameSite cookies with Origin and CSRF token verification</li>
          <li>Privacy: Raw IP addresses are never saved in analytics or database tables</li>
        </ul>
      </section>

      <ConfirmDialog
        open={revokeOpen}
        title="Revoke other sessions?"
        description="All other signed-in browsers and devices will be logged out immediately. Your current session will remain active."
        confirmLabel="Revoke Others"
        busy={revoking}
        onConfirm={handleRevokeOthers}
        onCancel={() => setRevokeOpen(false)}
      />
    </div>
  );
}
