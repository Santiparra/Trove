CREATE TABLE manga (
    id TEXT PRIMARY KEY NOT NULL,
    data_json TEXT NOT NULL CHECK(json_valid(data_json))
);
