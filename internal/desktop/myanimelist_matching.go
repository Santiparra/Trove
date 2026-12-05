package desktop

import (
	"context"
	"regexp"
	"sort"
	"strings"
	"unicode"

	"github.com/Santiparra/Trove/internal/manga"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/storygraph"
)

var malNovelSuffix = regexp.MustCompile(`(?i)\s*[\[(（]\s*(light novel|novel)\s*[\])）]\s*$`)

func malTitleKey(title string) string {
	return strings.Join(strings.FieldsFunc(strings.ToLower(title), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r) && !unicode.IsMark(r)
	}), " ")
}

func malTitleScore(want, title string) int {
	if title == "" || want == "" {
		return 0
	}
	if want == title {
		return 100
	}
	// Rank subtitle and punctuation variants as suggestions, not as links.
	a, b := strings.Fields(want), strings.Fields(title)
	if len(a) < 2 || len(b) < 2 {
		return 0
	}
	words := make(map[string]bool, len(a))
	for _, word := range a {
		words[word] = true
	}
	common := 0
	for _, word := range b {
		if words[word] {
			common++
			delete(words, word)
		}
	}
	return 200 * common / (len(a) + len(b)) * 9 / 10
}

func (m *MyAnimeList) rankCatalogMatches(ctx context.Context, title, medium string, local []storygraph.Target) (storygraph.Match, *manga.Snapshot, *novelcatalog.Series) {
	if m.network != nil && m.network.LocalOnly() {
		return needsReview("Confirm a local match or add without a catalog link.", local...), nil, nil
	}
	base := strings.TrimSpace(title)
	if medium == mal.Novels {
		if stripped := malNovelSuffix.ReplaceAllString(base, ""); strings.TrimSpace(stripped) != "" {
			base = stripped
		}
	}
	want := malTitleKey(base)
	type candidate struct {
		target storygraph.Target
		score  int
	}
	results := map[string]candidate{}
	add := func(t storygraph.Target, aliases ...string) {
		score := malTitleScore(want, malTitleKey(t.Title))
		for _, alias := range aliases {
			score = max(score, malTitleScore(want, malTitleKey(alias)))
		}
		if key := t.Kind + ":" + t.ID; score >= 50 && results[key].score < score {
			results[key] = candidate{t, score}
		}
	}
	queries := []string{base}
	// Providers can miss a full title because their catalog omits a subtitle
	// or indexes punctuation differently. The fallback is bounded per row.
	fallback := want
	if i := strings.IndexAny(base, ":："); i >= 0 && len([]rune(strings.TrimSpace(base[:i]))) >= 4 {
		fallback = strings.TrimSpace(base[:i])
	}
	if fallback != "" && !strings.EqualFold(fallback, base) {
		queries = append(queries, fallback)
	} else if tokens := strings.Fields(want); len(tokens) >= 5 {
		queries = append(queries, strings.Join(tokens[:4], " "))
	}
	for _, query := range queries {
		if len([]rune(query)) < 2 {
			continue
		}
		switch {
		case medium == mal.Novels && m.novelCatalog != nil:
			found, err := m.novelCatalog.Search(ctx, query, "", 1)
			if err != nil {
				return waitCatalog("Could not search RanobeDB"), nil, nil
			}
			for _, c := range found.Items {
				if novelcatalog.ValidID(c.ID) && !novelcatalog.ExplicitManga(c.Title) && !novelcatalog.ExplicitManga(c.OriginalTitle) {
					aliases := append([]string{c.OriginalTitle}, c.RomanizedTitles...)
					add(storygraph.Target{Kind: "ranobedb-series", ID: c.ID, Title: c.Title}, aliases...)
				}
			}
		case medium == mal.Manga && m.mangaCatalog != nil:
			found, err := m.mangaCatalog.Search(ctx, query)
			if err != nil {
				return waitCatalog("Could not search the manga catalogs"), nil, nil
			}
			for _, c := range found {
				if c.Valid() {
					add(storygraph.Target{Kind: c.Provider, ID: c.ID, Title: c.Title}, "")
				}
			}
		}
		// No need for another search when the full query already returned an exact title.
		exact := false
		for _, c := range results {
			if c.score == 100 {
				exact = true
				break
			}
		}
		if exact {
			break
		}
	}
	ranked := make([]candidate, 0, len(results))
	for _, c := range results {
		ranked = append(ranked, c)
	}
	sort.Slice(ranked, func(i, j int) bool {
		if ranked[i].score != ranked[j].score {
			return ranked[i].score > ranked[j].score
		}
		a, b := ranked[i].target, ranked[j].target
		return a.Kind+":"+a.ID < b.Kind+":"+b.ID
	})
	if len(local) == 0 && len(ranked) > 0 && ranked[0].score == 100 && (len(ranked) == 1 || ranked[1].score < 100) {
		t := ranked[0].target
		ms, ns, err := m.loadTarget(ctx, medium, t)
		if err != nil {
			return waitCatalog("Could not verify the catalog match"), nil, nil
		}
		novelExact := false
		if ns != nil {
			for _, title := range append([]string{ns.Title, ns.OriginalTitle}, ns.RomanizedTitles...) {
				if malTitleKey(title) == want {
					novelExact = true
					break
				}
			}
		}
		if novelExact ||
			(ms != nil && (malTitleKey(ms.Title) == want || malTitleKey(ms.EnglishTitle) == want)) {
			return ready(t), ms, ns
		}
	}
	choices := append([]storygraph.Target(nil), local...)
	for _, c := range ranked {
		if len(choices) >= 30 {
			break
		}
		choices = append(choices, c.target)
	}
	return needsReview("Confirm a match or add without a catalog link.", choices...), nil, nil
}
