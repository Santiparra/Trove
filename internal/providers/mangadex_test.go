package providers

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Santiparra/Trove/internal/manhwa"
)

func TestDexAvailabilityUsesSelectedLanguageAndIgnoresUnnumberedChapters(t *testing.T) {
	id := "df83c30d-7214-4a1b-94ec-f3c002c672a1"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/manga/"+id+"/aggregate" || r.URL.Query().Get("translatedLanguage[]") != "es" {
			t.Errorf("unexpected availability request: %s", r.URL)
		}
		_, _ = w.Write([]byte(`{"result":"ok","volumes":{"1":{"chapters":{"19.5":{"chapter":"19.5","count":1},"none":{"chapter":"none","count":1},"999":{"chapter":"999","count":0}}},"2":{"chapters":{"20":{"chapter":"20","count":2}}}}}`))
	}))
	defer server.Close()
	p := NewManhwaCascade(nil, &MangaDex{http: server.Client(), endpoint: server.URL, health: newMonitor("mangadex", "MangaDex", true)})
	latest, err := p.DexAvailability(context.Background(), id, "ES")
	if err != nil || latest == nil || *latest != 20 {
		t.Fatalf("unexpected availability: %v, %v", latest, err)
	}
}

func TestManhwaCascadeFallsBackAndRequiresCrossReferenceForSupplement(t *testing.T) {
	primary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
	}))
	defer primary.Close()
	id := "df83c30d-7214-4a1b-94ec-f3c002c672a1"
	secondary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, `{"result":"ok","data":[{"id":%q,"attributes":{"title":{"en":"Example"},"description":{"en":"Secondary summary"},"originalLanguage":"ko","links":{"mu":"123"},"year":2022}}]}`, id)
	}))
	defer secondary.Close()
	p := NewManhwaCascade(&MangaUpdates{http: primary.Client(), endpoint: primary.URL, health: newMonitor("mangaupdates", "MangaUpdates", true)}, &MangaDex{http: secondary.Client(), endpoint: secondary.URL, health: newMonitor("mangadex", "MangaDex", true)})
	items, err := p.Search(context.Background(), "Example")
	if err != nil || len(items) != 1 || items[0].ID != "mangadex:"+id {
		t.Fatalf("unexpected fallback: %v, %v", items, err)
	}
	for _, primaryID := range []string{"999", "123"} {
		s := manhwa.Snapshot{Candidate: manhwa.Candidate{ID: primaryID, Title: "Example"}, Year: "2021", FetchedAt: time.Now().UTC().Format(time.RFC3339Nano)}
		if err := p.Supplement(context.Background(), &s, nil); err != nil {
			t.Fatal(err)
		}
		if (s.MangaDexID == id) != (primaryID == "123") || (s.Synopsis != "") != (primaryID == "123") || s.Year != "2021" || s.OriginalChapters != nil {
			t.Fatalf("unexpected merge: %+v", s)
		}
	}
}
