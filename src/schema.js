const db = require("./db");

const initSchema = () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS places (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('station', 'hotel', 'scenic', 'mall', 'food')),
      address TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      walk_time INTEGER DEFAULT 0,
      crowd_hours TEXT DEFAULT '[]',
      suitable_for TEXT DEFAULT '[]',
      description TEXT,
      open_time TEXT DEFAULT '09:00',
      close_time TEXT DEFAULT '21:00',
      avg_stay_minutes INTEGER DEFAULT 30,
      rating REAL DEFAULT 4.0,
      is_open INTEGER DEFAULT 1,
      queue_time INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      place_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'amount', 'combo')),
      value REAL NOT NULL,
      condition TEXT,
      valid_from TEXT,
      valid_to TEXT,
      usage_count INTEGER DEFAULT 0,
      FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nickname TEXT,
      preferences TEXT DEFAULT '{}',
      companion_type TEXT DEFAULT 'solo',
      companion_count INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS route_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      start_place_id INTEGER NOT NULL,
      total_duration INTEGER DEFAULT 0,
      total_distance REAL DEFAULT 0,
      status TEXT DEFAULT 'planning' CHECK(status IN ('planning', 'ongoing', 'completed', 'abandoned')),
      abandon_reason TEXT,
      weather TEXT DEFAULT 'sunny',
      scenario TEXT DEFAULT 'walk',
      luggage_level TEXT DEFAULT 'none' CHECK(luggage_level IN ('none', 'light', 'heavy')),
      has_elderly INTEGER DEFAULT 0,
      has_children INTEGER DEFAULT 0,
      free_time_minutes INTEGER DEFAULT 0,
      exit_choice TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS route_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id INTEGER NOT NULL,
      place_id INTEGER NOT NULL,
      order_index INTEGER NOT NULL,
      walk_from_prev_minutes INTEGER DEFAULT 0,
      stay_minutes INTEGER DEFAULT 30,
      discount_id INTEGER,
      FOREIGN KEY (route_id) REFERENCES route_records(id) ON DELETE CASCADE,
      FOREIGN KEY (place_id) REFERENCES places(id),
      FOREIGN KEY (discount_id) REFERENCES discounts(id)
    );

    CREATE TABLE IF NOT EXISTS station_exits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      station_id INTEGER NOT NULL,
      exit_name TEXT NOT NULL,
      direction TEXT,
      nearby_places TEXT DEFAULT '[]',
      landmarks TEXT DEFAULT '[]',
      has_elevator INTEGER DEFAULT 0,
      luggage_friendly INTEGER DEFAULT 0,
      suitable_for TEXT DEFAULT '[]',
      FOREIGN KEY (station_id) REFERENCES places(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS travel_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id INTEGER NOT NULL,
      content TEXT,
      highlights TEXT DEFAULT '[]',
      photos TEXT DEFAULT '[]',
      FOREIGN KEY (route_id) REFERENCES route_records(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_places_type ON places(type);
    CREATE INDEX IF NOT EXISTS idx_places_is_open ON places(is_open);
    CREATE INDEX IF NOT EXISTS idx_discounts_place ON discounts(place_id);
    CREATE INDEX IF NOT EXISTS idx_route_items_route ON route_items(route_id);
    CREATE INDEX IF NOT EXISTS idx_route_records_status ON route_records(status);
    CREATE INDEX IF NOT EXISTS idx_route_records_luggage ON route_records(luggage_level);
    CREATE INDEX IF NOT EXISTS idx_route_records_companions ON route_records(has_elderly, has_children);
  `);

  console.log("Database schema initialized.");
};

module.exports = { initSchema };
