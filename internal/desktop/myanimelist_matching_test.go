package desktop

import (
	"context"
	"path/filepath"
	"slices"
	"testing"

	"github.com/Santiparra/Trove/internal/books"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type malNovelCatalogFixture struct {
	novelcatalog.Primary
	queries []string
	items   []novelcatalog.Candidate
	series  *novelcatalog.Series
	details int
}

func TestMALRetryFindsCatalogMatchWithoutDiscardingDecisions(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := sqlite.Open(filepath.Join(dir, "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	completed := 0
	_, err = store.ChangeMALReview(ctx, func(*mal.Review) (*mal.Review, error) {
		return &mal.Review{ID: "retry", FileName: "mal.xml", MangaPolicy: "add", NovelsPolicy: "add", Queue: "running", Rows: []mal.ReviewRow{{
			Row:         mal.Row{Number: 1, MALID: "42", Title: "Synthetic Quest: A New Dawn (Light Novel)", Status: "reading", VolumesRead: &completed},
			Destination: "both", Matches: map[string]storygraph.Match{mal.Novels: {State: "review"}, mal.Manga: ready(storygraph.Target{Kind: "manual", Title: "Keep this decision"})},
		}}}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	fixture := &malNovelCatalogFixture{items: []novelcatalog.Candidate{{ID: "1", Title: "Synthetic Quest — A New Dawn"}}}
	service := NewMyAnimeList(store, NewLibrary(books.NewService(store), "test", dir, ""), nil, nil, novelcatalog.New(fixture, nil), nil)
	if _, err = service.SetQueue("retry", "retry"); err != nil {
		t.Fatal(err)
	}
	service.processNext(ctx)
	review, err := service.Current()
	if err != nil {
		t.Fatal(err)
	}
	row := review.Rows[0]
	if row.Matches[mal.Novels].State != "ready" || row.NovelCatalog == nil || row.NovelCatalog.ID != "1" || row.Matches[mal.Manga].Target == nil || row.Matches[mal.Manga].Target.Title != "Keep this decision" {
		t.Fatalf("retry did not retain decisions and save the new catalog link: %+v", row)
	}
	impact, err := service.InspectImpact("retry", mal.Novels)
	if err != nil || !impact.Allowed || impact.Added != 1 {
		t.Fatalf("catalog match was not applicable: %+v, %v", impact, err)
	}
	habitual := NewMyAnimeList(store, NewLibrary(books.NewService(store), "habitual", dir, ""), nil, nil, nil, nil)
	if _, err := habitual.SetQueue("retry", "retry-all"); err == nil {
		t.Fatal("accepted the test-only reset in the everyday profile")
	}
	requeued, err := service.SetQueue("retry", "retry-all")
	if err != nil {
		t.Fatal(err)
	}
	row = requeued.Rows[0]
	if requeued.Queue != "running" || row.Destination != "both" || len(row.Matches) != 0 || row.NovelCatalog != nil {
		t.Fatalf("retry-all did not reset both matches and preserve their assignments: %+v", row)
	}
	if _, err := service.Apply("retry", mal.Novels, impact.Token); err == nil {
		t.Fatal("reset left the previous import impact applicable")
	}
}

func (f *malNovelCatalogFixture) Search(_ context.Context, query, _ string, _ int) (novelcatalog.SearchResult, error) {
	f.queries = append(f.queries, query)
	if query != "Synthetic Quest" {
		return novelcatalog.SearchResult{}, nil
	}
	return novelcatalog.SearchResult{Items: f.items}, nil
}

func (f *malNovelCatalogFixture) Series(_ context.Context, id string) (novelcatalog.Series, error) {
	f.details++
	if f.series != nil {
		return *f.series, nil
	}
	return novelcatalog.Series{ID: id, Title: "Synthetic Quest: A New Dawn", FetchedAt: "2026-01-01T00:00:00Z", Books: []novelcatalog.BookRef{{ID: "11", Number: 1}}}, nil
}

func TestMALMatchesRomanizedTitleAgainstTranslatedCatalog(t *testing.T) {
	const title = "Synthetic Quest: A New Dawn"
	fixture := &malNovelCatalogFixture{
		items:  []novelcatalog.Candidate{{ID: "1", Title: "The New Dawn", OriginalTitle: "架空の物語", RomanizedTitles: []string{title}}},
		series: &novelcatalog.Series{ID: "1", Title: "The New Dawn", OriginalTitle: "架空の物語", RomanizedTitles: []string{title}, FetchedAt: "2026-01-01T00:00:00Z", Books: []novelcatalog.BookRef{{ID: "11", Number: 1}}},
	}
	s := &MyAnimeList{novelCatalog: novelcatalog.New(fixture, nil)}
	match, _, series := s.rankCatalogMatches(context.Background(), title, mal.Novels, nil, "")
	if match.State != "ready" || match.Target.ID != "1" || series == nil {
		t.Fatalf("romanized title did not resolve: %+v", match)
	}
	fixture.series.RomanizedTitles = nil
	match, _, series = s.rankCatalogMatches(context.Background(), title, mal.Novels, nil, "")
	if match.State != "review" || len(match.Choices) != 1 || series != nil {
		t.Fatalf("unverified romanized title should remain a suggestion: %+v", match)
	}
}

func TestMALCatalogIdentityCanResolveShortTitlesAndRejectWrongEditions(t *testing.T) {
	for _, tc := range []struct {
		name, catalogTitle, catalogMALID, state string
	}{
		{"abbreviation with matching ID", "A Synthetic Quest in the Forest", "42", "ready"},
		{"exact title with conflicting ID", "Synthetic Quest", "99", "review"},
		{"abbreviation with no ID", "A Synthetic Quest in the Forest", "", "review"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fixture := &malNovelCatalogFixture{
				items:  []novelcatalog.Candidate{{ID: "1", Title: tc.catalogTitle}},
				series: &novelcatalog.Series{ID: "1", Title: tc.catalogTitle, MALID: tc.catalogMALID, FetchedAt: "2026-01-01T00:00:00Z", Books: []novelcatalog.BookRef{{ID: "11", Number: 1}}},
			}
			s := &MyAnimeList{novelCatalog: novelcatalog.New(fixture, nil)}
			match, _, series := s.rankCatalogMatches(context.Background(), "Synthetic Quest", mal.Novels, nil, "42")
			if match.State != tc.state || (series != nil) != (tc.state == "ready") || fixture.details != 1 {
				t.Fatalf("unexpected match: %+v, detail calls: %d", match, fixture.details)
			}
		})
	}
}

func TestMALNovelCatalogFallbackAndConfidence(t *testing.T) {
	for _, tc := range []struct {
		name           string
		items          []novelcatalog.Candidate
		state          string
		count, details int
	}{
		{"original title", []novelcatalog.Candidate{{ID: "1", Title: "Translated Title", OriginalTitle: "Synthetic Quest — A New Dawn"}}, "ready", 0, 1},
		{"shorter title", []novelcatalog.Candidate{{ID: "1", Title: "Synthetic Quest"}}, "review", 1, 0},
		{"ambiguous exact titles", []novelcatalog.Candidate{{ID: "1", Title: "Synthetic Quest: A New Dawn"}, {ID: "2", Title: "Synthetic Quest — A New Dawn"}}, "review", 2, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fixture := &malNovelCatalogFixture{items: tc.items}
			s := &MyAnimeList{novelCatalog: novelcatalog.New(fixture, nil)}
			match, _, novel := s.rankCatalogMatches(context.Background(), "Synthetic Quest: A New Dawn (Light Novel)", mal.Novels, nil, "")
			if !slices.Equal(fixture.queries, []string{"Synthetic Quest: A New Dawn", "Synthetic Quest"}) || match.State != tc.state || len(match.Choices) != tc.count || fixture.details != tc.details || (novel != nil) != (tc.state == "ready") {
				t.Fatalf("unexpected search outcome: queries=%v, match=%+v, details=%d", fixture.queries, match, fixture.details)
			}
		})
	}
}
