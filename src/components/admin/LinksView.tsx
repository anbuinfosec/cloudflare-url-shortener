import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  BarChart2,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AnalyticsReport, LinkRecord, PaginatedLinks, RedirectType } from '../../shared/types';
import { isSafeHttpUrl } from '../../shared/validation';
import { apiRequest } from '../../lib/api';
import { ConfirmDialog } from '../ConfirmDialog';
import { QrCodeView } from '../QrCodeView';

interface LinksViewProps {
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface LinkFormState {
  id?: number;
  original_url: string;
  code: string;
  title: string;
  description: string;
  redirect_type: RedirectType;
  status: 'active' | 'disabled';
  expires_at: string;
}

const emptyForm: LinkFormState = {
  original_url: '',
  code: '',
  title: '',
  description: '',
  redirect_type: 302,
  status: 'active',
  expires_at: '',
};

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function LinksView({ notify }: LinksViewProps) {
  const [data, setData] = useState<PaginatedLinks>({
    items: [],
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled' | 'expired'>('all');
  const [createdFrom, setCreatedFrom] = useState('');
  const [sortBy, setSortBy] = useState('created_desc');
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<LinkFormState>(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<LinkRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Detail & analytics drawer state
  const [inspectLink, setInspectLink] = useState<LinkRecord | null>(null);
  const [inspectAnalytics, setInspectAnalytics] = useState<AnalyticsReport | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '12',
        status: statusFilter,
        sort: sortBy,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (createdFrom) qs.set('created_from', createdFrom);
      const res = await apiRequest<PaginatedLinks>(`/api/admin/links?${qs.toString()}`);
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load links.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, sortBy, search, createdFrom, notify]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLinks();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLinks]);

  const openCreateModal = () => {
    setForm(emptyForm);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (link: LinkRecord) => {
    setForm({
      id: link.id,
      original_url: link.original_url,
      code: link.code,
      title: link.title,
      description: link.description,
      redirect_type: link.redirect_type,
      status: link.status,
      expires_at: link.expires_at ? link.expires_at.slice(0, 10) : '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        original_url: form.original_url.trim(),
        code: form.code.trim() || undefined,
        title: form.title.trim(),
        description: form.description.trim(),
        redirect_type: form.redirect_type,
        status: form.status,
        expires_at: form.expires_at ? new Date(`${form.expires_at}T23:59:59.000Z`).toISOString() : null,
      };
      if (form.id) {
        await apiRequest(`/api/admin/links/${form.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify('success', 'Link updated successfully.');
      } else {
        await apiRequest('/api/admin/links', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('success', 'Short link created.');
      }
      setModalOpen(false);
      await loadLinks();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save link.';
      setFormError(msg);
      notify('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (link: LinkRecord) => {
    const nextStatus = link.status === 'active' ? 'disabled' : 'active';
    try {
      await apiRequest(`/api/admin/links/${link.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify('success', `Link "/${link.code}" is now ${nextStatus}.`);
      await loadLinks();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/links/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', `Deleted "/${deleteTarget.code}".`);
      if (inspectLink?.id === deleteTarget.id) {
        setInspectLink(null);
        setInspectAnalytics(null);
      }
      setDeleteTarget(null);
      await loadLinks();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete link.');
    } finally {
      setDeleting(false);
    }
  };

  const handleInspect = async (link: LinkRecord) => {
    setInspectLink(link);
    setInspectAnalytics(null);
    setLoadingInspect(true);
    try {
      const res = await apiRequest<{ link: LinkRecord; analytics: AnalyticsReport }>(
        `/api/admin/links/${link.id}`
      );
      setInspectLink(res.link);
      setInspectAnalytics(res.analytics);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load link analytics.');
    } finally {
      setLoadingInspect(false);
    }
  };

  const handleCopy = async (link: LinkRecord) => {
    try {
      await navigator.clipboard.writeText(link.short_url);
      setCopiedId(link.id);
      notify('success', 'Short URL copied.');
      setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 1800);
    } catch {
      notify('error', 'Clipboard copy failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Links</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            {data.total.toLocaleString()} total matching URLs
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#748FFF] px-4 py-2 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Create Link
        </button>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              aria-label="Search links"
              placeholder="Search alias, URL, or title"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-700 bg-[#111827] py-2 pl-9 pr-3 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
            {(['all', 'active', 'disabled', 'expired'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === st ? 'bg-[#1E293B] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Filter created after date"
            value={createdFrom}
            onChange={(e) => {
              setCreatedFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-xs text-slate-200 focus:border-[#748FFF] focus:outline-none"
          />
          <div className="relative">
            <select
              aria-label="Sort links"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setPage(1);
              }}
              className="appearance-none rounded-lg border border-slate-700 bg-[#111827] py-2 pl-3 pr-8 text-xs text-slate-200 focus:border-[#748FFF] focus:outline-none"
            >
              <option value="created_desc">Newest first</option>
              <option value="created_asc">Oldest first</option>
              <option value="clicks_desc">Most clicks</option>
              <option value="clicks_asc">Least clicks</option>
              <option value="code_asc">Alias A–Z</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>
        </div>
      </div>

      {/* Links List (Cards on Mobile, Table on Desktop) */}
      <div className="rounded-2xl border border-slate-800 bg-[#111827]">
        {loading ? (
          <div className="space-y-3 p-5 sm:p-6">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-800/60" />
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm text-[#94A3B8]">No short links match your current filters.</p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 rounded-lg bg-[#748FFF] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#8AA1FF]"
            >
              Create First Link
            </button>
          </div>
        ) : (
          <>
            {/* Mobile stacked cards */}
            <ul className="divide-y divide-slate-800/70 md:hidden">
              {data.items.map((link) => {
                const statusLabel = link.status === 'disabled' ? 'Disabled' : link.is_expired ? 'Expired' : 'Active';
                const statusColor =
                  link.status === 'disabled'
                    ? 'text-amber-400'
                    : link.is_expired
                      ? 'text-rose-400'
                      : 'text-emerald-400';
                return (
                  <li key={link.id} className="space-y-2.5 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="truncate font-mono text-sm font-medium text-[#748FFF]">/{link.code}</span>
                        <span className="text-[11px] text-slate-500">{link.redirect_type}</span>
                      </div>
                      <span className={`text-xs font-medium shrink-0 ${statusColor}`}>{statusLabel}</span>
                    </div>
                    <p className="truncate text-xs text-slate-300">{link.title || link.original_url}</p>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                      <span className="font-mono tabular-nums">{link.clicks.toLocaleString()} clicks</span>
                      <span className="tabular-nums">{formatDateShort(link.created_at)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/60">
                      <button
                        type="button"
                        onClick={() => handleCopy(link)}
                        aria-label={`Copy short URL for ${link.code}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        {copiedId === link.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInspect(link)}
                        aria-label={`View analytics and QR for ${link.code}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        <BarChart2 className="h-3.5 w-3.5" />
                        Stats
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(link)}
                        aria-label={`${link.status === 'active' ? 'Disable' : 'Enable'} ${link.code}`}
                        className="inline-flex items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(link)}
                        aria-label={`Edit ${link.code}`}
                        className="inline-flex items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(link)}
                        aria-label={`Delete ${link.code}`}
                        className="inline-flex items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-[#94A3B8]">
                <th className="px-5 py-3.5">Short URL</th>
                <th className="px-5 py-3.5">Destination</th>
                <th className="px-5 py-3.5 text-right">Clicks</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Created</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.items.map((link) => {
                const statusLabel = link.status === 'disabled' ? 'Disabled' : link.is_expired ? 'Expired' : 'Active';
                const statusColor =
                  link.status === 'disabled'
                    ? 'text-amber-400'
                    : link.is_expired
                      ? 'text-rose-400'
                      : 'text-emerald-400';

                return (
                  <tr key={link.id} className="transition-colors hover:bg-[#161F32]">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[13px] font-medium text-[#748FFF]">/{link.code}</span>
                        <span className="text-[11px] text-slate-500">{link.redirect_type}</span>
                      </div>
                    </td>
                    <td className="max-w-xs px-5 py-3.5">
                      <div className="truncate text-slate-200">{link.title || link.original_url}</div>
                      {link.title && (
                        <div className="truncate text-xs text-[#94A3B8]">{link.original_url}</div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums text-[#F8FAFC]">
                      {link.clicks.toLocaleString()}
                    </td>
                    <td className={`px-5 py-3.5 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                      {statusLabel}
                    </td>
                    <td className="px-5 py-3.5 text-xs tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatDateShort(link.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(link)}
                          title="Copy short URL"
                          aria-label={`Copy short URL for ${link.code}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                        >
                          {copiedId === link.id ? (
                            <Check className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                        {isSafeHttpUrl(link.original_url) && (
                          <a
                            href={link.original_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open destination"
                            aria-label={`Open destination for ${link.code}`}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                          >
                            <ArrowUpRight className="h-4 w-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleInspect(link)}
                          title="Analytics & QR"
                          aria-label={`View analytics and QR for ${link.code}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                        >
                          <BarChart2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(link)}
                          title={link.status === 'active' ? 'Disable link' : 'Enable link'}
                          aria-label={`${link.status === 'active' ? 'Disable' : 'Enable'} ${link.code}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                        >
                          <Power className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(link)}
                          title="Edit link"
                          aria-label={`Edit ${link.code}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(link)}
                          title="Delete link"
                          aria-label={`Delete ${link.code}`}
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>

      {/* Pagination */}
      {data.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#94A3B8]">
          <span className="tabular-nums">
            Page {data.page} of {data.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#111827] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 id="link-modal-title" className="text-lg font-semibold text-[#F8FAFC]">
                {form.id ? 'Edit short link' : 'Create short link'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label htmlFor="modal-url" className="block text-sm font-medium text-slate-200">
                  Destination URL
                </label>
                <input
                  id="modal-url"
                  type="url"
                  required
                  value={form.original_url}
                  onChange={(e) => setForm((f) => ({ ...f, original_url: e.target.value }))}
                  placeholder="https://example.com/destination"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="modal-code" className="block text-sm font-medium text-slate-200">
                    Custom alias
                  </label>
                  <input
                    id="modal-code"
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                    placeholder="auto-generated"
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 font-mono text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="modal-redirect" className="block text-sm font-medium text-slate-200">
                    Redirect type
                  </label>
                  <select
                    id="modal-redirect"
                    value={form.redirect_type}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, redirect_type: Number(e.target.value) === 301 ? 301 : 302 }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
                  >
                    <option value={302}>302 Temporary</option>
                    <option value={301}>301 Permanent</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="modal-title" className="block text-sm font-medium text-slate-200">
                  Title <span className="font-normal text-slate-500">optional</span>
                </label>
                <input
                  id="modal-title"
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="modal-status" className="block text-sm font-medium text-slate-200">
                    Status
                  </label>
                  <select
                    id="modal-status"
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value === 'disabled' ? 'disabled' : 'active' }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="modal-expiry" className="block text-sm font-medium text-slate-200">
                    Expiration date <span className="font-normal text-slate-500">optional</span>
                  </label>
                  <input
                    id="modal-expiry"
                    type="date"
                    value={form.expires_at}
                    onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))}
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3 py-2.5 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-sm text-rose-400">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#748FFF] px-5 py-2 text-sm font-semibold text-[#080D18] hover:bg-[#8AA1FF] disabled:opacity-50"
                >
                  {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Create Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Individual Link Detail & Analytics Drawer */}
      {inspectLink && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${inspectLink.code}`}
        >
          <div className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-800 bg-[#111827] p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="truncate font-mono text-lg font-semibold text-[#748FFF]">
                  /{inspectLink.code}
                </h2>
                <p className="mt-1 truncate text-xs text-[#94A3B8]">{inspectLink.original_url}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectLink(null);
                  setInspectAnalytics(null);
                }}
                aria-label="Close link details"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 flex flex-col items-center border-b border-slate-800 pb-6">
              <QrCodeView url={inspectLink.short_url} code={inspectLink.code} size={156} showDownloads />
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-slate-800 bg-[#080D18] p-3.5">
                <p className="text-xs text-[#94A3B8]">Total clicks</p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F8FAFC]">
                  {inspectLink.clicks.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#080D18] p-3.5">
                <p className="text-xs text-[#94A3B8]">Redirect type</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#F8FAFC]">
                  HTTP {inspectLink.redirect_type}
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              {loadingInspect ? (
                <div className="h-32 animate-pulse rounded-xl bg-slate-800/50" />
              ) : inspectAnalytics ? (
                <>
                  <div>
                    <h3 className="text-xs font-medium text-[#94A3B8]">Top referrers (30 days)</h3>
                    {inspectAnalytics.referrers.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No clicks recorded in this window.</p>
                    ) : (
                      <ul className="mt-2 space-y-2 text-sm">
                        {inspectAnalytics.referrers.slice(0, 5).map((r) => (
                          <li key={r.name} className="flex items-center justify-between text-slate-200">
                            <span className="truncate">{r.name}</span>
                            <span className="font-mono text-xs tabular-nums text-[#94A3B8]">
                              {r.count} ({r.percentage}%)
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-medium text-[#94A3B8]">Countries</h3>
                    {inspectAnalytics.countries.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">No geographic metadata yet.</p>
                    ) : (
                      <ul className="mt-2 space-y-2 text-sm">
                        {inspectAnalytics.countries.slice(0, 5).map((c) => (
                          <li key={c.name} className="flex items-center justify-between text-slate-200">
                            <span>{c.name}</span>
                            <span className="font-mono text-xs tabular-nums text-[#94A3B8]">
                              {c.count} ({c.percentage}%)
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete short link?"
        description={
          deleteTarget
            ? `Deleting "/${deleteTarget.code}" will permanently remove the link and its recorded click events.`
            : ''
        }
        confirmLabel="Delete Link"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
