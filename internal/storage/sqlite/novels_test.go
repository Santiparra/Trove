package sqlite

import (
	"context"
	"errors"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/backup"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
)

func TestGetNovelOnlyReadsRequestedRecord(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	completed := 2
	n, err := novels.NewService(s).Save(ctx, novels.Input{Title: "Selected", Status: "up-next", Completed: &completed})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.ExecContext(ctx, "INSERT INTO novels(id,data_json) VALUES(?,?)", "unrelated", `{"id":"inconsistent"}`); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetNovel(ctx, n.ID)
	if err != nil || !reflect.DeepEqual(got, n) {
		t.Fatalf("requested novel or volumes not loaded: %v", err)
	}
	if _, err := s.GetNovel(ctx, "missing"); !errors.Is(err, novels.ErrNotFound) {
		t.Fatalf("missing novel: %v", err)
	}
}

func TestNovelAndVolumesRoundTripAcrossNativeAndJSONBackups(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	s, err := Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	service := novels.NewService(s)
	completed := 7
	n, err := service.Save(ctx, novels.Input{Title: "Novela sintética", Status: "up-next", Completed: &completed, Notes: "Nota de novela", Favorite: true})
	if err != nil {
		t.Fatal(err)
	}
	v := n.Volumes[1]
	n, err = service.SaveVolume(ctx, n.ID, novels.VolumeInput{ID: v.ID, Number: 2, Notes: "Nota propia", Owned: true, Identifier: "9780547928227", StartedOn: "2020-01-01", FinishedOn: "2020-01-03"})
	if err != nil {
		t.Fatal(err)
	}
	native := filepath.Join(dir, "native.sqlite")
	doc, err := s.Capture(ctx, native, "novel-backup", time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		t.Fatal(err)
	}
	logical := filepath.Join(dir, "logical.json")
	if err = backup.WriteJSON(logical, doc); err != nil {
		t.Fatal(err)
	}
	fromJSON, err := backup.ReadJSON(logical)
	if err != nil {
		t.Fatal(err)
	}
	fromNative, err := s.ReadNative(ctx, native)
	if err != nil {
		t.Fatal(err)
	}
	for index, source := range []backup.Document{fromJSON, fromNative} {
		if source.ContentHash() != doc.ContentHash() {
			t.Fatal("hash de novelas divergente")
		}
		target, err := Open(filepath.Join(t.TempDir(), "target.sqlite"))
		if err != nil {
			t.Fatal(err)
		}
		prepared := filepath.Join(t.TempDir(), "prepared.sqlite")
		if err = target.Prepare(ctx, source, prepared); err != nil {
			target.Close()
			t.Fatal(err)
		}
		if _, err = target.Install(ctx, prepared); err != nil {
			target.Close()
			t.Fatal(err)
		}
		got, err := target.GetNovel(ctx, n.ID)
		target.Close()
		if err != nil || !reflect.DeepEqual(got, n) {
			t.Fatalf("representación %d perdió identidades o historial: %v", index, err)
		}
	}
	damaged := fromJSON
	damaged.Catalog.Novels = append([]novels.Novel(nil), fromJSON.Catalog.Novels...)
	damaged.Catalog.Novels[0].Volumes = nil
	if err := damaged.Validate(); err == nil {
		t.Fatal("aceptó colección de volúmenes omitida")
	}

	legacy := fromJSON
	legacy.Version = 12
	legacyPath := filepath.Join(dir, "legacy.sqlite")
	if err := s.Prepare(ctx, legacy, legacyPath); err != nil {
		t.Fatalf("could not restore a version 12 backup: %v", err)
	}
	before := n
	n, err = service.ChangeStatus(ctx, n.ID, novels.StatusCaughtUp)
	if err != nil || n.Status != novels.StatusCaughtUp || !reflect.DeepEqual(n.Volumes, before.Volumes) || !reflect.DeepEqual(n.Completed, before.Completed) {
		t.Fatalf("caught-up status changed reading data: %+v, %v", n, err)
	}
	filtered, err := service.List(ctx, "", novels.StatusCaughtUp)
	if err != nil || len(filtered) != 1 || filtered[0].ID != n.ID {
		t.Fatalf("caught-up list: %+v, %v", filtered, err)
	}
	caughtUpPath := filepath.Join(dir, "caught-up.sqlite")
	caughtUp, err := s.Capture(ctx, caughtUpPath, "caught-up-fixture", "2026-01-02T00:00:00Z")
	if err != nil || caughtUp.Version != backup.Version || caughtUp.Catalog.Novels[0].Status != novels.StatusCaughtUp {
		t.Fatalf("caught-up backup: %+v, %v", caughtUp, err)
	}
	caughtUpJSON := filepath.Join(dir, "caught-up.json")
	if err = backup.WriteJSON(caughtUpJSON, caughtUp); err != nil {
		t.Fatal(err)
	}
	logicalCaughtUp, err := backup.ReadJSON(caughtUpJSON)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Prepare(ctx, logicalCaughtUp, filepath.Join(dir, "caught-up-restored.sqlite")); err != nil {
		t.Fatal(err)
	}
}

func TestNovelOnlyBackupPreviewIsNotReportedAsEmpty(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	s, err := Open(filepath.Join(dir, "profile", "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	n, err := novels.NewService(s).Save(ctx, novels.Input{Title: "Cantidad desconocida", Status: "read"})
	if err != nil {
		t.Fatal(err)
	}
	m := backup.New(s, filepath.Join(dir, "profile"), "test")
	defer m.Close()
	state, err := m.Configure(ctx, filepath.Join(dir, "backups"))
	if err != nil {
		t.Fatal(err)
	}
	preview, err := m.PreviewGeneration(ctx, state.Generation)
	if err != nil || preview.Works != 1 || preview.Editions != 0 || preview.Cycles != 0 {
		t.Fatalf("vista previa vacía incorrecta: %+v %v", preview, err)
	}
	if _, err = m.ConfirmRestore(ctx, preview.Token); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetNovel(ctx, n.ID)
	if err != nil || got.Completed != nil || got.Total != nil || len(got.Volumes) != 0 {
		t.Fatal("restauración inventó datos")
	}
}

func TestNovelCatalogSnapshotsRoundTripAndKeepSourceIdentity(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	s, err := Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	series := novelcatalog.Series{ID: "10", Title: "Novel", Language: "en", Format: "print", FetchedAt: "2026-01-01T00:00:00Z", Books: []novelcatalog.BookRef{{ID: "20", Number: 1, Order: 1, Title: "First volume"}}}
	pub := novelcatalog.Publication{SeriesID: "10", BookID: "20", ReleaseID: "30", Number: 1, Order: 1, Title: "First volume", Language: "en", ReleaseFormat: "print", Format: "other", ISBN: "9780547928227", CoverURL: "https://images.ranobedb.org/cover.jpg", Description: "Cached synopsis", Evidence: "ranobedb-main", FetchedAt: "2026-01-01T00:00:00Z", Sources: map[string]novelcatalog.Source{"description": {Provider: novelcatalog.RanobeDB, Entity: "book", ID: "20", FetchedAt: "2026-01-01T00:00:00Z"}}}
	zero := 0
	created, err := novels.NewService(s).AddCatalog(ctx, series, pub, "to-read", &zero)
	if err != nil {
		t.Fatal(err)
	}
	native := filepath.Join(dir, "backup.sqlite")
	doc, err := s.Capture(ctx, native, "novel-catalog", time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		t.Fatal(err)
	}
	logical := filepath.Join(dir, "backup.json")
	if err = backup.WriteJSON(logical, doc); err != nil {
		t.Fatal(err)
	}
	fromJSON, err := backup.ReadJSON(logical)
	if err != nil {
		t.Fatal(err)
	}
	fromSQLite, err := s.ReadNative(ctx, native)
	if err != nil {
		t.Fatal(err)
	}
	for _, source := range []backup.Document{fromJSON, fromSQLite} {
		prepared := filepath.Join(t.TempDir(), "prepared.sqlite")
		if err = s.Prepare(ctx, source, prepared); err != nil {
			t.Fatal(err)
		}
		if _, err = s.Install(ctx, prepared); err != nil {
			t.Fatal(err)
		}
		n, err := s.GetNovel(ctx, created.Novel.ID)
		if err != nil || n.Catalog.ID != "10" || n.Volumes[0].Catalog.ReleaseID != "30" || n.Volumes[0].Catalog.CoverURL != pub.CoverURL || n.Volumes[0].Catalog.Description != pub.Description || *n.Completed != 0 {
			t.Fatal("restauración perdió vínculo, metadata o progreso")
		}
	}
}
