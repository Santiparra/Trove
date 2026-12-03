CREATE TABLE storygraph_receipts (
    medium TEXT NOT NULL CHECK (medium IN ('books', 'light-novels')),
    source_key TEXT NOT NULL,
    data_json TEXT NOT NULL,
    PRIMARY KEY (medium, source_key)
);
