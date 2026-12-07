package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/Santiparra/Trove/internal/backup"
	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/manhwa"
	"github.com/Santiparra/Trove/internal/novels"
)

func TestMangaProgressAndBackupRoundTrip(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	s := manga.NewService(store)
	e, err := s.Save(ctx, manga.Entry{Title: "Synthetic manga", Chapter: 2, Notes: "Kept", Owned: true})
	if err != nil || e.Status != "to-read" || e.VolumesRead != nil {
		t.Fatalf("entry: %+v, %v", e, err)
	}
	if _, err = s.SetStatus(ctx, e.ID, "caught-up"); err != nil {
		t.Fatal(err)
	}
	zero := 0
	got, err := s.SetProgress(ctx, e.ID, 12, &zero)
	e.Chapter, e.VolumesRead, e.Status = 12, &zero, "caught-up"
	if err != nil || !reflect.DeepEqual(got, e) {
		t.Fatalf("progress: %+v, %v", got, err)
	}
	if _, err = s.SetProgress(ctx, e.ID, -1, nil); err == nil {
		t.Fatal("negative chapter accepted")
	}
	if err = s.Delete(ctx, "missing"); !errors.Is(err, manga.ErrNotFound) {
		t.Fatalf("delete unknown record: %v", err)
	}
	snapshot := manga.Snapshot{Candidate: manga.Candidate{Provider: manga.MangaUpdates, ID: "123", Title: "Catalog title"}, Synopsis: "Catalog synopsis", FetchedAt: "2026-01-02T00:00:00Z"}
	linked, err := s.Link(ctx, e.ID, snapshot)
	if err != nil || linked.Title != e.Title || linked.Chapter != e.Chapter || linked.Notes != e.Notes {
		t.Fatalf("Linking changed local data: %+v, %v", linked, err)
	}
	linked.Catalog = nil
	e, err = s.Save(ctx, linked)
	if err != nil || e.Catalog == nil || e.Catalog.ID != snapshot.ID {
		t.Fatalf("Local save changed the catalog link: %+v, %v", e, err)
	}
	nativePath := filepath.Join(dir, "backup.sqlite")
	doc, err := store.Capture(ctx, nativePath, "manga-fixture", "2026-01-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	jsonPath := filepath.Join(dir, "backup.json")
	if err = backup.WriteJSON(jsonPath, doc); err != nil {
		t.Fatal(err)
	}
	for _, fixture := range []struct {
		name string
		read func() (backup.Document, error)
	}{
		{"sqlite", func() (backup.Document, error) { return store.ReadNative(ctx, nativePath) }},
		{"json", func() (backup.Document, error) { return backup.ReadJSON(jsonPath) }},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			restored, err := fixture.read()
			if err != nil || restored.ContentHash() != doc.ContentHash() {
				t.Fatalf("read backup: %v", err)
			}
			path := filepath.Join(dir, fixture.name+"-prepared.sqlite")
			if err := store.Prepare(ctx, restored, path); err != nil {
				t.Fatal(err)
			}
			if err := s.Delete(ctx, e.ID); err != nil {
				t.Fatal(err)
			}
			if _, err := store.Install(ctx, path); err != nil {
				t.Fatal(err)
			}
			entry, err := s.Get(ctx, e.ID)
			if err != nil || !reflect.DeepEqual(entry, e) {
				t.Fatalf("restored: %+v, %v", entry, err)
			}
		})
	}
}

func TestMangaMigrationAndRestoreFromSchema11(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	path := filepath.Join(dir, "live.sqlite")
	store, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = books.NewService(store).Save(ctx, books.Input{Title: "Synthetic book", Status: "read", Notes: "Book note"}); err != nil {
		t.Fatal(err)
	}
	if _, err = novels.NewService(store).Save(ctx, novels.Input{Title: "Synthetic novel", Status: "to-read", Notes: "Novel note"}); err != nil {
		t.Fatal(err)
	}
	if _, err = manhwa.NewService(store).Save(ctx, manhwa.Entry{Title: "Synthetic manhwa", Chapter: 7, Notes: "Manhwa note"}); err != nil {
		t.Fatal(err)
	}
	nativePath := filepath.Join(dir, "legacy.sqlite")
	legacy, err := store.Capture(ctx, nativePath, "legacy-fixture", "2026-01-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if err = store.Close(); err != nil {
		t.Fatal(err)
	}
	// Remove tables introduced after v11 to model the v11 layout.
	for _, file := range []string{path, nativePath} {
		db, err := sql.Open("sqlite", file)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec("DROP TABLE anime; DROP TABLE myanimelist_review; DROP TABLE myanimelist_receipts; DROP TABLE manga; PRAGMA user_version=11")
		if err == nil && file == nativePath {
			_, err = db.Exec("UPDATE trove_backup SET version=11")
		}
		closeErr := db.Close()
		if err != nil || closeErr != nil {
			t.Fatalf("prepare v11 fixture: %v, %v", err, closeErr)
		}
	}
	legacy.Version = 11
	jsonPath := filepath.Join(dir, "legacy.json")
	if err = backup.WriteJSON(jsonPath, legacy); err != nil {
		t.Fatal(err)
	}
	store, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	check := func(name string) {
		t.Helper()
		got, err := store.Capture(ctx, filepath.Join(dir, name+".sqlite"), "current-fixture", "2026-01-03T00:00:00Z")
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got.Catalog, legacy.Catalog) {
			t.Fatalf("%s changed existing library data", name)
		}
	}
	check("migrated")
	for _, fixture := range []struct {
		name string
		read func() (backup.Document, error)
	}{
		{"old-native", func() (backup.Document, error) { return store.ReadNative(ctx, nativePath) }},
		{"old-logical", func() (backup.Document, error) { return backup.ReadJSON(jsonPath) }},
	} {
		doc, err := fixture.read()
		if err != nil {
			t.Fatal(err)
		}
		prepared := filepath.Join(dir, fixture.name+"-prepared.sqlite")
		if err = store.Prepare(ctx, doc, prepared); err != nil {
			t.Fatal(err)
		}
		if _, err = store.Install(ctx, prepared); err != nil {
			t.Fatal(err)
		}
		check(fixture.name)
	}
}
