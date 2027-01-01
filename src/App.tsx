import { useCallback, useEffect, useState } from 'react';
import type { AuthState, PublicConfig } from './shared/types';
import { apiRequest, clearAuthTokens, setAuthTokens } from './lib/api';
import { PublicHome } from './components/PublicHome';
import { AdminAuth } from './components/AdminAuth';
import { AdminDashboard } from './components/AdminDashboard';
import { ToastViewport, type ToastItem } from './components/Toast';

const DEFAULT_CONFIG: PublicConfig = {
  site_name: 'AnbuSoft URL Shortener',
  site_description: 'Fast, privacy-first link shortening and click analytics built by AnbuSoft.',
  custom_domain: '',
  default_redirect_type: 302,
  default_alias_length: 6,
  maintenance_mode: false,
  show_recent_links: true,
};

const DEFAULT_AUTH: AuthState = {
  authenticated: false,
  setup_required: false,
  env_admin_configured: false,
  user: null,
  csrf_token: null,
  active_sessions_count: 0,
};

function getRouteView(pathname: string): 'home' | 'admin' {
  return pathname.startsWith('/admin') ? 'admin' : 'home';
}

export default function App() {
  const [view, setView] = useState<'home' | 'admin'>(() => getRouteView(window.location.pathname));
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [auth, setAuth] = useState<AuthState>(DEFAULT_AUTH);
  const [authChecked, setAuthChecked] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest<PublicConfig>('/api/config');
      setConfig(cfg);
      if (cfg.site_name) {
        document.title = cfg.site_name;
      }
    } catch {
      // Keep defaults
    }
  }, []);

  const loadAuth = useCallback(async () => {
    try {
      const state = await apiRequest<AuthState>('/api/admin/me');
      setAuth(state);
      if (state.authenticated && state.csrf_token) {
        setAuthTokens(state.csrf_token);
      }
    } catch {
      setAuth(DEFAULT_AUTH);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    loadAuth();
    const onPopState = () => setView(getRouteView(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [loadConfig, loadAuth]);

  const navigateTo = (target: 'home' | 'admin') => {
    const path = target === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/admin/logout', { method: 'POST' });
    } catch {
      // Proceed clearing local state
    }
    clearAuthTokens();
    setAuth((prev) => ({
      ...prev,
      authenticated: false,
      user: null,
      csrf_token: null,
      active_sessions_count: 0,
    }));
    notify('info', 'Signed out of admin console.');
    navigateTo('home');
  };

  const handleOpenAdmin = async () => {
    await loadAuth();
    navigateTo('admin');
  };

  return (
    <>
      {view === 'home' ? (
        <PublicHome
          config={config}
          onOpenAdmin={handleOpenAdmin}
          notify={notify}
        />
      ) : !authChecked ? (
        <div className="flex min-h-screen items-center justify-center bg-[#080D18] text-sm text-[#94A3B8]">
          Loading admin console…
        </div>
      ) : !auth.authenticated || !auth.user ? (
        <AdminAuth
          authState={auth}
          onAuthenticated={loadAuth}
          onBackHome={() => navigateTo('home')}
          notify={notify}
        />
      ) : (
        <AdminDashboard
          user={auth.user}
          config={config}
          onConfigUpdated={loadConfig}
          onLogout={handleLogout}
          onBackHome={() => navigateTo('home')}
          notify={notify}
        />
      )}

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
