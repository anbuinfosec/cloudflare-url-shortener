import { useEffect, useState } from 'react';
import {
  BarChart3,
  ExternalLink,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  QrCode,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import type { AdminUser, PublicConfig } from '../shared/types';
import { OverviewView } from './admin/OverviewView';
import { LinksView } from './admin/LinksView';
import { AnalyticsView } from './admin/AnalyticsView';
import { QrCodesView } from './admin/QrCodesView';
import { SettingsView } from './admin/SettingsView';
import { SecurityView } from './admin/SecurityView';
import { BrandLogo } from './BrandLogo';

type AdminTab = 'overview' | 'links' | 'analytics' | 'qr' | 'settings' | 'security';

interface AdminDashboardProps {
  user: AdminUser;
  config: PublicConfig;
  onConfigUpdated: () => Promise<void>;
  onLogout: () => Promise<void>;
  onBackHome: () => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'links', label: 'Links', icon: Link2 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'qr', label: 'QR Codes', icon: QrCode },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'security', label: 'Security', icon: Shield },
];

export function AdminDashboard({
  user,
  config,
  onConfigUpdated,
  onLogout,
  onBackHome,
  notify,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const selectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between px-3 py-2">
          <button
            type="button"
            onClick={onBackHome}
            className="transition-opacity hover:opacity-90"
            aria-label="AnbuSoft Home"
          >
            <BrandLogo markSize={26} />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1 text-slate-400 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Admin navigation" className="mt-6 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#748FFF]/15 text-[#748FFF]'
                    : 'text-[#94A3B8] hover:bg-slate-800/70 hover:text-[#F8FAFC]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-1 border-t border-slate-800 pt-4">
        <div className="px-3 pb-2">
          <p className="truncate text-xs font-medium text-[#F8FAFC]">{user.username}</p>
          <p className="text-[11px] text-slate-500">Administrator</p>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-[#94A3B8] transition-colors hover:bg-slate-800/70 hover:text-[#F8FAFC]"
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
          Public Site
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-rose-300 transition-colors hover:bg-rose-500/10 hover:text-rose-200"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#080D18] text-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-800 bg-[#0B1120] lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 h-full w-64 border-r border-slate-800 bg-[#0B1120]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-800 bg-[#080D18]/90 px-4 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <BrandLogo markSize={24} textClassName="text-base font-bold tracking-tight text-[#F8FAFC]" />
          </div>
          <span className="text-xs font-medium capitalize text-[#94A3B8]">{activeTab}</span>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {activeTab === 'overview' && (
            <OverviewView
              onNavigateLinks={() => setActiveTab('links')}
              onNavigateAnalytics={() => setActiveTab('analytics')}
              notify={notify}
            />
          )}
          {activeTab === 'links' && <LinksView notify={notify} />}
          {activeTab === 'analytics' && <AnalyticsView notify={notify} />}
          {activeTab === 'qr' && <QrCodesView notify={notify} />}
          {activeTab === 'settings' && (
            <SettingsView onSettingsSaved={onConfigUpdated} notify={notify} />
          )}
          {activeTab === 'security' && <SecurityView config={config} notify={notify} />}
        </main>
      </div>
    </div>
  );
}
