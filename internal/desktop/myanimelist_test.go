package desktop

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
)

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
