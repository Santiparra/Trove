package providers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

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
