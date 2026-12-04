package providers

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Santiparra/Trove/internal/manga"
)

func TestMangaCatalogPrefersMangaDexAndFallsBackToMangaUpdates(t *testing.T) {
	const id = "df83c30d-7214-4a1b-94ec-f3c002c672a1"
	dex := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/manga":
			if r.URL.Query().Get("originalLanguage[]") != "ja" {
				t.Error("MangaDex search must be scoped to Japanese originals")
			}
			if r.URL.Query().Get("title") == "Fallback" {
				http.Error(w, "unavailable", 503)
				return
			}
			fmt.Fprintf(w, `{"result":"ok","data":[{"id":%q,"attributes":{"title":{"en":"Primary"},"originalLanguage":"ja"}}]}`, id)
		case "/manga/" + id:
			fmt.Fprintf(w, `{"result":"ok","data":{"id":%q,"attributes":{"title":{"ja-ro":"Primary"},"altTitles":[{"ja":"作品"},{"en":"English title"}],"originalLanguage":"ja","year":2003}}}`, id)
		case "/statistics/manga/" + id:
			fmt.Fprintf(w, `{"statistics":{%q:{"rating":{"average":8.25,"distribution":{"7":2,"9":5}}}}}`, id)
		default:
			t.Errorf("Unexpected MangaDex request: %s", r.URL)
			w.WriteHeader(404)
		}
	}))
	defer dex.Close()
	var fallbackCalls int
	updates := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fallbackCalls++
		if r.URL.Path != "/series/search" || r.Method != http.MethodPost {
			t.Errorf("Unexpected MangaUpdates request: %s", r.URL)
		}
		fmt.Fprint(w, `{"results":[{"record":{"series_id":123,"title":"Secondary","type":"Manga"}},{"record":{"series_id":456,"title":"Wrong medium","type":"Manhwa"}}]}`)
	}))
	defer updates.Close()
	p := NewMangaCatalog(&MangaDex{http: dex.Client(), endpoint: dex.URL, health: newMonitor("mangadex", "MangaDex", true)}, &MangaUpdates{http: updates.Client(), endpoint: updates.URL, health: newMonitor("mangaupdates", "MangaUpdates", true)})
	ctx := context.Background()
	items, err := p.Search(ctx, "Primary")
	if err != nil || len(items) != 1 || items[0].Provider != manga.MangaDex || fallbackCalls != 0 {
		t.Fatalf("Primary search: %+v, %v", items, err)
	}
	snapshot, err := p.Detail(ctx, items[0])
	if err != nil || snapshot.Rating == nil || *snapshot.Rating != 8.25 || snapshot.Votes != 7 || snapshot.EnglishTitle != "English title" {
		t.Fatalf("Primary detail: %+v, %v", snapshot, err)
	}
	items, err = p.Search(ctx, "Fallback")
	if err != nil || len(items) != 1 || items[0].Provider != manga.MangaUpdates || items[0].ID != "123" {
		t.Fatalf("Secondary search: %+v, %v", items, err)
	}
}
