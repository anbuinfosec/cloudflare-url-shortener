import { useEffect, useState } from 'react';
import { Check, Copy, Search } from 'lucide-react';
import type { LinkRecord, PaginatedLinks } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { QrCodeView } from '../QrCodeView';

interface QrCodesViewProps {
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function QrCodesView({ notify }: QrCodesViewProps) {
  const [links, setLinks] = useState<LinkRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const qs = new URLSearchParams({ limit: '48', sort: 'created_desc' });
    if (query.trim()) qs.set('search', query.trim());
    apiRequest<PaginatedLinks>(`/api/admin/links?${qs.toString()}`)
      .then((res) => {
        if (active) setLinks(res.items);
      })
      .catch((err) => {
        if (active) notify('error', err instanceof Error ? err.message : 'Failed to load QR codes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, notify]);

  const handleCopy = async (link: LinkRecord) => {
    try {
      await navigator.clipboard.writeText(link.short_url);
      setCopiedId(link.id);
      notify('success', 'Short URL copied.');
      setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 1800);
    } catch {
      notify('error', 'Failed to copy URL.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">QR Codes</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Generate and export print-ready PNG or SVG QR codes for any short link.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            aria-label="Filter QR codes"
            placeholder="Filter by alias or title"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#111827] py-2 pl-9 pr-3 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl border border-slate-800 bg-[#111827]" />
          ))}
        </div>
      ) : links.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-[#111827] px-6 py-14 text-center text-sm text-[#94A3B8]">
          No links found for QR generation.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {links.map((link) => (
            <article
              key={link.id}
              className="flex flex-col items-center rounded-2xl border border-slate-800 bg-[#111827] p-5 text-center"
            >
              <QrCodeView url={link.short_url} code={link.code} size={140} showDownloads />
              <div className="mt-4 w-full min-w-0">
                <p className="truncate font-mono text-sm font-medium text-[#748FFF]">/{link.code}</p>
                <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
                  {link.title || link.original_url}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(link)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
              >
                {copiedId === link.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Short URL
                  </>
                )}
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
