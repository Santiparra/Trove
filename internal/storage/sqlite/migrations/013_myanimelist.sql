CREATE TABLE myanimelist_review (id INTEGER PRIMARY KEY CHECK(id=1), data_json TEXT NOT NULL);
CREATE TABLE myanimelist_receipts (medium TEXT NOT NULL, mal_id TEXT NOT NULL, local_id TEXT NOT NULL, PRIMARY KEY(medium,mal_id));
