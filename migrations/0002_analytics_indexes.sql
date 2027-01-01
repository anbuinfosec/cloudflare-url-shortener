-- AnbuSoft URL Shortener — Performance & Analytics Indexes

CREATE INDEX IF NOT EXISTS idx_links_code ON links(code);
CREATE INDEX IF NOT EXISTS idx_links_status ON links(status);
CREATE INDEX IF NOT EXISTS idx_links_created_at ON links(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_links_clicks ON links(clicks DESC);
CREATE INDEX IF NOT EXISTS idx_links_expires_at ON links(expires_at);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_admin_id ON sessions(admin_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_click_events_link_id ON click_events(link_id);
CREATE INDEX IF NOT EXISTS idx_click_events_clicked_at ON click_events(clicked_at DESC);
CREATE INDEX IF NOT EXISTS idx_click_events_link_clicked ON click_events(link_id, clicked_at DESC);
CREATE INDEX IF NOT EXISTS idx_click_events_country ON click_events(country);
CREATE INDEX IF NOT EXISTS idx_click_events_browser ON click_events(browser);
CREATE INDEX IF NOT EXISTS idx_click_events_os ON click_events(operating_system);
CREATE INDEX IF NOT EXISTS idx_click_events_device ON click_events(device_type);
CREATE INDEX IF NOT EXISTS idx_click_events_referrer ON click_events(referrer);
