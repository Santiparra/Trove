package desktop

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type blockedMALLookup struct {
	*sqlite.Store
	started, release chan struct{}
}

func (s blockedMALLookup) MALReceipt(ctx context.Context, medium, id string) (string, error) {
	close(s.started)
	select {
	case <-s.release:
		return s.Store.MALReceipt(ctx, medium, id)
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

func TestMALWorkerDoesNotOverwriteManualDecision(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	_, err = store.ChangeMALReview(ctx, func(*mal.Review) (*mal.Review, error) {
		return &mal.Review{ID: "fixture", FileName: "synthetic.xml", Queue: "running", MangaPolicy: "add", NovelsPolicy: "add", Rows: []mal.ReviewRow{
			{Row: mal.Row{Number: 1, MALID: "42", Title: "Synthetic", Status: "to-read"}, Destination: "both"},
		}}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	blocked := blockedMALLookup{store, make(chan struct{}), make(chan struct{})}
	service := NewMyAnimeList(blocked, NewLibrary(books.NewService(store), "test", dir, ""), nil, nil, nil, nil)
	done := make(chan struct{})
	go func() { defer close(done); service.processNext(ctx) }()
	defer func() { cancel(); <-done }()
	select {
	case <-blocked.started:
	case <-ctx.Done():
		t.Fatal("lookup did not start")
	}
	if _, err := service.Decide("fixture", 1, mal.Manga, storygraph.Target{Kind: "manual", Title: "Confirmed locally"}); err != nil {
		t.Fatal(err)
	}
	close(blocked.release)
	select {
	case <-done:
	case <-ctx.Done():
		t.Fatal("lookup did not finish")
	}
	r, err := service.Current()
	if err != nil {
		t.Fatal(err)
	}
	match := r.Rows[0].Matches[mal.Manga]
	if match.State != "ready" || match.Target == nil || match.Target.Title != "Confirmed locally" || r.Rows[0].Matches[mal.Novels].State != "" {
		t.Fatalf("late lookup changed a manual decision or another destination: %+v", r.Rows[0].Matches)
	}
}

func TestMALWorkerResumesSavedQueue(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	dir := t.TempDir()
	path := filepath.Join(dir, "library.sqlite")
	store, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.ChangeMALReview(ctx, func(*mal.Review) (*mal.Review, error) {
		return &mal.Review{ID: "fixture", FileName: "synthetic.xml", Queue: "running", MangaPolicy: "add", NovelsPolicy: "add", Rows: []mal.ReviewRow{
			{Row: mal.Row{Number: 1, MALID: "42", Title: "Synthetic", Status: "to-read"}, Destination: mal.Manga},
		}}, nil
	})
	closeErr := store.Close()
	if err != nil || closeErr != nil {
		t.Fatalf("persist fixture: %v, %v", err, closeErr)
	}
	store, err = sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	service := NewMyAnimeList(store, NewLibrary(books.NewService(store), "test", dir, ""), nil, nil, nil, nil)
	done := StartMyAnimeListWorker(ctx, service)
	defer func() { cancel(); <-done }()
	ticker := time.NewTicker(25 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			t.Fatal("saved queue did not resume")
		case <-ticker.C:
		}
		r, err := service.Current()
		if err != nil {
			t.Fatal(err)
		}
		if r.Rows[0].Matches[mal.Manga].State == "review" {
			break
		}
	}
	if _, err = service.SetQueue("fixture", "paused"); err != nil {
		t.Fatal(err)
	}
	r, err := service.Current()
	if err != nil || r.Queue != "paused" {
		t.Fatalf("pause was not persisted: %v", err)
	}
	if items, err := store.ListManga(ctx); err != nil || len(items) != 0 {
		t.Fatalf("matching wrote to the library: %v", err)
	}
}
