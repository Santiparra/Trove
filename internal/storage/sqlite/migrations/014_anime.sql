CREATE TABLE anime (
    id TEXT PRIMARY KEY NOT NULL,
    mal_id TEXT UNIQUE,
    data_json TEXT NOT NULL
);
