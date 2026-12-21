CREATE TABLE IF NOT EXISTS snapshot_gzip (
    minute INTEGER PRIMARY KEY,
    received_at INTEGER NOT NULL,
    payload BLOB,
    error TEXT,
    CHECK ((payload IS NULL) != (error IS NULL)),
    CHECK (length(payload) <= 204800)
);
