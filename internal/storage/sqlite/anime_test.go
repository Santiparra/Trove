package sqlite

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Santiparra/Trove/internal/anime"
	"github.com/Santiparra/Trove/internal/backup"
	"github.com/Santiparra/Trove/internal/myanimelist"
)

func TestAnimeBatchAndBackupRoundTrip(t *testing.T) {
	const sample = `<myanimelist><anime><series_animedb_id>10</series_animedb_id><series_title>Example</series_title><my_status>Watching</my_status><my_watched_episodes>0</my_watched_episodes><series_episodes>0</series_episodes><my_score>8</my_score><my_start_date>2024-05-06</my_start_date><my_finish_date>0000-00-00</my_finish_date><my_comments>A note</my_comments><my_tags>Drama</my_tags></anime></myanimelist>`
	rows, err := myanimelist.ParseAnime(strings.NewReader(sample))
	if err != nil {
		t.Fatal(err)
	}
	want := rows[0].LocalEntry()
	ctx := context.Background()
	dir := t.TempDir()
	s, err := Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	invalid := anime.Entry{ID: "bad", MALID: "11", Title: "Invalid"}
	if _, err := s.AddAnimeBatch(ctx, []anime.Entry{want, invalid}); err == nil {
		t.Fatal("accepted invalid batch")
	}
	if entries, err := s.ListAnime(ctx); err != nil || len(entries) != 0 {
		t.Fatalf("batch did not roll back: %v", err)
	}
	if n, err := s.AddAnimeBatch(ctx, []anime.Entry{want}); err != nil || n != 1 {
		t.Fatalf("initial import: %d, %v", n, err)
	}
	changed := want
	changed.ID, changed.Notes = "another-local-id", "Do not overwrite"
	if n, err := s.AddAnimeBatch(ctx, []anime.Entry{changed}); err != nil || n != 0 {
		t.Fatalf("reimport: %d, %v", n, err)
	}
	doc, err := s.Capture(ctx, filepath.Join(dir, "backup.sqlite"), "anime-fixture", "2026-01-01T00:00:00Z")
	if err != nil || !reflect.DeepEqual(doc.Catalog.Anime, []anime.Entry{want}) {
		t.Fatalf("native backup lost viewing data: %v", err)
	}
	jsonPath := filepath.Join(dir, "backup.json")
	if err := backup.WriteJSON(jsonPath, doc); err != nil {
		t.Fatal(err)
	}
	logical, err := backup.ReadJSON(jsonPath)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "restored.sqlite")
	if err := s.Prepare(ctx, logical, path); err != nil {
		t.Fatal(err)
	}
	restored, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	if entries, err := restored.ListAnime(ctx); err != nil || !reflect.DeepEqual(entries, []anime.Entry{want}) {
		t.Fatalf("restore lost viewing data: %v", err)
	}
	if n, err := restored.AddAnimeBatch(ctx, []anime.Entry{changed}); err != nil || n != 0 {
		t.Fatalf("reimport after restore: %d, %v", n, err)
	}
}

func TestPrivateAnimeLibraryImport(t *testing.T) {
	path := os.Getenv("TROVE_ANIME_SAMPLE")
	if path == "" {
		t.Skip("optional private Anime import test")
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal("could not open Anime sample")
	}
	defer f.Close()
	rows, err := myanimelist.ParseAnime(f)
	if err != nil {
		t.Fatal(err)
	}
	entries := make([]anime.Entry, len(rows))
	byID := map[string]anime.Entry{}
	for i, row := range rows {
		entries[i] = row.LocalEntry()
		byID[entries[i].ID] = entries[i]
	}
	ctx := context.Background()
	dir, err := os.MkdirTemp(filepath.Dir(path), "anime-library-")
	if err != nil {
		t.Fatal("could not isolate Anime test database")
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	dbPath := filepath.Join(dir, "library.sqlite")
	s, err := Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	n, writeErr := s.AddAnimeBatch(ctx, entries)
	closeErr := s.Close()
	if writeErr != nil || closeErr != nil || n != len(entries) {
		t.Fatalf("initial import failed: %v, %v", writeErr, closeErr)
	}
	s, err = Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if n, err := s.AddAnimeBatch(ctx, entries); err != nil || n != 0 {
		t.Fatalf("reimport: %d, %v", n, err)
	}
	saved, err := s.ListAnime(ctx)
	if err != nil || len(saved) != len(entries) {
		t.Fatalf("reopened library has wrong count: %v", err)
	}
	for _, e := range saved {
		want := byID[e.ID]
		if len(want.Tags) == 0 {
			want.Tags = nil
		}
		if !reflect.DeepEqual(e, want) {
			t.Fatal("reopened library changed a viewing record")
		}
	}
	t.Logf("verified %d Anime records using the actual library schema", len(saved))
}
