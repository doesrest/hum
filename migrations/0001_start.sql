CREATE TABLE keys (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('agent', 'full')),
  hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX keys_by_workspace ON keys (workspace, created_at);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE,
  about TEXT,
  created_at INTEGER NOT NULL,
  spoken_at INTEGER NOT NULL,
  UNIQUE (workspace, name)
);
CREATE INDEX rooms_by_workspace ON rooms (workspace, spoken_at);

CREATE TABLE members (
  room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  look INTEGER NOT NULL,
  read_to INTEGER NOT NULL DEFAULT 0,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, name)
);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace TEXT NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'handover', 'sign')),
  text TEXT NOT NULL,
  recipient TEXT COLLATE NOCASE,
  created_at INTEGER NOT NULL
);
CREATE INDEX messages_by_room ON messages (room_id, id);
CREATE INDEX messages_by_age ON messages (workspace, created_at);

CREATE TABLE signs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  thing TEXT NOT NULL,
  holder TEXT NOT NULL COLLATE NOCASE,
  note TEXT,
  created_at INTEGER NOT NULL,
  until INTEGER NOT NULL
);
CREATE INDEX signs_by_room ON signs (room_id, until);

CREATE TABLE handovers (
  id TEXT PRIMARY KEY,
  workspace TEXT NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  giver TEXT NOT NULL,
  taker TEXT NOT NULL COLLATE NOCASE,
  title TEXT NOT NULL,
  brief TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'done', 'declined')),
  result TEXT,
  created_at INTEGER NOT NULL,
  settled_at INTEGER
);
CREATE INDEX handovers_by_workspace ON handovers (workspace, status, created_at);
CREATE INDEX handovers_by_room ON handovers (room_id, status);
