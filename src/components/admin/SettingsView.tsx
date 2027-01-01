import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import type { AppSettings, RedirectType } from '../../shared/types';
import { apiRequest } from '../../lib/api';

interface SettingsViewProps {
  onSettingsSaved: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SettingsView({ onSettingsSaved, notify }: SettingsViewProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<AppSettings>('/api/admin/settings')
      .then(setSettings)
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Failed to load settings.'))
      .finally(() => setLoading(false));
  }, [notify]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await apiRequest<AppSettings>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      await onSettingsSaved();
      notify('success', 'Settings saved and applied.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />;
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Settings</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Configure branding, redirect behavior, domain prefix, and analytics retention.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-800 bg-[#111827] p-5 sm:p-8">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="set-name" className="block text-sm font-medium text-slate-200">
              Website name
            </label>
            <input
              id="set-name"
              type="text"
              required
              value={settings.site_name}
              onChange={(e) => setSettings({ ...settings, site_name: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="set-desc" className="block text-sm font-medium text-slate-200">
              Website description
            </label>
            <textarea
              id="set-desc"
              rows={2}
              value={settings.site_description}
              onChange={(e) => setSettings({ ...settings, site_description: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="set-redirect" className="block text-sm font-medium text-slate-200">
              Default redirect type
            </label>
            <div className="relative mt-1.5">
              <select
                id="set-redirect"
                value={settings.default_redirect_type}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    default_redirect_type: (Number(e.target.value) === 301 ? 301 : 302) as RedirectType,
                  })
                }
                className="w-full appearance-none rounded-xl border border-slate-700 bg-[#080D18] py-2.5 pl-3.5 pr-9 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
              >
                <option value={302}>302 Temporary (recommended)</option>
                <option value={301}>301 Permanent</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
          </div>

          <div>
            <label htmlFor="set-alias-len" className="block text-sm font-medium text-slate-200">
              Default alias length
            </label>
            <input
              id="set-alias-len"
              type="number"
              min={4}
              max={12}
              value={settings.default_alias_length}
              onChange={(e) =>
                setSettings({ ...settings, default_alias_length: Number(e.target.value) || 6 })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 font-mono text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="set-domain" className="block text-sm font-medium text-slate-200">
              Custom short domain <span className="font-normal text-slate-500">optional</span>
            </label>
            <input
              id="set-domain"
              type="text"
              placeholder="https://s.example.com"
              value={settings.custom_domain}
              onChange={(e) => setSettings({ ...settings, custom_domain: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 font-mono text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="set-exp-days" className="block text-sm font-medium text-slate-200">
              Default link expiration (days)
            </label>
            <input
              id="set-exp-days"
              type="number"
              min={0}
              max={3650}
              value={settings.default_expiration_days}
              onChange={(e) =>
                setSettings({ ...settings, default_expiration_days: Math.max(0, Number(e.target.value) || 0) })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 font-mono text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">0 means links never expire by default.</p>
          </div>

          <div>
            <label htmlFor="set-retention" className="block text-sm font-medium text-slate-200">
              Analytics retention (days)
            </label>
            <input
              id="set-retention"
              type="number"
              min={7}
              max={3650}
              value={settings.analytics_retention_days}
              onChange={(e) =>
                setSettings({ ...settings, analytics_retention_days: Number(e.target.value) || 365 })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 font-mono text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-4 border-t border-slate-800 pt-5">
          <label className="flex items-start justify-between gap-4">
            <div>
              <span className="block text-sm font-medium text-slate-200">Show recent links on homepage</span>
              <span className="block text-xs text-[#94A3B8]">
                Displays the 6 newest active links publicly below the shortener form.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.show_recent_links}
              onChange={(e) => setSettings({ ...settings, show_recent_links: e.target.checked })}
              className="mt-1 h-4 w-4 accent-[#748FFF]"
            />
          </label>

          <label className="flex items-start justify-between gap-4">
            <div>
              <span className="block text-sm font-medium text-slate-200">Maintenance mode</span>
              <span className="block text-xs text-[#94A3B8]">
                Pauses public URL creation while existing short links continue redirecting.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.maintenance_mode}
              onChange={(e) => setSettings({ ...settings, maintenance_mode: e.target.checked })}
              className="mt-1 h-4 w-4 accent-[#748FFF]"
            />
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#748FFF] px-6 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
