CREATE TABLE IF NOT EXISTS snapshot (
    minute INTEGER PRIMARY KEY,
    received_at INTEGER NOT NULL,
    payload BLOB,
    error TEXT,
    CHECK ((payload IS NULL) != (error IS NULL)),
    CHECK (length(payload) <= 131072)
);
