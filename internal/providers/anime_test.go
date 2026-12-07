package providers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAnimeResolveBatchUsesIncludedItemsAndVerifiesSupplementalIDs(t *testing.T) {
	primaryCalls, secondaryCalls := 0, 0
	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		primaryCalls++
		if r.Header.Get("Accept") != "application/vnd.api+json" {
			w.WriteHeader(http.StatusNotAcceptable)
			return
		}
		if r.URL.Path != "/mappings" || r.URL.Query().Get("include") != "item" || r.URL.Query().Get("filter[externalId]") != "42,43,44" {
			t.Errorf("unexpected Kitsu request: %s", r.URL)
		}
		_, _ = w.Write([]byte(`{"meta":{"count":3},"data":[
			{"attributes":{"externalSite":"myanimelist/anime","externalId":"42"},"relationships":{"item":{"data":{"id":"7","type":"anime"}}}},
			{"attributes":{"externalSite":"myanimelist/anime","externalId":"43"},"relationships":{"item":{"data":{"id":"8","type":"anime"}}}},
			{"attributes":{"externalSite":"myanimelist/anime","externalId":"43"},"relationships":{"item":{"data":{"id":"9","type":"anime"}}}}
		],"included":[{"id":"7","type":"anime","attributes":{"canonicalTitle":"Exact anime","description":"English synopsis","averageRating":"82.5","ratingFrequencies":{"20":"4"}}},
		{"id":"8","type":"anime","attributes":{"canonicalTitle":"Ambiguous anime"}},
		{"id":"9","type":"anime","attributes":{"canonicalTitle":"Another anime"}}]}`))
	}))
	defer primary.Close()
	secondary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		secondaryCalls++
		var request struct{ Variables map[string]string }
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil || request.Variables["value"] != "42,43,44" {
			t.Errorf("unexpected fallback: %+v, %v", request, err)
		}
		_, _ = w.Write([]byte(`{"data":{"animes":[{"id":"16","malId":"42","name":"Same anime","related":[{"relationKind":"sequel","anime":{"id":"88","name":"Sequel","poster":{"originalUrl":"https://shikimori.io/uploads/poster/animes/88/cover.jpg"}}}]},{"id":"17","malId":"43","name":"Verified fallback"},{"id":"18","malId":"99","name":"Unrelated"}]}}`))
	}))
	defer secondary.Close()
	c := NewAnimeCatalog(nil)
	c.kitsu, c.shiki = animeEndpoint{base: primary.URL}, animeEndpoint{base: secondary.URL}
	matches, err := c.ResolveBatch(context.Background(), []string{"42", "43", "44"})
	if err != nil || len(matches) != 2 || matches["42"].Provider != "kitsu" || matches["43"].Provider != "shikimori" || primaryCalls != 1 || secondaryCalls != 1 {
		t.Fatalf("unexpected matches: %+v, %v (requests: %d/%d)", matches, err, primaryCalls, secondaryCalls)
	}
	e := matches["42"]
	if e.Synopsis != "English synopsis" || e.CommunityRating != "8.25 / 10 · Kitsu" || e.CommunityVotes != 4 || len(e.Related) != 1 || e.Related[0].CoverURL == "" {
		t.Fatalf("incomplete merged metadata: %+v", e)
	}
}

func TestAnimeCatalogFallsBackAndVerifiesMALIdentity(t *testing.T) {
	for _, status := range []int{http.StatusOK, http.StatusTooManyRequests, http.StatusServiceUnavailable} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if status == http.StatusTooManyRequests {
					w.Header().Set("Retry-After", "60")
				}
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"data":[],"meta":{"count":0}}`))
			}))
			defer primary.Close()
			secondary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte(`{"data":{"animes":[{"id":"99","malId":"42","name":"Example","episodes":12,"poster":{"originalUrl":"https://shikimori.io/uploads/poster/animes/99/example.jpg"}}]}}`))
			}))
			defer secondary.Close()
			catalog := NewAnimeCatalog(nil)
			catalog.kitsu = animeEndpoint{base: primary.URL}
			catalog.shiki = animeEndpoint{base: secondary.URL}
			ctx := context.Background()
			items, err := catalog.Search(ctx, "Example")
			if err != nil || len(items) != 1 || items[0].Provider != "shikimori" {
				t.Fatalf("search did not fall back: %v, %v", items, err)
			}
			e, err := catalog.Resolve(ctx, "42")
			if err != nil || e.ID != "99" || e.MALID != "42" {
				t.Fatalf("resolve did not fall back: %+v, %v", e, err)
			}
			if _, err := catalog.Resolve(ctx, "12"); err == nil {
				t.Fatal("accepted a mismatched MAL identity")
			}
		})
	}
}

func TestAnimeCatalogLocalOnlyDoesNotQueryProviders(t *testing.T) {
	network, err := NewNetworkPolicy(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := network.SetLocalOnly(true); err != nil {
		t.Fatal(err)
	}
	catalog := NewAnimeCatalog(network)
	if _, err := catalog.Search(context.Background(), "Example"); !isLocalOnly(err) {
		t.Fatalf("expected local-only error: %v", err)
	}
	if _, err := catalog.Resolve(context.Background(), "42"); !isLocalOnly(err) {
		t.Fatalf("expected local-only error: %v", err)
	}
}
