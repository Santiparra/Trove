package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	cat "github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
	"github.com/Santiparra/Trove/internal/storygraph"
)

func TestStoryGraphManualBatchPreservesExistingMatches(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	review, err := storygraph.Parse(strings.NewReader("Title,Authors,Read Status\nPending,Author,read\nAlready linked,Author,read\n"), "sample.csv")
	if err != nil {
		t.Fatal(err)
	}
	first, second := &review.Rows[0], &review.Rows[1]
	first.Destination, second.Destination = "both", "books"
	first.Matches = map[string]storygraph.Match{"light-novels": {State: "discarded"}}
	second.Matches = map[string]storygraph.Match{"books": ready(storygraph.Target{Kind: "local", ID: "fixture"})}
	if _, err = store.ChangeStoryGraphReview(ctx, func(*storygraph.Review) (*storygraph.Review, error) { return &review, nil }); err != nil {
		t.Fatal(err)
	}
	s := NewStoryGraph(store, NewLibrary(books.NewService(store), "test", dir, ""), nil)
	if _, err := s.DecideManualBatch(review.ID, "books", []StoryManualChoice{{Number: first.Number}, {Number: second.Number}}); !errors.Is(err, staleStoryTarget) {
		t.Fatalf("expected stale target, got %v", err)
	}
	current, err := s.Current()
	if err != nil || current.Rows[0].Matches["books"].State != "" {
		t.Fatalf("stale batch partially applied: %v", err)
	}
	current, err = s.DecideManualBatch(review.ID, "books", []StoryManualChoice{{Number: first.Number}})
	if err != nil {
		t.Fatal(err)
	}
	if target := current.Rows[0].Matches["books"].Target; target == nil || target.Kind != "manual" || target.Title != "Pending" {
		t.Fatalf("unexpected manual target: %+v", target)
	}
	if current.Rows[0].Matches["light-novels"].State != "discarded" || current.Rows[1].Matches["books"].Target.ID != "fixture" {
		t.Fatal("batch changed other matches")
	}
	items, err := books.NewService(store).List(ctx, "")
	if err != nil || len(items) != 0 {
		t.Fatalf("matching changed the library: %v", err)
	}
}

func TestStoryGraphRebuildInvalidatesMetadataWorkEvenWhenIDsSurvive(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	service := books.NewService(store)
	library := NewLibrary(service, "test", dir, "")
	remote := &catalogRemote{}
	adapter := NewCatalog(cat.New(remote, nil), nil, nil, library, nil)
	snapshot, err := adapter.service.Resolve(ctx, "20")
	if err != nil {
		t.Fatal(err)
	}
	created, err := service.AddCatalog(ctx, snapshot, "", "to-read")
	if err != nil {
		t.Fatal(err)
	}
	book := created.Book
	review, err := storygraph.Parse(strings.NewReader("Title,Authors,Read Status\nExample,Author,read\n"), "sample.csv")
	if err != nil {
		t.Fatal(err)
	}
	review.BooksPolicy = "replace"
	review.Rows[0].Destination = "books"
	review.Rows[0].Matches = map[string]storygraph.Match{"books": {State: "ready", Target: &storygraph.Target{Kind: "local", ID: book.ID}}}
	if _, err = store.ChangeStoryGraphReview(ctx, func(*storygraph.Review) (*storygraph.Review, error) { return &review, nil }); err != nil {
		t.Fatal(err)
	}
	s := NewStoryGraph(store, library, nil)
	impact, err := s.InspectImpact(review.ID, "books")
	if err != nil || !impact.Allowed {
		t.Fatalf("invalid replacement impact: %+v, %v", impact, err)
	}
	oldEpoch := library.dataEpoch
	if _, err = s.Apply(review.ID, "books", impact.Token); err != nil {
		t.Fatal(err)
	}
	current, err := service.Get(ctx, book.ID)
	if err != nil || current.Edition.Catalog == nil || current.Edition.ID != book.Edition.ID {
		t.Fatalf("the test requires a preserved link: %v", err)
	}
	if _, err = adapter.refresh(ctx, book.ID, &oldEpoch); !errors.Is(err, errRefreshInterrupted) {
		t.Fatalf("queued work accepted an obsolete library: %v", err)
	}
	applied, err := s.Current()
	if err != nil || applied == nil || !applied.Applied {
		t.Fatalf("successful apply should persist the completed action: %v", err)
	}
	if err = s.CloseReview(review.ID); err != nil {
		t.Fatal(err)
	}
	if draft, err := s.Current(); err != nil || draft != nil {
		t.Fatalf("draft still present: %v", err)
	}
	if _, err := service.Get(ctx, book.ID); err != nil {
		t.Fatalf("closing review changed the applied library: %v", err)
	}
}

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
