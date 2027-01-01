import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Trash2 } from 'lucide-react';
import type { AnalyticsReport, BreakdownItem } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { ConfirmDialog } from '../ConfirmDialog';

interface AnalyticsViewProps {
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function BreakdownCard({ title, items }: { title: string; items: BreakdownItem[] }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
      <h3 className="text-sm font-semibold text-[#F8FAFC]">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-6 text-xs text-slate-500">No click data recorded in this period.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.slice(0, 6).map((item) => (
            <li key={item.name} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate text-slate-200">{item.name}</span>
                <span className="font-mono tabular-nums text-[#94A3B8]">
                  {item.count.toLocaleString()} · {item.percentage}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-[#748FFF]"
                  style={{ width: `${Math.min(100, Math.max(2, item.percentage))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AnalyticsView({ notify }: AnalyticsViewProps) {
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<AnalyticsReport>(`/api/admin/analytics?range=${range}`);
      setReport(data);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [range, notify]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handlePurge = async () => {
    setPurging(true);
    try {
      const res = await apiRequest<{ deleted_events: number; retention_days: number }>(
        '/api/admin/analytics/purge',
        { method: 'POST', body: JSON.stringify({}) }
      );
      notify(
        'success',
        `Retention policy applied (${res.retention_days} days). Removed ${res.deleted_events} older events.`
      );
      setPurgeOpen(false);
      await loadAnalytics();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Retention purge failed.');
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Analytics</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Privacy-first telemetry without raw IP storage · Retention policy: {report?.retention_days ?? 365} days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
            {(['7d', '30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium uppercase transition-colors whitespace-nowrap ${
                  range === r ? 'bg-[#1E293B] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {r === 'all' ? 'All' : r}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPurgeOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Apply Retention
          </button>
        </div>
      </div>

      {loading || !report ? (
        <div className="space-y-6">
          <div className="h-72 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-52 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <section className="rounded-2xl border border-slate-800 bg-[#111827] p-4 sm:p-6 xl:col-span-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-base font-semibold text-[#F8FAFC]">Daily clicks</h2>
                <span className="font-mono text-sm tabular-nums text-[#748FFF]">
                  {report.total_clicks.toLocaleString()} total
                </span>
              </div>
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.daily} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dailyGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#748FFF" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="#748FFF" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={{ stroke: '#1E293B' }} tickLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1120',
                        border: '1px solid #334155',
                        borderRadius: '10px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Area type="monotone" dataKey="clicks" name="Clicks" stroke="#748FFF" strokeWidth={2} fill="url(#dailyGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Monthly clicks</h2>
              <div className="mt-5 h-64 w-full">
                {report.monthly.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-500">
                    No monthly data available.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.monthly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={{ stroke: '#1E293B' }} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B1120',
                          border: '1px solid #334155',
                          borderRadius: '10px',
                          color: '#F8FAFC',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="clicks" name="Clicks" fill="#748FFF" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>
          </div>

          {/* Breakdown Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
            <BreakdownCard title="Referrers" items={report.referrers} />
            <BreakdownCard title="Browsers" items={report.browsers} />
            <BreakdownCard title="Operating systems" items={report.operating_systems} />
            <BreakdownCard title="Devices" items={report.devices} />
            <BreakdownCard title="Countries" items={report.countries} />
          </div>

          {/* Recent Click Events */}
          <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#111827]">
            <div className="border-b border-slate-800 px-6 py-4">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Recent click events</h2>
            </div>
            {report.recent_events.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-[#94A3B8]">No events recorded yet.</p>
            ) : (
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 font-medium text-[#94A3B8]">
                    <th className="px-6 py-3">Timestamp</th>
                    <th className="px-6 py-3">Alias</th>
                    <th className="px-6 py-3">Referrer</th>
                    <th className="px-6 py-3">Browser</th>
                    <th className="px-6 py-3">OS</th>
                    <th className="px-6 py-3">Device</th>
                    <th className="px-6 py-3">Country</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {report.recent_events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#161F32]">
                      <td className="px-6 py-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {new Date(ev.clicked_at).toLocaleString()}
                      </td>
                      <td className="px-6 py-3 font-mono text-[#748FFF]">/{ev.code}</td>
                      <td className="px-6 py-3 text-slate-300">{ev.referrer}</td>
                      <td className="px-6 py-3 text-slate-300">{ev.browser}</td>
                      <td className="px-6 py-3 text-slate-300">{ev.operating_system}</td>
                      <td className="px-6 py-3 text-slate-300">{ev.device_type}</td>
                      <td className="px-6 py-3 font-mono text-slate-300">{ev.country}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      <ConfirmDialog
        open={purgeOpen}
        title="Apply analytics retention policy?"
        description={`This removes click events older than ${report?.retention_days ?? 365} days while preserving aggregate link totals.`}
        confirmLabel="Purge Older Events"
        danger={false}
        busy={purging}
        onConfirm={handlePurge}
        onCancel={() => setPurgeOpen(false)}
      />
    </div>
  );
}
