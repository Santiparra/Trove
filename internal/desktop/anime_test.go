package desktop

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/anime"
	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
)

// Opt-in acceptance against real catalogs, in an isolated library.
func TestPrivateAnimeCatalogAcceptance(t *testing.T) {
	path, index := os.Getenv("TROVE_ANIME_LIVE_SAMPLE"), os.Getenv("TROVE_ANIME_INDEX")
	if path == "" || index == "" {
		t.Skip("requires an explicit live sample and local index")
	}
	dir, err := os.MkdirTemp(filepath.Dir(path), "anime-catalog-trial-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	catalog := providers.NewAnimeCatalog(nil)
	if err := catalog.LoadAnimeIndex(index); err != nil {
		t.Fatal(err)
	}
	svc := NewAnime(store, NewLibrary(books.NewService(store), "test", dir, ""), catalog, func() (string, error) { return path, nil })
	p, err := svc.OpenImport()
	if err != nil {
		t.Fatal(err)
	}
	rows := p.Rows
	started := time.Now()
	failed := 0
	for start := 0; start < len(rows); start += 12 {
		ids := []string{}
		for _, row := range rows[start:min(start+12, len(rows))] {
			ids = append(ids, row.ID)
		}
		next, err := svc.MatchImportBatch(p.Token, ids)
		if err != nil {
			failed++
			continue
		}
		p = next
	}
	linked := 0
	for _, r := range p.Rows {
		if r.Catalog != nil {
			linked++
		}
	}
	t.Logf("%d/%d linked, %d local, %d failed batches, %s elapsed", linked, len(rows), len(rows)-linked, failed, time.Since(started).Round(time.Second))
	if n, err := svc.ApplyImport(p.Token); err != nil || n != len(rows) {
		t.Fatalf("apply count=%d, err=%v", n, err)
	}
	p, err = svc.OpenImport()
	if err != nil || len(p.Kept) != len(rows) {
		t.Fatal("reimport did not recognize all entries")
	}
	if n, err := svc.ApplyImport(p.Token); err != nil || n != 0 {
		t.Fatalf("reimport count=%d, err=%v", n, err)
	}
	ctx := context.Background()
	doc, err := store.Capture(ctx, filepath.Join(dir, "backup.sqlite"), "anime-acceptance", time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		t.Fatal(err)
	}
	prepared := filepath.Join(dir, "prepared.sqlite")
	if err := store.Prepare(ctx, doc, prepared); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Install(ctx, prepared); err != nil {
		t.Fatal(err)
	}
	restored, err := svc.List()
	if err != nil || len(restored) != len(rows) {
		t.Fatal("restore did not preserve the full library")
	}
	if linked*100 < len(rows)*90 {
		t.Error("live catalog coverage below 90%")
	}
}

type animeCatalogFixture struct{ animeCatalog }

func (animeCatalogFixture) Resolve(_ context.Context, id string) (anime.CatalogEntry, error) {
	return anime.CatalogEntry{Provider: "kitsu", ID: "17", MALID: id, Title: "Catalog title"}, nil
}

func TestAnimeMetadataRefreshLinksImportedEntryAndKeepsProgress(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	progress := 7
	local := anime.Entry{ID: "imported", MALID: "42", Title: "Local series", Status: "watching", Watched: &progress, Notes: "Keep this note"}
	if _, err := store.AddAnimeBatch(ctx, []anime.Entry{local}); err != nil {
		t.Fatal(err)
	}
	library := NewLibrary(books.NewService(store), "test", dir, "")
	svc := NewAnime(store, library, animeCatalogFixture{}, nil)
	if err := svc.refreshCatalog(ctx, local.ID, library.dataEpoch); err != nil {
		t.Fatal(err)
	}
	rows, err := svc.List()
	if err != nil || len(rows) != 1 {
		t.Fatalf("library: %v", err)
	}
	got := rows[0]
	if got.Catalog == nil || got.Catalog.MALID != local.MALID || got.Title != local.Title || got.Status != local.Status || got.Watched == nil || *got.Watched != progress || got.Notes != local.Notes {
		t.Fatalf("refresh did not link the exact ID or changed personal tracking: %+v", got)
	}
	total := 12
	got.Total = &total
	got.Catalog.Related = []anime.Related{{ID: "18", Title: "Sequel"}}
	if err := store.SaveAnime(ctx, got, false); err != nil {
		t.Fatal(err)
	}
	if err := svc.LinkCatalog(got.ID, "", ""); err != nil {
		t.Fatal(err)
	}
	got, err = svc.find(got.ID)
	if err != nil || len(got.Catalog.Related) != 1 {
		t.Fatalf("relink lost related Anime: %v", err)
	}
	excess := 13
	got.Watched = &excess
	if err := svc.Save(got); err == nil {
		t.Fatal("saved progress above the known total")
	}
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
	rows[0].Notes = "Local note"
	rows[0].Status = "paused"
	if err := svc.Save(rows[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ConfigureImport(p.Token, "update", "", ""); err == nil {
		t.Fatal("accepted an outdated preview")
	}
	p, err = svc.ReviewImport()
	if err != nil {
		t.Fatal(err)
	}
	p, err = svc.ConfigureImport(p.Token, "update", "", "")
	if err != nil || len(p.Updated) != 2 {
		t.Fatalf("update preview: %+v, %v", p, err)
	}
	if result, err := svc.ApplyReviewedImport(p.Token, false); err != nil || result.Count != 1 {
		t.Fatalf("update: %+v, %v", result, err)
	}
	rows, err = svc.List()
	if err != nil || rows[0].Notes != "Local note" || rows[0].Status != "watching" || rows[0].Catalog == nil {
		t.Fatalf("update lost local data: %+v, %v", rows, err)
	}
	p, err = svc.OpenImport()
	if err != nil {
		t.Fatal(err)
	}
	p, err = svc.ConfigureImport(p.Token, "replace", "", "")
	if err != nil {
		t.Fatal(err)
	}
	p, err = svc.ConfigureImport(p.Token, "", p.Rows[0].ID, "skip")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ApplyReviewedImport(p.Token, false); err == nil {
		t.Fatal("rebuilt without confirmation")
	}
	result, err := svc.ApplyReviewedImport(p.Token, true)
	if err != nil || result.Count != 1 || result.Backup == "" {
		t.Fatalf("rebuild: %+v, %v", result, err)
	}
	before, err := store.ReadNative(context.Background(), result.Backup)
	if err != nil || len(before.Catalog.Anime) != 2 {
		t.Fatalf("invalid safety copy: %v", err)
	}
	rows, err = svc.List()
	if err != nil || len(rows) != 1 || rows[0].MALID != "43" {
		t.Fatalf("rebuild imported skipped entry: %+v, %v", rows, err)
	}
}
