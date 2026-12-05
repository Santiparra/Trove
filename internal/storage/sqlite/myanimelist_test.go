package sqlite

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/Santiparra/Trove/internal/backup"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/storygraph"
)

func TestMALPartialImportAndCrossImporterRevalidation(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	s, err := Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	seven := 7
	r := &mal.Review{ID: "mal-review", FileName: "synthetic.xml", MangaPolicy: "add", NovelsPolicy: "update", Queue: "paused", Rows: []mal.ReviewRow{
		{Row: mal.Row{Number: 1, MALID: "42", Title: "Synthetic novel", Status: "paused", VolumesRead: &seven}, Destination: mal.Novels, Matches: map[string]storygraph.Match{mal.Novels: {State: "ready", Target: &storygraph.Target{Kind: "manual"}}}},
		{Row: mal.Row{Number: 2, MALID: "43", Title: "Pending", Status: "to-read"}, Destination: mal.Novels},
	}}
	save := func() {
		t.Helper()
		if _, err := s.ChangeMALReview(ctx, func(*mal.Review) (*mal.Review, error) { return r, nil }); err != nil {
			t.Fatal(err)
		}
	}
	inspect := func() storygraph.Impact {
		t.Helper()
		out, err := s.MALApplication(ctx, r.ID, mal.Novels, "")
		if err != nil {
			t.Fatal(err)
		}
		return out.Impact
	}
	apply := func(i storygraph.Impact) storygraph.Applied {
		t.Helper()
		out, err := s.MALApplication(ctx, r.ID, mal.Novels, i.Token)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	save()
	i := inspect()
	if !i.Allowed || i.Added != 1 || i.Pending != 1 {
		t.Fatalf("unexpected partial impact: %+v", i)
	}
	apply(i)
	localID := r.Rows[0].Row.LocalID(mal.Novels)
	if id, err := s.MALReceipt(ctx, mal.Novels, "42"); err != nil || id != localID {
		t.Fatalf("missing receipt: %q, %v", id, err)
	}
	if i := inspect(); i.Kept != 1 || i.Added != 0 {
		t.Fatalf("reimport duplicates: %+v", i)
	}
	r.Rows[0].Comments = "Updated MAL comment"
	save()
	stale := inspect()
	if !stale.Allowed || stale.Updated != 1 {
		t.Fatalf("expected an applicable update: %+v", stale)
	}
	sg := saveImportReview(t, s, "Title,Authors,Read Status,Review\nSynthetic volume,Synthetic author,read,StoryGraph edit\n", func(review *storygraph.Review) {
		review.NovelsPolicy = "update"
		review.Rows[0].Destination = mal.Novels
		setImportTarget(&review.Rows[0], mal.Novels, storygraph.Target{Kind: "local", ID: localID, Volume: 1})
	})
	applyImport(t, s, sg, inspectImport(t, s, sg, mal.Novels))
	if _, err := s.MALApplication(ctx, r.ID, mal.Novels, stale.Token); err == nil {
		t.Fatal("accepted impact from before StoryGraph changed the novel")
	}
	if fresh := inspect(); !fresh.Allowed || fresh.Token == stale.Token {
		t.Fatal("fresh review should allow the updated plan")
	} else {
		apply(fresh)
	}
	doc, err := s.Capture(ctx, filepath.Join(dir, "native.sqlite"), "synthetic", "2026-01-01T00:00:00Z")
	if err != nil || doc.Catalog.MyAnimeList == nil || doc.Catalog.StoryGraph == nil || len(doc.Catalog.MyAnimeListReceipts) != 1 {
		t.Fatalf("backup lost import state: %v", err)
	}
	jsonPath := filepath.Join(dir, "backup.json")
	if err := backup.WriteJSON(jsonPath, doc); err != nil {
		t.Fatal(err)
	}
	logical, err := backup.ReadJSON(jsonPath)
	if err != nil {
		t.Fatal(err)
	}
	prepared := filepath.Join(dir, "restored.sqlite")
	if err := s.Prepare(ctx, logical, prepared); err != nil {
		t.Fatal(err)
	}
	restored, err := Open(prepared)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	recovered, err := restored.MALReview(ctx)
	if err != nil || recovered == nil || !recovered.Applied || recovered.Queue != "paused" || recovered.Rows[1].Matches != nil {
		t.Fatalf("did not recover the partial review: %v", err)
	}
	if id, err := restored.MALReceipt(ctx, mal.Novels, "42"); err != nil || id != localID {
		t.Fatalf("did not recover identity: %v", err)
	}
	r.NovelsPolicy = "replace"
	save()
	if inspect().Allowed {
		t.Fatal("rebuild allowed with a pending row")
	}
	r.Rows[1].Matches = map[string]storygraph.Match{mal.Novels: {State: "discarded"}}
	save()
	if result := apply(inspect()); result.BackupPath == "" {
		t.Fatal("rebuild did not create a safety copy")
	}
}
