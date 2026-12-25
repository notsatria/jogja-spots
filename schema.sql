CREATE TABLE IF NOT EXISTS spots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'lainnya', -- kopi, makan, nongkrong, wisata, lainnya
  area TEXT NOT NULL DEFAULT 'kota',        -- utara, kota, selatan, barat, timur
  status TEXT NOT NULL DEFAULT 'wishlist',  -- visited, wishlist
  notes TEXT DEFAULT '',
  tags TEXT DEFAULT '[]',                   -- JSON array of strings
  recommended_by TEXT DEFAULT '',
  maps_url TEXT DEFAULT '',
  rating TEXT DEFAULT '',                   -- misal: "4,8 (1.461)"
  lat REAL,
  lng REAL,
  price_range TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_spots_category ON spots(category);
CREATE INDEX IF NOT EXISTS idx_spots_status ON spots(status);
CREATE INDEX IF NOT EXISTS idx_spots_area ON spots(area);
