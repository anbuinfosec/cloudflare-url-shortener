export type LinkStatus = 'active' | 'disabled';
export type RedirectType = 301 | 302;

export interface LinkRecord {
  id: number;
  code: string;
  original_url: string;
  short_url: string;
  title: string;
  description: string;
  redirect_type: RedirectType;
  clicks: number;
  status: LinkStatus;
  is_expired: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedLinks {
  items: LinkRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminUser {
  id: number;
  username: string;
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  total_links: number;
  total_clicks: number;
  active_links: number;
  disabled_links: number;
  expired_links: number;
  clicks_today: number;
  clicks_7d: number;
  clicks_30d: number;
  daily_series: Array<{ date: string; label: string; clicks: number }>;
  top_links: Array<{
    id: number;
    code: string;
    short_url: string;
    original_url: string;
    title: string;
    clicks: number;
    status: LinkStatus;
  }>;
}

export interface BreakdownItem {
  name: string;
  count: number;
  percentage: number;
}

export interface AnalyticsReport {
  range: '7d' | '30d' | '90d' | 'all';
  total_clicks: number;
  daily: Array<{ date: string; label: string; clicks: number }>;
  monthly: Array<{ month: string; label: string; clicks: number }>;
  referrers: BreakdownItem[];
  browsers: BreakdownItem[];
  operating_systems: BreakdownItem[];
  devices: BreakdownItem[];
  countries: BreakdownItem[];
  recent_events: Array<{
    id: number;
    link_id: number;
    code: string;
    clicked_at: string;
    country: string;
    referrer: string;
    browser: string;
    operating_system: string;
    device_type: string;
  }>;
  retention_days: number;
}

export interface AppSettings {
  site_name: string;
  site_description: string;
  default_redirect_type: RedirectType;
  default_alias_length: number;
  custom_domain: string;
  default_expiration_days: number;
  maintenance_mode: boolean;
  show_recent_links: boolean;
  analytics_retention_days: number;
}

export interface PublicConfig {
  site_name: string;
  site_description: string;
  custom_domain: string;
  default_redirect_type: RedirectType;
  default_alias_length: number;
  maintenance_mode: boolean;
  show_recent_links: boolean;
}

export interface AuthState {
  authenticated: boolean;
  setup_required: boolean;
  env_admin_configured: boolean;
  user: AdminUser | null;
  csrf_token: string | null;
  active_sessions_count: number;
}

export interface SessionInfo {
  id: number;
  is_current: boolean;
  user_agent_summary: string;
  created_at: string;
  expires_at: string;
}
