package desktop

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/Santiparra/Trove/internal/anime"
	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
)

type animeCatalogFixture struct{ animeCatalog }

func (animeCatalogFixture) Resolve(_ context.Context, id string) (anime.CatalogEntry, error) {
	return anime.CatalogEntry{Provider: "kitsu", ID: "17", MALID: id, Title: "Catalog title"}, nil
}

func TestAnimeImportReviewAppliesLinkedAndLocalRows(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "anime.xml")
	if err := os.WriteFile(path, []byte(`<myanimelist><anime><series_animedb_id>42</series_animedb_id><series_title>Linked series</series_title><my_status>Watching</my_status><my_watched_episodes>7</my_watched_episodes></anime><anime><series_animedb_id>43</series_animedb_id><series_title>Local film</series_title><my_status>Completed</my_status><my_watched_episodes>1</my_watched_episodes></anime></myanimelist>`), 0600); err != nil {
		t.Fatal(err)
	}
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	svc := NewAnime(store, NewLibrary(books.NewService(store), "test", dir, ""), animeCatalogFixture{}, func() (string, error) { return path, nil })
	p, err := svc.OpenImport()
	if err != nil || len(p.Rows) != 2 {
		t.Fatalf("review: %+v, %v", p, err)
	}
	oldToken := p.Token
	p, err = svc.MatchImportRow(p.Token, p.Rows[0].ID)
	if err != nil || p.Rows[0].Catalog == nil {
		t.Fatalf("match: %+v, %v", p, err)
	}
	if _, err := svc.ApplyImport(oldToken); err == nil {
		t.Fatal("accepted stale impact")
	}
	if count, err := svc.ApplyImport(p.Token); err != nil || count != 2 {
		t.Fatalf("apply: %d, %v", count, err)
	}
	rows, err := svc.List()
	if err != nil || len(rows) != 2 || rows[0].Catalog == nil || rows[0].Watched == nil || *rows[0].Watched != 7 || rows[1].Catalog != nil || rows[1].Status != "watched" {
		t.Fatalf("library: %+v, %v", rows, err)
	}
	p, err = svc.OpenImport()
	if err != nil || len(p.Kept) != 2 {
		t.Fatalf("reimport: %+v, %v", p, err)
	}
}
