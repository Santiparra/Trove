package desktop

import (
	"context"
	"fmt"
	"io"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Santiparra/Trove/internal/books"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
	"github.com/Santiparra/Trove/internal/storygraph"
)

const qualitySampleSize = 20
const minimumResolutionPercent = 60

type matchingQuality struct{ total, resolved, firstSuggestion int }

func (q *matchingQuality) record(t *testing.T, label string, match storygraph.Match, expectedID string) {
	t.Helper()
	q.total++
	if match.State == "ready" {
		if expectedID == "" || match.Target == nil || match.Target.ID != expectedID {
			t.Errorf("%s: wrong automatic link: got %+v, want ID %q", label, match.Target, expectedID)
		} else {
			q.resolved++
		}
	} else if match.State == "review" && expectedID != "" && len(match.Choices) > 0 && match.Choices[0].ID == expectedID {
		q.firstSuggestion++
	} else if expectedID != "" {
		t.Logf("%s: expected %q, got state %q and suggestions %+v", label, expectedID, match.State, match.Choices)
	}
}

func (q matchingQuality) check(t *testing.T) {
	t.Helper()
	t.Logf("%d/%d correctly auto-resolved; %d more correct as first suggestion", q.resolved, q.total, q.firstSuggestion)
	if q.total != qualitySampleSize || q.resolved*100 < minimumResolutionPercent*q.total {
		t.Errorf("need at least %d%% correctly auto-resolved on %d cases", minimumResolutionPercent, qualitySampleSize)
	}
}

type qualityNovelCatalog struct {
	novelcatalog.Primary
	search map[string][]novelcatalog.Candidate
	detail map[string]novelcatalog.Series
}

func (c qualityNovelCatalog) Search(_ context.Context, title, _ string, _ int) (novelcatalog.SearchResult, error) {
	return novelcatalog.SearchResult{Items: c.search[title]}, nil
}

func (c qualityNovelCatalog) Series(_ context.Context, id string) (novelcatalog.Series, error) {
	s, ok := c.detail[id]
	if !ok {
		return s, fmt.Errorf("unknown series %s", id)
	}
	return s, nil
}

func TestMyAnimeListMatchingQuality(t *testing.T) {
	// Independently labeled searches: some return a translated title, several
	// require a fallback, and others are ambiguous or outside catalog coverage.
	cases := []struct{ source, query, title, alias, expected string }{
		{"The Lantern Archive", "The Lantern Archive", "The Lantern Archive", "", "1"},
		{"Shiroi Mori no Mahou", "Shiroi Mori no Mahou", "Magic of the White Forest", "Shiroi Mori no Mahou", "2"},
		{"Hoshi no Tegami (Light Novel)", "Hoshi no Tegami", "Letters from the Stars", "Hoshi no Tegami", "3"},
		{"The Glass-Wing Guild", "The Glass-Wing Guild", "The Glass Wing Guild", "", "4"},
		{"Voyage of the Copper Moon: The Frozen Sea", "Voyage of the Copper Moon", "Voyage of the Copper Moon — The Frozen Sea", "", "5"},
		{"Tsuki no Kagi: Yoru no Tobira", "Tsuki no Kagi", "Key to the Night", "Tsuki no Kagi: Yoru no Tobira", "6"},
		{"Sora no Shokudou (Novel)", "Sora no Shokudou", "The Sky Café", "Sora no Shokudou", "7"},
		{"The Clockmaker’s Island", "the clockmaker s island", "The Clockmaker's Island", "", "8"},
		{"雪の灯台", "雪の灯台", "The Snow Lighthouse", "雪の灯台", "9"},
		{"The Orchard at World’s End", "the orchard at world s end", "The Orchard at World's End", "", "10"},
		{"Gin no Neko wa Nemuranai", "gin no neko wa", "The Silver Cat Never Sleeps", "Gin no Neko wa Nemuranai", "11"},
		{"Aoi Umi no Oukoku", "Aoi Umi no Oukoku", "Kingdom of the Blue Sea", "Aoi Umi no Oukoku", "12"},
		{"The Paper Dragon", "The Paper Dragon", "The Paper Dragon", "", "13"},
		{"Ember Scribes: An Unwritten Oath", "Ember Scribes", "Ember Scribes", "", "14"},
		{"Palace of Lost Keys: Winter", "Palace of Lost Keys", "Palace of Lost Keys", "", "15"},
		{"The Violet Empress: Lost Pages", "The Violet Empress", "The Violet Empress", "", "16"},
		{"The Nameless Garden", "The Nameless Garden", "The Nameless Garden", "", ""},
		{"Harbor Beyond the Fog", "Harbor Beyond the Fog", "Harbor Beyond the Fog (Manga)", "", ""},
		{"The Copper Finch", "", "", "", ""},
		{"The Thorn Cartographer", "The Thorn Cartographer", "A Cookbook of Summer", "", ""},
	}
	catalog := qualityNovelCatalog{search: map[string][]novelcatalog.Candidate{}, detail: map[string]novelcatalog.Series{}}
	var export strings.Builder
	export.WriteString("<myanimelist>")
	for i, tc := range cases {
		id := fmt.Sprint(i + 1)
		fmt.Fprintf(&export, "<manga><manga_mangadb_id>%d</manga_mangadb_id><manga_title>%s</manga_title><my_status>Reading</my_status></manga>", 1000+i, tc.source)
		if tc.query == "" {
			continue
		}
		c := novelcatalog.Candidate{ID: id, Title: tc.title}
		if i == 8 {
			c.OriginalTitle = tc.alias
		} else if tc.alias != "" {
			c.RomanizedTitles = []string{tc.alias}
		}
		catalog.search[tc.query] = []novelcatalog.Candidate{c}
		catalog.detail[id] = novelcatalog.Series{ID: id, Title: c.Title, OriginalTitle: c.OriginalTitle, RomanizedTitles: c.RomanizedTitles, FetchedAt: "2026-01-01T00:00:00Z", Books: []novelcatalog.BookRef{{ID: "100", Number: 1}}}
		if i == 13 {
			// A shortened catalog title is conclusive only with the source ID.
			detail := catalog.detail[id]
			detail.MALID = fmt.Sprint(1000 + i)
			catalog.detail[id] = detail
		}
		if i == 16 {
			c.ID = "99"
			catalog.search[tc.query] = append(catalog.search[tc.query], c)
		}
	}
	export.WriteString("</myanimelist>")
	rows, err := mal.Parse(strings.NewReader(export.String()))
	if err != nil || len(rows) != len(cases) {
		t.Fatalf("invalid fixture: %v", err)
	}
	store := openQualityStore(t)
	service := NewMyAnimeList(store, nil, nil, nil, novelcatalog.New(catalog, nil), nil)
	var score matchingQuality
	for i, row := range rows {
		match, _, _ := service.resolve(context.Background(), mal.ReviewRow{Row: row}, mal.Novels)
		score.record(t, row.Title, match, cases[i].expected)
	}
	score.check(t)
	if score.resolved < 14 || score.firstSuggestion < 2 {
		t.Errorf("expected the verified source ID to resolve one subtitle variant and the others to remain first suggestions")
	}
}

func TestStoryGraphMatchingQuality(t *testing.T) {
	store := openQualityStore(t)
	library := books.NewService(store)
	s := NewStoryGraph(store, NewLibrary(library, "test", t.TempDir(), ""), nil)
	network, err := providers.NewNetworkPolicy(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := network.SetLocalOnly(true); err != nil {
		t.Fatal(err)
	}
	s.resolver = &storyResolver{network: network}
	var export strings.Builder
	io.WriteString(&export, "Title,Authors,Read Status,ISBN/UID\n")
	expected := make([]string, qualitySampleSize)
	for i := range expected {
		base := fmt.Sprintf("978999123%03d", i)
		sum := 0
		for j, digit := range base {
			sum += int(digit-'0') * (1 + 2*(j%2))
		}
		isbn := fmt.Sprintf("%s%d", base, (10-sum%10)%10)
		if i < 14 {
			b, err := library.Save(context.Background(), books.Input{Title: fmt.Sprintf("Local edition %d", i), Identifier: isbn, Status: "to-read"})
			if err != nil {
				t.Fatal(err)
			}
			expected[i] = b.ID
		} else if i >= 17 {
			isbn = ""
		}
		fmt.Fprintf(&export, "Export title %d,Synthetic author,to-read,%s\n", i, isbn)
	}
	review, err := storygraph.Parse(strings.NewReader(export.String()), "synthetic.csv")
	if err != nil || len(review.Rows) != len(expected) {
		t.Fatalf("invalid fixture: %v", err)
	}
	var score matchingQuality
	cache := map[string]storygraph.Match{}
	for i, row := range review.Rows {
		score.record(t, row.Fields["title"], s.resolveStoryRow(context.Background(), row, "books", cache), expected[i])
	}
	score.check(t)
}

func openQualityStore(t *testing.T) *sqlite.Store {
	t.Helper()
	store, err := sqlite.Open(filepath.Join(t.TempDir(), "library.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store
}
