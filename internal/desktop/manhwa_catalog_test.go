package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/manhwa"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
)

type manhwaFixture struct{ calls int }

func (*manhwaFixture) Search(context.Context, string) ([]manhwa.Candidate, error) { return nil, nil }
func (*manhwaFixture) Detail(_ context.Context, id string) (manhwa.Snapshot, error) {
	return manhwa.Snapshot{Candidate: manhwa.Candidate{ID: id, Title: "Catalog title"}, FetchedAt: time.Now().UTC().Format(time.RFC3339Nano)}, nil
}

type partialReleaseFixture struct {
	manhwaFixture
	failedID string
}

func (f *partialReleaseFixture) Latest(_ context.Context, id, _ string) (*int, error) {
	if f.failedID == "" {
		f.failedID = id
		return nil, errors.New("synthetic release lookup failure")
	}
	chapter := 45
	return &chapter, nil
}

func TestManhwaReleaseCheckContinuesAfterIndividualFailure(t *testing.T) {
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	network, err := providers.NewNetworkPolicy(dir)
	if err != nil {
		t.Fatal(err)
	}
	fixture := &partialReleaseFixture{}
	m := NewManhwa(manhwa.NewService(store), NewLibrary(books.NewService(store), "test", dir, ""), fixture, network)
	for _, id := range []string{"123", "124"} {
		entry, err := m.Save(manhwa.Entry{Title: "Fixture " + id, Status: "caught-up", Chapter: 42})
		if err != nil {
			t.Fatal(err)
		}
		if _, err = m.LinkCatalog(entry.ID, id); err != nil {
			t.Fatal(err)
		}
		if _, err = m.FollowGroup(entry.ID, "456"); err != nil {
			t.Fatal(err)
		}
	}
	if err = m.CheckReleases(); err == nil {
		t.Fatal("individual failure was hidden")
	}
	items, err := m.List()
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range items {
		if entry.Catalog.ID == fixture.failedID {
			if entry.ReleaseCheck != nil {
				t.Fatal("failed lookup marked as checked")
			}
		} else if entry.ReleaseCheck == nil || entry.ReleaseCheck.Chapter == nil || *entry.ReleaseCheck.Chapter != 45 || entry.Chapter != 42 {
			t.Fatal("later eligible entry was not checked without affecting progress")
		}
	}
}
func (*manhwaFixture) Groups(context.Context, string) ([]manhwa.Source, error) {
	return []manhwa.Source{{ID: "456", Name: "Example group"}}, nil
}
func (f *manhwaFixture) Latest(context.Context, string, string) (*int, error) {
	f.calls++
	chapter := 45
	return &chapter, nil
}

func TestManhwaCatalogRefreshAndReleaseCheckPreserveLocalTracking(t *testing.T) {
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
	fixture := &manhwaFixture{}
	m := NewManhwa(manhwa.NewService(store), NewLibrary(books.NewService(store), "test", dir, ""), fixture, network)
	entry, err := m.Save(manhwa.Entry{Title: "Local title", Status: "caught-up", Chapter: 42, Notes: "Keep this"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = m.LinkCatalog(entry.ID, "123"); err != nil {
		t.Fatal(err)
	}
	if err = m.CheckReleases(); err != nil || fixture.calls != 0 {
		t.Fatalf("queried before selecting a group: %v", err)
	}
	if _, err = m.FollowGroup(entry.ID, "456"); err != nil {
		t.Fatal(err)
	}
	if err = network.SetLocalOnly(true); err != nil {
		t.Fatal(err)
	}
	if err = m.CheckReleases(); err != nil || fixture.calls != 0 {
		t.Fatalf("queried in local-only mode: %v", err)
	}
	if err = network.SetLocalOnly(false); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err = m.CheckReleases(); err != nil {
			t.Fatal(err)
		}
	}
	if fixture.calls != 1 {
		t.Fatalf("expected one check in six hours, got %d", fixture.calls)
	}
	got, err := m.RefreshCatalog(entry.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Title != entry.Title || got.Notes != entry.Notes || got.Chapter != 42 || got.Status != "caught-up" || got.ReleaseCheck == nil || got.ReleaseCheck.Chapter == nil || *got.ReleaseCheck.Chapter != 45 || got.TranslatedChapter != nil {
		t.Fatalf("check or refresh overwrote the reading state: %+v", got)
	}
	checked, err := time.Parse(time.RFC3339Nano, got.ReleaseCheck.CheckedAt)
	if err != nil || releaseDue(got, checked.Add(6*time.Hour-time.Second)) || !releaseDue(got, checked.Add(6*time.Hour)) {
		t.Fatal("wrong six-hour boundary")
	}
}
