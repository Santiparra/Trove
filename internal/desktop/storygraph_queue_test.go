package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
	"github.com/Santiparra/Trove/internal/storygraph"
)

func TestStoryGraphResumesSavedQueueWithoutChangingLibrary(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	path := filepath.Join(dir, "library.sqlite")
	store, err := sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	review, err := storygraph.Parse(strings.NewReader("Title,Authors,Read Status,ISBN/UID\nExample,Author,read,9780140328721\n"), "sample.csv")
	if err != nil {
		t.Fatal(err)
	}
	book, err := books.NewService(store).Save(ctx, books.Input{Title: "Local title", Identifier: "9780140328721", Status: "to-read"})
	if err != nil {
		t.Fatal(err)
	}
	review.Rows[0].Destination = "both"
	review.Queue = "running"
	_, err = store.ChangeStoryGraphReview(ctx, func(*storygraph.Review) (*storygraph.Review, error) { return &review, nil })
	if err != nil {
		t.Fatal(err)
	}
	store.Close()
	store, err = sqlite.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	network, err := providers.NewNetworkPolicy(dir)
	if err != nil {
		t.Fatal(err)
	}
	if err = network.SetLocalOnly(true); err != nil {
		t.Fatal(err)
	}
	service := books.NewService(store)
	library := NewLibrary(service, "test", dir, "")
	s := NewStoryGraph(store, library, nil)
	worker, cancel := context.WithCancel(ctx)
	done := StartStoryGraphWorker(worker, s, nil, nil, novels.NewService(store), network)
	defer func() { cancel(); <-done }()
	deadline := time.Now().Add(5 * time.Second)
	for {
		current, err := s.Current()
		if err != nil {
			t.Fatal(err)
		}
		row := current.Rows[0]
		if row.Matches["light-novels"].State == "waiting" {
			match := row.Matches["books"]
			if match.State != "ready" || match.Target == nil || match.Target.ID != book.ID {
				t.Fatalf("lost local match: %+v", match)
			}
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("worker did not resume")
		}
		time.Sleep(30 * time.Millisecond)
	}
	items, err := service.List(ctx, "")
	if err != nil || len(items) != 1 || items[0].Cycle.Status != "to-read" {
		t.Fatalf("queue modified library: %+v, %v", items, err)
	}
	if _, err = s.SetQueue(review.ID, "paused"); err != nil {
		t.Fatal(err)
	}
	if err = s.finishStoryTarget(ctx, library.dataEpoch, review.ID, review.Rows[0], "books", needsReview("stale")); !errors.Is(err, staleStoryTarget) {
		t.Fatalf("paused queue accepted result: %v", err)
	}
}
