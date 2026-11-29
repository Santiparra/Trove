package sqlite

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	"image/png"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/Santiparra/Trove/internal/backup"
	"github.com/Santiparra/Trove/internal/classification"
	"github.com/Santiparra/Trove/internal/manhwa"
)

func TestManhwaProgressAndBackupRoundTrip(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	service := manhwa.NewService(store)
	var imageData bytes.Buffer
	if err := png.Encode(&imageData, image.NewRGBA(image.Rect(0, 0, 2, 3))); err != nil {
		t.Fatal(err)
	}
	translated, original, rating := 41, 85, 8.25
	entry, err := service.Save(ctx, manhwa.Entry{Title: "Example", Chapter: 41, OriginalChapters: &original, TranslatedChapter: &translated, TranslationSource: "Example translation", StartedOn: "2026-01-01", Favorite: true, Rating: &rating, Cover: "data:image/png;base64," + base64.StdEncoding.EncodeToString(imageData.Bytes()), Classification: classification.Input{Genres: []string{" Fantasy ", "fantasy"}}})
	if err != nil || entry.TranslationLanguage != "en" || entry.Status != "to-read" || !reflect.DeepEqual(entry.Classification.Genres, []string{"Fantasy"}) {
		t.Fatalf("unexpected defaults: %+v, %v", entry, err)
	}
	if _, err = service.SetStatus(ctx, entry.ID, "caught-up"); err != nil {
		t.Fatal(err)
	}
	updated, err := service.SetChapter(ctx, entry.ID, 42)
	entry.Status, entry.Chapter = "caught-up", 42
	if err != nil || !reflect.DeepEqual(updated, entry) {
		t.Fatalf("chapter edit changed other fields: %+v, %v", updated, err)
	}
	if _, err = service.SetChapter(ctx, entry.ID, -1); err == nil {
		t.Fatal("negative chapter accepted")
	}
	invalid := entry
	invalid.Cover = "data:image/svg+xml;base64,PHN2Zz4="
	if _, err = service.Save(ctx, invalid); err == nil {
		t.Fatal("unsupported cover accepted")
	}
	if _, err = service.Save(ctx, manhwa.Entry{ID: "missing", Title: "Example", Status: "to-read"}); !errors.Is(err, manhwa.ErrNotFound) {
		t.Fatalf("unknown ID: %v", err)
	}
	nativePath := filepath.Join(dir, "native.sqlite")
	doc, err := store.Capture(ctx, nativePath, "manhwa-test", "2026-01-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	jsonPath := filepath.Join(dir, "library.json")
	if err = backup.WriteJSON(jsonPath, doc); err != nil {
		t.Fatal(err)
	}
	logical, err := backup.ReadJSON(jsonPath)
	if err != nil {
		t.Fatal(err)
	}
	native, err := store.ReadNative(ctx, nativePath)
	if err != nil {
		t.Fatal(err)
	}
	if native.ContentHash() != logical.ContentHash() || len(logical.Catalog.Manhwa) != 1 {
		t.Fatal("native and logical backups disagree")
	}
	prepared := filepath.Join(dir, "prepared.sqlite")
	if err = store.Prepare(ctx, logical, prepared); err != nil {
		t.Fatal(err)
	}
	if err = service.Delete(ctx, entry.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = store.Install(ctx, prepared); err != nil {
		t.Fatal(err)
	}
	items, err := service.List(ctx)
	if err != nil || !reflect.DeepEqual(items, []manhwa.Entry{entry}) {
		t.Fatalf("restore failed: %+v, %v", items, err)
	}
}
