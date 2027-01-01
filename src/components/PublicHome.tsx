import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Link2,
  Menu,
  QrCode,
  Shield,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type { LinkRecord, PublicConfig } from '../shared/types';
import { isSafeHttpUrl } from '../shared/validation';
import { apiRequest } from '../lib/api';
import { QrCodeView } from './QrCodeView';
import { BrandLogo } from './BrandLogo';

interface PublicHomeProps {
  config: PublicConfig;
  onOpenAdmin: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const navLinks = [
  { href: '#shortener', label: 'Shortener', icon: Link2 },
  { href: '#features', label: 'Features', icon: ShieldCheck },
  { href: '#recent', label: 'Recent Links', icon: Clock },
  { href: '#api', label: 'API', icon: Terminal },
];

export function PublicHome({ config, onOpenAdmin, notify }: PublicHomeProps) {
  const [urlInput, setUrlInput] = useState('');
  const [aliasInput, setAliasInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [expiresOption, setExpiresOption] = useState('never');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdLink, setCreatedLink] = useState<LinkRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [recentLinks, setRecentLinks] = useState<LinkRecord[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [recentEnabled, setRecentEnabled] = useState(config.show_recent_links);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const previewHost = (config.custom_domain || window.location.origin).replace(/^https?:\/\//, '').replace(/\/+$/, '');

  const loadRecent = async () => {
    try {
      const data = await apiRequest<{ enabled: boolean; links: LinkRecord[] }>('/api/recent-links');
      setRecentEnabled(data.enabled);
      setRecentLinks(data.links);
    } catch {
      // Quiet fallback when offline
    } finally {
      setLoadingRecent(false);
    }
  };

  useEffect(() => {
    loadRecent();
  }, [config.show_recent_links]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify('success', 'Short URL copied to clipboard.');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      notify('error', 'Could not copy automatically. Select the URL manually.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedUrl = urlInput.trim();
    if (!trimmedUrl) {
      setFormError('Please paste a destination URL starting with http:// or https://.');
      return;
    }

    let expiresAt: string | undefined;
    if (expiresOption !== 'never') {
      const days = Number(expiresOption);
      if (days > 0) {
        expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
      }
    }

    setSubmitting(true);
    try {
      const data = await apiRequest<{ link: LinkRecord }>('/api/shorten', {
        method: 'POST',
        body: JSON.stringify({
          url: trimmedUrl,
          alias: aliasInput.trim() || undefined,
          title: titleInput.trim() || undefined,
          expires_at: expiresAt,
        }),
      });
      setCreatedLink(data.link);
      setUrlInput('');
      setAliasInput('');
      setTitleInput('');
      setExpiresOption('never');
      notify('success', 'Short link created and ready to share.');
      loadRecent();
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to shorten URL.';
      setFormError(msg);
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const visibleNavLinks = navLinks.filter((item) => item.href !== '#recent' || recentEnabled);

  return (
    <div className="min-h-screen bg-[#080D18] text-[#F8FAFC]">
      {/* Responsive 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#080D18]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
            aria-label="AnbuSoft Home"
          >
            <BrandLogo markSize={28} />
          </a>

          {/* Desktop navigation with crisp icons */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-6 text-sm font-medium text-[#94A3B8] md:flex">
            {visibleNavLinks.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className="inline-flex items-center gap-1.5 transition-colors hover:text-[#F8FAFC] whitespace-nowrap shrink-0"
                >
                  <Icon className="h-3.5 w-3.5 text-slate-500" />
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Desktop primary CTA + Mobile drawer button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hidden items-center gap-1.5 rounded-lg bg-[#748FFF] px-4 py-2 text-xs font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] whitespace-nowrap shrink-0 md:inline-flex"
            >
              <Shield className="h-3.5 w-3.5" />
              Admin Console
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-[#111827] text-slate-200 transition-colors hover:border-slate-700 hover:text-white md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between border-l border-slate-800 bg-[#0B1120] p-5 shadow-2xl">
            <div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
                <BrandLogo markSize={26} />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav aria-label="Mobile links" className="mt-5 space-y-1.5">
                {visibleNavLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800/80 hover:text-white"
                    >
                      <Icon className="h-4 w-4 text-[#748FFF]" />
                      {item.label}
                    </a>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-4 border-t border-slate-800/80 pt-4">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAdmin();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#748FFF] px-4 py-3 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF]"
              >
                <Shield className="h-4 w-4" />
                Admin Console
              </button>
              <p className="text-center text-xs text-slate-500">
                AnbuSoft URL Shortener
              </p>
            </div>
          </aside>
        </div>
      )}

      <main id="top" className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Hero & Dominant Shortener Card */}
        <section id="shortener" className="scroll-mt-20 py-12 sm:py-16 md:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium text-[#748FFF]">
              AnbuSoft URL Shortener
            </p>
            <h1
              className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl"
              style={{ textWrap: 'balance' }}
            >
              Short links built for speed, clarity, and privacy
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#94A3B8] sm:mt-5 sm:text-base">
              {config.site_description} Create custom aliases, download crisp QR codes, and track link performance without storing visitor IP addresses.
            </p>
          </div>

          {config.maintenance_mode && (
            <div className="mx-auto mt-8 max-w-3xl rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-sm text-amber-200">
              Public link creation is temporarily paused for maintenance. Existing short links continue to redirect normally.
            </div>
          )}

          {/* Primary Shortener Surface */}
          <div className="mx-auto mt-8 max-w-3xl rounded-2xl border border-slate-800 bg-[#111827] p-5 sm:mt-10 sm:p-8">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <label htmlFor="destination-url" className="block text-sm font-medium text-slate-200">
                  Destination URL
                </label>
                <div className="relative mt-2">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="destination-url"
                    type="url"
                    inputMode="url"
                    placeholder="https://example.com/your-long-url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (formError) setFormError('');
                    }}
                    disabled={submitting || config.maintenance_mode}
                    required
                    className="w-full rounded-xl border border-slate-700 bg-[#080D18] py-3 pl-10 pr-4 text-sm text-[#F8FAFC] placeholder:text-slate-500 transition-colors focus:border-[#748FFF] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="custom-alias" className="block text-sm font-medium text-slate-200">
                    Custom alias <span className="font-normal text-slate-500">optional</span>
                  </label>
                  <div className="mt-2 flex overflow-hidden rounded-xl border border-slate-700 bg-[#080D18] focus-within:border-[#748FFF]">
                    <span className="hidden items-center border-r border-slate-800 bg-slate-900/70 px-3 font-mono text-xs text-slate-400 sm:flex whitespace-nowrap">
                      {previewHost}/
                    </span>
                    <input
                      id="custom-alias"
                      type="text"
                      placeholder="launch-2027"
                      value={aliasInput}
                      onChange={(e) => setAliasInput(e.target.value)}
                      disabled={submitting || config.maintenance_mode}
                      className="w-full bg-transparent px-3.5 py-2.5 font-mono text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="expires-in" className="block text-sm font-medium text-slate-200">
                    Expiration
                  </label>
                  <div className="relative mt-2">
                    <select
                      id="expires-in"
                      value={expiresOption}
                      onChange={(e) => setExpiresOption(e.target.value)}
                      disabled={submitting || config.maintenance_mode}
                      className="w-full appearance-none rounded-xl border border-slate-700 bg-[#080D18] py-2.5 pl-3.5 pr-9 text-sm text-[#F8FAFC] focus:border-[#748FFF] focus:outline-none disabled:opacity-60"
                    >
                      <option value="never">Never expires</option>
                      <option value="1">24 hours</option>
                      <option value="7">7 days</option>
                      <option value="30">30 days</option>
                      <option value="90">90 days</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="link-title" className="block text-sm font-medium text-slate-200">
                  Link label <span className="font-normal text-slate-500">optional</span>
                </label>
                <input
                  id="link-title"
                  type="text"
                  placeholder="Product documentation or campaign name"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  disabled={submitting || config.maintenance_mode}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-[#080D18] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#748FFF] focus:outline-none disabled:opacity-60"
                />
              </div>

              {formError && (
                <p role="alert" className="text-sm text-rose-400">
                  {formError}
                </p>
              )}

              <div className="flex flex-col-reverse items-stretch justify-between gap-3 pt-1 sm:flex-row sm:items-center">
                <p className="text-center text-xs text-[#94A3B8] sm:text-left">
                  HTTP &amp; HTTPS only · {config.default_redirect_type} redirect · Zero IP logging
                </p>
                <button
                  type="submit"
                  disabled={submitting || config.maintenance_mode}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#748FFF] px-6 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {submitting ? 'Creating…' : 'Shorten URL'}
                  {!submitting && <ArrowRight className="h-4 w-4" />}
                </button>
              </div>
            </form>

            {/* Result Panel */}
            {createdLink && (
              <div ref={resultRef} className="mt-6 border-t border-slate-800 pt-6">
                <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="w-full min-w-0 flex-1 text-center sm:text-left">
                    <p className="text-xs font-medium text-emerald-400">Short link ready</p>
                    <p className="mt-1.5 break-all font-mono text-lg font-medium text-[#F8FAFC] sm:text-xl">
                      {createdLink.short_url}
                    </p>
                    <p className="mt-1.5 truncate text-xs text-[#94A3B8] sm:text-sm">
                      Destination: {createdLink.original_url}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
                      <button
                        type="button"
                        onClick={() => handleCopy(createdLink.short_url, 'result')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#748FFF] px-4 py-2 text-xs font-semibold text-[#080D18] transition-colors hover:bg-[#8AA1FF] whitespace-nowrap"
                      >
                        {copiedKey === 'result' ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy URL
                          </>
                        )}
                      </button>
                      {isSafeHttpUrl(createdLink.short_url) && (
                        <a
                          href={`/${encodeURIComponent(createdLink.code)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap"
                        >
                          Test Redirect
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  <QrCodeView
                    url={createdLink.short_url}
                    code={createdLink.code}
                    size={128}
                    showDownloads
                    className="shrink-0"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Capabilities Section */}
        <section id="features" className="scroll-mt-20 border-t border-slate-800/70 py-14 sm:py-16">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-[#111827]">
                <ShieldCheck className="h-5 w-5 text-[#748FFF]" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-[#F8FAFC]">
                Privacy by default
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                Click analytics record browser, OS, device type, referrer host, and country metadata without ever storing raw IP addresses.
              </p>
            </div>
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-[#111827]">
                <BarChart3 className="h-5 w-5 text-[#748FFF]" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-[#F8FAFC]">
                Edge-ready redirects
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                Built for Cloudflare Workers and D1 SQLite with parameterized queries, redirect-loop protection, and configurable 301 or 302 responses.
              </p>
            </div>
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-[#111827]">
                <QrCode className="h-5 w-5 text-[#748FFF]" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-[#F8FAFC]">
                Instant QR exports
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                Every shortened URL generates crisp QR codes ready for immediate download as print-safe SVG or high-resolution PNG files.
              </p>
            </div>
          </div>
        </section>

        {/* Recent Public Links (Responsive Cards on Mobile, Table on Desktop) */}
        {recentEnabled && (
          <section id="recent" className="scroll-mt-20 border-t border-slate-800/70 py-14 sm:py-16">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
                Recent links
              </h2>
              <p className="mt-1 text-sm text-[#94A3B8]">
                Links you shortened in this browser session, stored privately in a session cookie.
              </p>
            </div>

            <div className="mt-6 rounded-2xl border border-slate-800 bg-[#111827]">
              {loadingRecent ? (
                <div className="space-y-3 p-5 sm:p-6">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-800/60" />
                  ))}
                </div>
              ) : recentLinks.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-[#94A3B8]">
                  No links shortened in this session yet. Shorten your first URL above.
                </div>
              ) : (
                <>
                  {/* Mobile stacked cards */}
                  <ul className="divide-y divide-slate-800/70 sm:hidden">
                    {recentLinks.map((item) => (
                      <li key={item.id} className="space-y-2.5 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-sm font-medium text-[#748FFF]">
                            /{item.code}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#94A3B8] shrink-0">
                            {item.clicks.toLocaleString()} clicks
                          </span>
                        </div>
                        <p className="truncate text-xs text-slate-300">
                          {item.title ? `${item.title} · ` : ''}
                          <span className="text-[#94A3B8]">{item.original_url}</span>
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(item.short_url, `recent-m-${item.id}`)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500"
                          >
                            {copiedKey === `recent-m-${item.id}` ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy URL
                              </>
                            )}
                          </button>
                          <a
                            href={`/${encodeURIComponent(item.code)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open /${item.code}`}
                            className="inline-flex items-center justify-center rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 text-xs font-medium text-[#94A3B8]">
                          <th className="px-5 py-3.5">Short URL</th>
                          <th className="px-5 py-3.5">Destination</th>
                          <th className="px-5 py-3.5 text-right">Clicks</th>
                          <th className="px-5 py-3.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {recentLinks.map((item) => (
                          <tr key={item.id} className="transition-colors hover:bg-[#161F32]">
                            <td className="px-5 py-3.5 font-mono text-[13px] text-[#748FFF] whitespace-nowrap">
                              /{item.code}
                            </td>
                            <td className="max-w-sm truncate px-5 py-3.5 text-slate-300">
                              {item.title ? `${item.title} · ` : ''}
                              <span className="text-[#94A3B8]">{item.original_url}</span>
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-200">
                              {item.clicks.toLocaleString()}
                            </td>
                            <td className="px-5 py-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleCopy(item.short_url, `recent-${item.id}`)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                              >
                                {copiedKey === `recent-${item.id}` ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* REST API Reference */}
        <section id="api" className="scroll-mt-20 border-t border-slate-800/70 py-14 sm:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <h2 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
                REST API
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                Integrate link shortening directly into scripts, workflows, and Cloudflare Workers services using structured JSON endpoints.
              </p>
              <dl className="mt-6 space-y-3 text-sm">
                <div className="flex items-center gap-3 border-b border-slate-800/70 pb-2.5">
                  <dt className="w-16 font-mono text-xs font-medium text-emerald-400">POST</dt>
                  <dd className="font-mono text-xs text-slate-200">/api/shorten</dd>
                </div>
                <div className="flex items-center gap-3 border-b border-slate-800/70 pb-2.5">
                  <dt className="w-16 font-mono text-xs font-medium text-[#748FFF]">GET</dt>
                  <dd className="font-mono text-xs text-slate-200">/api/links/:code</dd>
                </div>
                <div className="flex items-center gap-3 pb-1">
                  <dt className="w-16 font-mono text-xs font-medium text-[#748FFF]">GET</dt>
                  <dd className="font-mono text-xs text-slate-200">/api/health</dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-5">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-[#94A3B8]">
                    <Terminal className="h-3.5 w-3.5 text-[#748FFF]" />
                    cURL example
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `curl -X POST ${window.location.origin}/api/shorten -H "Content-Type: application/json" -d '{"url":"https://developers.cloudflare.com/d1/","alias":"cf-d1","title":"Cloudflare D1 Docs"}'`,
                        'api-curl'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                  >
                    {copiedKey === 'api-curl' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <div className="overflow-x-auto p-4 sm:p-5">
                  <pre className="font-mono text-xs leading-relaxed text-slate-300">
                    <code>{`curl -X POST ${window.location.origin}/api/shorten \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://developers.cloudflare.com/d1/",
    "alias": "cf-d1",
    "title": "Cloudflare D1 Docs"
  }'`}</code>
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-[#94A3B8] sm:flex-row sm:px-6">
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
            <BrandLogo markSize={22} textClassName="text-sm font-semibold tracking-tight text-[#F8FAFC]" />
            <span className="hidden text-slate-700 sm:inline" aria-hidden="true">·</span>
            <p className="text-center sm:text-left">Developed by Mohammad Alamin · AnbuSoft</p>
          </div>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 text-slate-400 transition-colors hover:text-[#F8FAFC]"
          >
            <Shield className="h-3.5 w-3.5" />
            Admin Sign In
          </button>
        </div>
      </footer>
    </div>
  );
}
