package myanimelist

import (
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	_ "modernc.org/sqlite"
)

func TestParseAnimePreservesWatchData(t *testing.T) {
	const sample = `<myanimelist><myinfo/><anime><series_animedb_id>10</series_animedb_id><series_title>Example OVA</series_title><series_type>OVA</series_type><series_episodes>0</series_episodes><my_status>On-Hold</my_status><my_watched_episodes>0</my_watched_episodes><my_score>0</my_score><my_start_date>2024-05-06</my_start_date><my_finish_date>0000-00-00</my_finish_date><my_comments>Personal note</my_comments><my_tags>Drama, Favorites</my_tags></anime></myanimelist>`
	rows, err := ParseAnime(strings.NewReader(sample))
	if err != nil || len(rows) != 1 {
		t.Fatalf("parse: %v", err)
	}
	zero := 0
	want := AnimeRow{MALID: "10", Title: "Example OVA", Format: "OVA", Status: "paused", Watched: &zero,
		StartedOn: "2024-05-06", Notes: "Personal note", Tags: []string{"Drama", "Favorites"}}
	if !reflect.DeepEqual(rows[0], want) || rows[0].SourceKey() != "myanimelist:anime:10" {
		t.Fatalf("unexpected normalized row: %+v", rows[0])
	}
	if _, err := Parse(strings.NewReader(sample)); err == nil {
		t.Fatal("reading-list importer accepted an Anime export")
	}
}

// TestAnimeMigrationTrial is an opt-in persistence rehearsal, not the library schema.
// It checks all private rows without logging any record values or calling a catalog.
func TestAnimeMigrationTrial(t *testing.T) {
	path := os.Getenv("TROVE_ANIME_SAMPLE")
	if path == "" {
		t.Skip("set TROVE_ANIME_SAMPLE to run the private migration trial")
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal("cannot open Anime sample")
	}
	defer f.Close()
	rows, err := ParseAnime(f)
	if err != nil {
		t.Fatal(err)
	}
	dir, err := os.MkdirTemp(filepath.Dir(path), "anime-trial-")
	if err != nil {
		t.Fatal("cannot create isolated trial directory")
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	dbPath := filepath.Join(dir, "trial.sqlite")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal("cannot open trial database")
	}
	defer func() { _ = db.Close() }()
	ctx := context.Background()
	if _, err = db.ExecContext(ctx, `CREATE TABLE trial (source_key TEXT PRIMARY KEY, payload TEXT NOT NULL)`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		for _, row := range rows {
			data, err := json.Marshal(row)
			if err != nil {
				t.Fatal("cannot encode Anime row")
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO trial VALUES (?, ?) ON CONFLICT(source_key) DO NOTHING`, row.SourceKey(), string(data)); err != nil {
				t.Fatal("cannot insert Anime row")
			}
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
		if err := db.Close(); err != nil {
			t.Fatal(err)
		}
		db, err = sql.Open("sqlite", dbPath)
		if err != nil {
			t.Fatal("cannot reopen trial database")
		}
		var count int
		if err = db.QueryRowContext(ctx, `SELECT count(*) FROM trial`).Scan(&count); err != nil || count != len(rows) {
			t.Fatal("trial row count changed")
		}
		for n, want := range rows {
			var payload string
			var got AnimeRow
			if err = db.QueryRowContext(ctx, `SELECT payload FROM trial WHERE source_key = ?`, want.SourceKey()).Scan(&payload); err != nil || json.Unmarshal([]byte(payload), &got) != nil || !reflect.DeepEqual(got, want) {
				t.Fatalf("round trip changed row %d", n+1)
			}
		}
	}
	t.Logf("verified %d rows across two imports and database reopen", len(rows))
}
