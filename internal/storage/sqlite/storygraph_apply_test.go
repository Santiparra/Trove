package sqlite

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/storygraph"
)

func saveImportReview(t *testing.T, s *Store, csv string, setup func(*storygraph.Review)) *storygraph.Review {
	t.Helper()
	r, err := storygraph.Parse(strings.NewReader(csv), "synthetic.csv")
	if err != nil {
		t.Fatal(err)
	}
	setup(&r)
	if _, err = s.ChangeStoryGraphReview(context.Background(), func(*storygraph.Review) (*storygraph.Review, error) { return &r, nil }); err != nil {
		t.Fatal(err)
	}
	return &r
}

func setImportTarget(r *storygraph.Row, medium string, t storygraph.Target) {
	if r.Matches == nil {
		r.Matches = map[string]storygraph.Match{}
	}
	r.Matches[medium] = storygraph.Match{State: "ready", Target: &t}
}

func inspectImport(t *testing.T, s *Store, r *storygraph.Review, medium string) storygraph.Impact {
	t.Helper()
	p, err := s.StoryGraphApplication(context.Background(), r.ID, medium, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	return p.Impact
}

func applyImport(t *testing.T, s *Store, r *storygraph.Review, i storygraph.Impact) storygraph.Applied {
	t.Helper()
	p, err := s.StoryGraphApplication(context.Background(), r.ID, i.Medium, i.Token, nil)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func TestStoryGraphRecoversConsecutiveNovelProgressWithoutFillingGaps(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	r := saveImportReview(t, s, "Title,Authors,Read Status\nThird,A,read\nFirst,A,read\n", func(r *storygraph.Review) {
		for i, number := range []int{3, 1} {
			r.Rows[i].Destination = "light-novels"
			setImportTarget(&r.Rows[i], "light-novels", storygraph.Target{Kind: "manual", Title: "Synthetic series", Volume: number})
		}
	})
	applyImport(t, s, r, inspectImport(t, s, r, "light-novels"))
	items, err := s.ListNovels(ctx, "")
	if err != nil || len(items) != 1 {
		t.Fatalf("imported series: %+v, %v", items, err)
	}
	n := items[0]
	if n.Completed == nil || *n.Completed != 1 || n.Total != nil || n.Status != "to-read" || len(n.Volumes) != 2 || n.Volumes[1].Number != 3 || n.Volumes[1].Cycle.Status != "read" {
		t.Fatalf("incorrect imported progress: %+v", n)
	}
	// Model an older import whose completed counter was never saved.
	n.Completed = nil
	if _, err := s.SaveNovel(ctx, n); err != nil {
		t.Fatal(err)
	}
	service := novels.NewService(s)
	recovered, err := service.Get(ctx, n.ID)
	if err != nil || recovered.Completed == nil || *recovered.Completed != 1 {
		t.Fatalf("legacy progress not recovered: %+v, %v", recovered, err)
	}
	filled, err := service.FillReadingGaps(ctx, n.ID, 3)
	if err != nil || filled.Completed == nil || *filled.Completed != 3 || len(filled.Volumes) != 3 {
		t.Fatalf("gap not filled: %+v, %v", filled, err)
	}
	if added := filled.Volumes[1]; added.Number != 2 || added.Cycle.Status != "read" || added.Cycle.StartedOn != "" || added.Cycle.FinishedOn != "" || filled.Volumes[2].Cycle.ID != n.Volumes[1].Cycle.ID {
		t.Fatalf("existing or unknown history altered: %+v", filled.Volumes)
	}
}

func TestStoryGraphPartialImportAndReimportAcrossBackup(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	s, err := Open(filepath.Join(dir, "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	service := books.NewService(s)
	book, err := service.Save(ctx, books.Input{Title: "Local title", Notes: "Keep my note", Status: "to-read", Owned: true})
	if err != nil {
		t.Fatal(err)
	}
	const csv = "Title,Authors,Read Status,Dates Read,Star Rating,Review,Tags,Owned?,Read Count\nExport title,A,read,2020-01-01; 2021-02-03,4,First note,Fantasy,No,9\nUnresolved,B,to-read,,,,,,\n"
	setup := func(r *storygraph.Review) {
		r.BooksPolicy, r.NovelsPolicy = "update", "update"
		r.Rows[0].Destination = "both"
		r.Rows[1].Destination = "books"
		setImportTarget(&r.Rows[0], "books", storygraph.Target{Kind: "local", ID: book.ID})
		setImportTarget(&r.Rows[0], "light-novels", storygraph.Target{Kind: "manual", Title: "Local novel", Volume: 2})
	}
	r := saveImportReview(t, s, csv, setup)
	impact := inspectImport(t, s, r, "books")
	if !impact.Allowed || impact.Pending != 1 || impact.Updated != 1 || len(impact.Rows[0].Changes) < 3 || impact.Rows[0].Detail == "" {
		t.Fatalf("unexpected impact: %+v", impact)
	}
	if err = s.UpdateNotes(ctx, book.ID, "Keep my note (edited)"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.StoryGraphApplication(ctx, r.ID, "books", impact.Token, nil); err == nil {
		t.Fatal("applied stale impact")
	}
	applyImport(t, s, r, inspectImport(t, s, r, "books"))
	applyImport(t, s, r, inspectImport(t, s, r, "light-novels"))
	assert := func(s *Store, note string) {
		t.Helper()
		items, err := books.NewService(s).List(ctx, "")
		if err != nil || len(items) != 1 {
			t.Fatalf("unexpected books: %v, %v", len(items), err)
		}
		b, err := s.Get(ctx, book.ID)
		if err != nil || b.Title != "Local title" || b.Cycle.Status != "read" || b.Cycle.FinishedOn != "2021-02-03" || b.Cycle.Rating == nil || *b.Cycle.Rating != 8 || b.Edition.Owned || len(b.History) != 1 || b.History[0].FinishedOn != "2020-01-01" || !strings.Contains(b.Notes, "Keep my note (edited)") || !strings.Contains(b.Notes, note) || strings.Count(b.Notes, "[/StoryGraph") != 1 {
			t.Fatalf("unexpected imported book: %+v (%v)", b, err)
		}
		ns, err := novels.NewService(s).List(ctx, "", "")
		if err != nil || len(ns) != 1 || ns[0].Status == "read" || len(ns[0].Volumes) != 1 || ns[0].Volumes[0].Number != 2 || ns[0].Volumes[0].Cycle.Status != "read" || len(ns[0].Volumes[0].History) != 1 {
			t.Fatalf("unexpected novels: %+v (%v)", ns, err)
		}
	}
	assert(s, "First note")
	doc, err := s.Capture(ctx, filepath.Join(dir, "backup.sqlite"), "synthetic", time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		t.Fatal(err)
	}
	if len(doc.Catalog.StoryGraphReceipts) != 2 {
		t.Fatal("both media must preserve provenance")
	}
	path := filepath.Join(dir, "restored.sqlite")
	if err = s.Prepare(ctx, doc, path); err != nil {
		t.Fatal(err)
	}
	restored, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	// A newly opened/reordered CSV can use a different row number and a manual
	// target; the saved source identity still locates the same local entry.
	newSetup := func(r *storygraph.Review) {
		setup(r)
		setImportTarget(&r.Rows[0], "books", storygraph.Target{Kind: "manual", Title: "Export title"})
	}
	r = saveImportReview(t, restored, csv, newSetup)
	for _, medium := range []string{"books", "light-novels"} {
		p := inspectImport(t, restored, r, medium)
		if p.Allowed || p.Added != 0 || p.Updated != 0 || p.Kept != 1 {
			t.Fatalf("same CSV should be a no-op: %+v", p)
		}
	}
	r = saveImportReview(t, restored, strings.Replace(csv, "First note", "Updated note", 1), newSetup)
	applyImport(t, restored, r, inspectImport(t, restored, r, "books"))
	assert(restored, "Updated note")
}

func TestStoryGraphReconstructionRequiresEveryTargetAndKeepsSafetyCopy(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	old, err := books.NewService(s).Save(ctx, books.Input{Title: "Only in previous library", Status: "to-read"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = novels.NewService(s).Save(ctx, novels.Input{Title: "Other destination", Status: "to-read"})
	if err != nil {
		t.Fatal(err)
	}
	r := saveImportReview(t, s, "Title,Authors,Read Status\nNew book,A,to-read\nSuspect,B,read\n", func(r *storygraph.Review) {
		r.BooksPolicy = "replace"
		r.Rows[0].Destination, r.Rows[1].Destination = "books", "both"
		setImportTarget(&r.Rows[0], "books", storygraph.Target{Kind: "manual"})
	})
	p := inspectImport(t, s, r, "books")
	if p.Allowed || p.Pending != 1 || p.Removed != 1 {
		t.Fatalf("unsafe impact: %+v", p)
	}
	if _, err = s.StoryGraphApplication(ctx, r.ID, "books", p.Token, nil); err == nil {
		t.Fatal("reconstructed unresolved library")
	}
	if _, err = s.Get(ctx, old.ID); err != nil {
		t.Fatal(err)
	}
	_, err = s.ChangeStoryGraphReview(ctx, func(r *storygraph.Review) (*storygraph.Review, error) {
		r.Rows[1].Matches = map[string]storygraph.Match{"books": {State: "discarded"}}
		return r, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	p = inspectImport(t, s, r, "books")
	if !p.Allowed || p.Discarded != 1 || p.Added != 1 {
		t.Fatalf("expected valid replacement: %+v", p)
	}
	if _, err = s.db.Exec(`CREATE TRIGGER test_reject_import BEFORE INSERT ON storygraph_receipts BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err = s.StoryGraphApplication(ctx, r.ID, "books", p.Token, nil); err == nil {
		t.Fatal("expected import write failure")
	}
	if _, err = s.Get(ctx, old.ID); err != nil {
		t.Fatalf("failed reconstruction did not roll back: %v", err)
	}
	if _, err = s.db.Exec(`DROP TRIGGER test_reject_import`); err != nil {
		t.Fatal(err)
	}
	result := applyImport(t, s, r, p)
	backup, err := s.ReadNative(ctx, result.BackupPath)
	if err != nil || len(backup.Catalog.Works) != 1 || backup.Catalog.Works[0].ID != old.ID {
		t.Fatalf("invalid safety copy: %v", err)
	}
	items, err := books.NewService(s).List(ctx, "")
	if err != nil || len(items) != 1 || items[0].Title != "New book" {
		t.Fatalf("unexpected books: %+v, %v", items, err)
	}
	ns, err := novels.NewService(s).List(ctx, "", "")
	if err != nil || len(ns) != 1 || ns[0].Title != "Other destination" {
		t.Fatalf("unexpected novels: %+v, %v", ns, err)
	}
}

func TestStoryGraphReimportUsesConfirmedHardcoverEdition(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	service := books.NewService(s)
	previous, err := service.Save(ctx, books.Input{Title: "Previous destination", Status: "to-read"})
	if err != nil {
		t.Fatal(err)
	}
	selected, err := service.AddCatalog(ctx, selectedSnapshot(), "", "to-read")
	if err != nil {
		t.Fatal(err)
	}
	const csv = "Title,Authors,Read Status,Star Rating\nExample,A,read,4\n"
	setup := func(tgt storygraph.Target) *storygraph.Review {
		return saveImportReview(t, s, csv, func(r *storygraph.Review) {
			r.BooksPolicy = "update"
			r.Rows[0].Destination = "books"
			setImportTarget(&r.Rows[0], "books", tgt)
		})
	}
	r := setup(storygraph.Target{Kind: "local", ID: previous.ID})
	applyImport(t, s, r, inspectImport(t, s, r, "books"))
	_, err = service.SaveReading(ctx, previous.ID, books.ReadingInput{ID: previous.Cycle.ID, Status: "to-read"})
	if err != nil {
		t.Fatal(err)
	}
	r = setup(storygraph.Target{Kind: "hardcover", ID: selected.Book.Edition.Catalog.Edition.ID})
	applyImport(t, s, r, inspectImport(t, s, r, "books"))
	first, err := s.Get(ctx, previous.ID)
	if err != nil || first.Cycle.Status != "to-read" {
		t.Fatalf("modified previous destination: %v, %v", first.Cycle.Status, err)
	}
	second, err := s.Get(ctx, selected.Book.ID)
	if err != nil || second.Cycle.Status != "read" || second.Cycle.Rating == nil || *second.Cycle.Rating != 8 {
		t.Fatalf("selected destination was not updated: %+v, %v", second.Cycle, err)
	}
}

func TestStoryGraphReadingReviewAndHistoricalRatingImpact(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	service := books.NewService(s)
	b, err := service.Save(ctx, books.Input{Title: "Example", Status: "read"})
	if err != nil {
		t.Fatal(err)
	}
	r := saveImportReview(t, s, "Title,Authors,Read Status,Last Date Read,Star Rating\nExample,A,read,2021-02-03,4\n", func(r *storygraph.Review) {
		r.BooksPolicy = "update"
		r.Rows[0].Destination = "books"
		setImportTarget(&r.Rows[0], "books", storygraph.Target{Kind: "local", ID: b.ID})
	})
	i := inspectImport(t, s, r, "books")
	if i.Allowed || i.Pending != 1 || !strings.Contains(i.Rows[0].Detail, "sin fecha") {
		t.Fatalf("ambiguous reading must stay pending: %+v", i)
	}
	_, err = service.SaveReading(ctx, b.ID, books.ReadingInput{ID: b.Cycle.ID, Status: "read", FinishedOn: "2022-01-01"})
	if err != nil {
		t.Fatal(err)
	}
	oldRating := 6.0
	_, err = service.SaveReading(ctx, b.ID, books.ReadingInput{Status: "read", FinishedOn: "2021-02-03", Rating: &oldRating})
	if err != nil {
		t.Fatal(err)
	}
	i = inspectImport(t, s, r, "books")
	want := storygraph.Change{Field: "Puntaje de lectura anterior (2021-02-03)", Before: "6", After: "8"}
	if !i.Allowed || i.Updated != 1 || len(i.Rows[0].Changes) != 1 || i.Rows[0].Changes[0] != want {
		t.Fatalf("historical rating change missing: %+v", i)
	}
	applyImport(t, s, r, i)
	b, err = s.Get(ctx, b.ID)
	if err != nil || b.Cycle.Rating != nil || len(b.History) != 1 || b.History[0].Rating == nil || *b.History[0].Rating != 8 {
		t.Fatalf("wrong reading updated: %+v, %v", b, err)
	}
}

func TestStoryGraphReimportUsesConfirmedRanobeDBVolume(t *testing.T) {
	ctx := context.Background()
	s, err := Open(filepath.Join(t.TempDir(), "live.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	const fetched = "2026-01-01T00:00:00Z"
	series := novelcatalog.Series{ID: "10", Title: "Catalog novel", Language: "en", Format: "print", FetchedAt: fetched, Books: []novelcatalog.BookRef{{ID: "20", Number: 1, Order: 1, Title: "First volume"}}}
	pub := novelcatalog.Publication{SeriesID: "10", BookID: "20", ReleaseID: "30", Number: 1, Order: 1, Title: "First volume", Language: "en", ReleaseFormat: "print", Format: "other", Evidence: "ranobedb-main", FetchedAt: fetched, Sources: map[string]novelcatalog.Source{}}
	service := novels.NewService(s)
	selected, err := service.AddCatalog(ctx, series, pub, "to-read", nil)
	if err != nil {
		t.Fatal(err)
	}
	setup := func(target storygraph.Target, rating string) *storygraph.Review {
		return saveImportReview(t, s, "Title,Authors,Read Status,Star Rating\nVolume,A,read,"+rating+"\n", func(r *storygraph.Review) {
			r.NovelsPolicy = "update"
			r.Rows[0].Destination = "light-novels"
			setImportTarget(&r.Rows[0], "light-novels", target)
		})
	}
	r := setup(storygraph.Target{Kind: "manual", Title: "Prior novel", Volume: 1}, "3")
	applyImport(t, s, r, inspectImport(t, s, r, "light-novels"))
	r = setup(storygraph.Target{Kind: "ranobedb", ID: "10", BookID: "20", ReleaseID: "30", Volume: 1}, "4")
	applyImport(t, s, r, inspectImport(t, s, r, "light-novels"))
	items, err := service.List(ctx, "", "")
	if err != nil || len(items) != 2 {
		t.Fatalf("unexpected library: %+v, %v", items, err)
	}
	for _, n := range items {
		want := 6.0
		if n.ID == selected.Novel.ID {
			want = 8
		}
		if len(n.Volumes) != 1 || n.Volumes[0].Cycle.Rating == nil || *n.Volumes[0].Cycle.Rating != want {
			t.Fatalf("wrong volume updated in %s: %+v", n.Title, n.Volumes)
		}
	}
}
