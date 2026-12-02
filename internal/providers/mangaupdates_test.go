package providers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestMangaUpdatesDistinguishesOriginalAndGroupReleases(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/series/123":
			_, _ = w.Write([]byte(`{"series_id":123,"title":"Example","type":"Manhwa","status":"150 Chapters (Ongoing)\nSeason 1: 1-75","latest_chapter":120,"bayesian_rating":8.3,"rating_votes":7,"publishers":[{"publisher_id":2,"publisher_name":"Official English","type":"English"},{"publisher_id":3,"publisher_name":"Original","type":"Original"}]}`))
		case "/releases/search":
			var payload map[string]any
			if err := json.NewDecoder(r.Body).Decode(&payload); err != nil || payload["search"] != "123" || payload["group_id"] != float64(456) {
				t.Errorf("release not scoped to the series and group: %v", payload)
			}
			_, _ = w.Write([]byte(`{"results":[{"record":{"chapter":"99","groups":[{"group_id":777}],"release_date":"2025-01-01"}},{"record":{"chapter":"42.5","groups":[{"group_id":456}],"release_date":"2025-01-01"}},{"record":{"chapter":"500","groups":[{"group_id":456}],"release_date":"9999-01-01"}}]}`))
		case "/series/123/groups":
			_, _ = w.Write([]byte(`{"group_list":[{"group_id":444,"name":"Earlier group"},{"group_id":789,"name":"Publisher","official_publisher":true}]}`))
		case "/series/123/ratingrainbow":
			_, _ = w.Write([]byte(`{"average_rating":8.2,"rainbow":[{"rating":9,"count":3},{"rating":7,"count":2}]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	m := &MangaUpdates{http: server.Client(), endpoint: server.URL, health: newMonitor("mangaupdates", "MangaUpdates", true)}
	snapshot, err := m.Detail(context.Background(), "123")
	if err != nil || snapshot.OriginalChapters == nil || *snapshot.OriginalChapters != 150 || len(snapshot.Official) != 1 || snapshot.Votes != 7 {
		t.Fatalf("unexpected detail: %+v, %v", snapshot, err)
	}
	latest, err := m.Latest(context.Background(), "123", "456")
	if err != nil || latest == nil || *latest != 42 {
		t.Fatalf("unexpected group chapter: %v, %v", latest, err)
	}
	groups, err := m.Groups(context.Background(), "123")
	if err != nil || len(groups) != 1 || groups[0].ID != "444" {
		t.Fatalf("unexpected scanlation groups: %+v, %v", groups, err)
	}
	ratings, err := m.Ratings(context.Background(), "123")
	if err != nil || len(ratings) != 2 || ratings[0].Rating != 7 || ratings[1].Count != 3 {
		t.Fatalf("unexpected rating buckets: %+v, %v", ratings, err)
	}
}
