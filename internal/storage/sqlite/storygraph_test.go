package sqlite

import (
	"context"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/Santiparra/Trove/internal/backup"
	"github.com/Santiparra/Trove/internal/storygraph"
)

func TestStoryGraphReviewSurvivesReopenAndBackup(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	path := filepath.Join(dir, "library.sqlite")
	store, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	review, err := storygraph.Parse(strings.NewReader("Title,Authors,Read Status\nExample,Author,read\n"), "export.csv")
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.ChangeStoryGraphReview(ctx, func(*storygraph.Review) (*storygraph.Review, error) { return &review, nil })
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.ChangeStoryGraphReview(ctx, func(current *storygraph.Review) (*storygraph.Review, error) {
		current.Rows[0].Destination = "both"
		current.NovelsPolicy = "replace"
		return current, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	store.Close()
	store, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	current, err := store.StoryGraphReview(ctx)
	if err != nil || current == nil || current.Rows[0].Destination != "both" || current.NovelsPolicy != "replace" {
		t.Fatalf("lost review: %+v, %v", current, err)
	}
	nativePath := filepath.Join(dir, "backup.sqlite")
	doc, err := store.Capture(ctx, nativePath, "review", "2026-12-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(doc.Catalog.Works) != 0 || len(doc.Catalog.Novels) != 0 || !reflect.DeepEqual(doc.Catalog.StoryGraph, current) {
		t.Fatal("review affected library contents or was lost")
	}
	jsonPath := filepath.Join(dir, "backup.json")
	if err := backup.WriteJSON(jsonPath, doc); err != nil {
		t.Fatal(err)
	}
	logical, err := backup.ReadJSON(jsonPath)
	if err != nil {
		t.Fatal(err)
	}
	native, err := store.ReadNative(ctx, nativePath)
	if err != nil || native.ContentHash() != logical.ContentHash() {
		t.Fatalf("backups disagree: %v", err)
	}
	prepared := filepath.Join(dir, "prepared.sqlite")
	if err := store.Prepare(ctx, logical, prepared); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Install(ctx, prepared); err != nil {
		t.Fatal(err)
	}
	got, err := store.StoryGraphReview(ctx)
	if err != nil || !reflect.DeepEqual(got, current) {
		t.Fatalf("restore lost review: %v", err)
	}
}
