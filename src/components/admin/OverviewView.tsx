import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Plus } from 'lucide-react';
import type { DashboardStats } from '../../shared/types';
import { apiRequest } from '../../lib/api';

interface OverviewViewProps {
  onNavigateLinks: () => void;
  onNavigateAnalytics: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function OverviewView({ onNavigateLinks, onNavigateAnalytics, notify }: OverviewViewProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [windowDays, setWindowDays] = useState<7 | 30>(30);

  useEffect(() => {
    let active = true;
    apiRequest<DashboardStats>('/api/admin/stats')
      .then((data) => {
        if (active) setStats(data);
      })
      .catch((err) => {
        if (active) notify('error', err instanceof Error ? err.message : 'Failed to load dashboard stats.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#111827]" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-[#94A3B8]">
        Unable to load dashboard metrics right now. Please refresh the page.
      </div>
    );
  }

  const dailySeries = Array.isArray(stats.daily_series) ? stats.daily_series : [];
  const topLinks = Array.isArray(stats.top_links) ? stats.top_links : [];
  const series = windowDays === 7 ? dailySeries.slice(-7) : dailySeries;

  const kpis = [
    { label: 'Total links', value: stats.total_links ?? 0 },
    { label: 'Total clicks', value: stats.total_clicks ?? 0 },
    { label: 'Active links', value: stats.active_links ?? 0 },
    { label: 'Disabled links', value: stats.disabled_links ?? 0 },
    { label: "Today's clicks", value: stats.clicks_today ?? 0 },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Overview</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            {(stats.clicks_7d ?? 0).toLocaleString()} clicks in the last 7 days · {(stats.clicks_30d ?? 0).toLocaleString()} in the last 30 days
            {(stats.expired_links ?? 0) > 0 ? ` · ${stats.expired_links} expired` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateLinks}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#748FFF] px-4 py-2 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Manage Links
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map((item) => (
          <div key={item.label} className="rounded-xl border border-slate-800 bg-[#111827] px-4 py-3.5 sm:px-5 sm:py-4">
            <p className="text-xs font-medium text-[#94A3B8]">{item.label}</p>
            <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#F8FAFC] sm:text-2xl">
              {item.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Main Clicks Chart */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-4 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Click activity</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Daily redirect counts recorded from SQLite / D1
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#080D18] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setWindowDays(7)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                windowDays === 7 ? 'bg-[#1E293B] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => setWindowDays(30)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                windowDays === 30 ? 'bg-[#1E293B] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              30 Days
            </button>
          </div>
        </div>

        <div className="mt-6 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="clicksGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#748FFF" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="#748FFF" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#94A3B8', fontSize: 12 }}
                axisLine={{ stroke: '#1E293B' }}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94A3B8', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1120',
                  border: '1px solid #334155',
                  borderRadius: '10px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="clicks"
                name="Clicks"
                stroke="#748FFF"
                strokeWidth={2}
                fill="url(#clicksGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Top Links */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827]">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Top performing links</h2>
          <button
            type="button"
            onClick={onNavigateAnalytics}
            className="text-xs font-medium text-[#748FFF] transition-colors hover:text-[#8AA1FF] whitespace-nowrap"
          >
            View analytics
          </button>
        </div>

        {topLinks.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#94A3B8]">
            No links created yet. Add your first short URL in the Links tab.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-[#94A3B8]">
                  <th className="px-6 py-3">Short URL</th>
                  <th className="px-6 py-3">Destination</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {topLinks.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-[#161F32]">
                    <td className="px-6 py-3.5 font-mono text-[13px] text-[#748FFF] whitespace-nowrap">
                      <a
                        href={`/${encodeURIComponent(item.code)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        /{item.code}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    </td>
                    <td className="max-w-md truncate px-6 py-3.5 text-slate-300">
                      {item.title ? `${item.title} · ` : ''}
                      <span className="text-[#94A3B8]">{item.original_url}</span>
                    </td>
                    <td className="px-6 py-3.5 text-xs font-medium">
                      <span className={item.status === 'active' ? 'text-emerald-400' : 'text-amber-400'}>
                        {item.status === 'active' ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-[#F8FAFC]">
                      {item.clicks.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
