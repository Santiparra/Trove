package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/manhwa"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
)

type batchManhwaFixture struct {
	manhwaFixture
	blocked          bool
	blockFirst       bool
	entered, release chan struct{}
}

type batchNovelFixture struct {
	novelRemote
	requested []string
}

func (f *batchNovelFixture) Series(ctx context.Context, id string) (novelcatalog.Series, error) {
	s, err := f.novelRemote.Series(ctx, id)
	s.Title = "Refreshed series"
	s.Books = append(s.Books, novelcatalog.BookRef{ID: "21", Number: 2, Order: 2, Title: "Future volume"})
	return s, err
}

func (f *batchNovelFixture) Book(ctx context.Context, seriesID, bookID string) (novelcatalog.Book, error) {
	f.requested = append(f.requested, bookID)
	b, err := f.novelRemote.Book(ctx, seriesID, bookID)
	b.Description = "Refreshed volume"
	return b, err
}

func TestMetadataRefreshUpdatesSeriesAndLinkedVolumeOnly(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	network, err := providers.NewNetworkPolicy(dir)
	if err != nil {
		t.Fatal(err)
	}
	library := NewLibrary(books.NewService(store), "test", dir, "")
	service := novels.NewService(store)
	base := &novelRemote{}
	series, err := base.Series(ctx, "10")
	if err != nil {
		t.Fatal(err)
	}
	series.Description = "Previously saved series synopsis"
	series.CoverURL = "https://images.ranobedb.org/cover.jpg"
	pub, err := novelcatalog.New(base, nil).Resolve(ctx, series, 1, "30")
	if err != nil {
		t.Fatal(err)
	}
	entry, err := service.AddCatalog(ctx, series, pub, "to-read", nil)
	if err != nil {
		t.Fatal(err)
	}
	fixture := &batchNovelFixture{}
	adapter := NewNovels(service, library, novelcatalog.New(fixture, nil), network)
	r := NewMetadataRefresh(library, nil, adapter, nil, network)
	defer StopMetadataRefresh(r)
	if _, err = r.Start([]string{"light-novels"}); err != nil {
		t.Fatal(err)
	}
	r.wg.Wait()
	updated, err := service.Get(ctx, entry.Novel.ID)
	if err != nil {
		t.Fatal(err)
	}
	if state := r.State(); state.Updated != 1 || len(fixture.requested) != 1 || fixture.requested[0] != "20" ||
		updated.Catalog.Title != "Refreshed series" || updated.Catalog.Description != series.Description || updated.Catalog.CoverURL != series.CoverURL ||
		len(updated.Volumes) != 1 || updated.Volumes[0].Catalog.Description != "Refreshed volume" || updated.Status != entry.Novel.Status {
		t.Fatalf("unexpected series or volume refresh: %+v, requested %v", state, fixture.requested)
	}
}

func (f *batchManhwaFixture) Detail(ctx context.Context, id string) (manhwa.Snapshot, error) {
	if f.blocked && (id == "1" || f.blockFirst) {
		f.blockFirst = false
		f.blocked = false
		close(f.entered)
		select {
		case <-f.release:
		case <-ctx.Done():
			return manhwa.Snapshot{}, ctx.Err()
		}
		return manhwa.Snapshot{}, errors.New("synthetic provider failure")
	}
	return manhwa.Snapshot{Candidate: manhwa.Candidate{ID: id, Title: "Catalog title"}, FetchedAt: time.Now().UTC().Format(time.RFC3339Nano)}, nil
}

func TestMetadataRefreshContinuesAfterFailureAndCancelsPending(t *testing.T) {
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	network, err := providers.NewNetworkPolicy(dir)
	if err != nil {
		t.Fatal(err)
	}
	library := NewLibrary(books.NewService(store), "test", dir, "")
	service := manhwa.NewService(store)
	fixture := &batchManhwaFixture{entered: make(chan struct{}), release: make(chan struct{})}
	adapter := NewManhwa(service, library, fixture, network)
	for _, row := range []struct{ title, id string }{{"A", "1"}, {"B", "2"}, {"C", ""}} {
		entry, err := adapter.Save(manhwa.Entry{Title: row.title, Status: "reading", Chapter: 7, Notes: "Keep"})
		if err != nil {
			t.Fatal(err)
		}
		if row.id != "" {
			if _, err = adapter.LinkCatalog(entry.ID, row.id); err != nil {
				t.Fatal(err)
			}
		}
	}
	r := NewMetadataRefresh(library, nil, nil, adapter, network)
	defer StopMetadataRefresh(r)
	fixture.blocked = true
	if _, err = r.Start([]string{"manhwa"}); err != nil {
		t.Fatal(err)
	}
	select {
	case <-fixture.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("batch did not start")
	}
	if _, err = r.Start([]string{"manhwa"}); err == nil {
		t.Fatal("started concurrent batch")
	}
	close(fixture.release)
	r.wg.Wait()
	if state := r.State(); state.Phase != "finished" || state.Skipped != 1 || state.Updated != 1 || state.Failed != 1 {
		t.Fatalf("unexpected batch result: %+v", state)
	}
	fixture.entered, fixture.release = make(chan struct{}), make(chan struct{})
	fixture.blocked, fixture.blockFirst = true, true
	if _, err = r.Start([]string{"manhwa"}); err != nil {
		t.Fatal(err)
	}
	select {
	case <-fixture.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("batch did not restart")
	}
	r.Cancel()
	close(fixture.release)
	r.wg.Wait()
	if state := r.State(); state.Phase != "cancelled" || state.Pending == 0 {
		t.Fatalf("pending work was not cancelled: %+v", state)
	}
	entries, err := service.List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.Chapter != 7 || entry.Notes != "Keep" {
			t.Fatalf("personal data changed: %+v", entry)
		}
	}
}
