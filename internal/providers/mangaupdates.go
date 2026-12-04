package providers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/classification"
	"github.com/Santiparra/Trove/internal/manhwa"
)

type MangaUpdates struct {
	http     *http.Client
	endpoint string
	pace     pace
	health   *monitor
}

func (m *MangaUpdates) check(ctx context.Context) error {
	_, err := m.Search(ctx, "Solo Leveling")
	return err
}

func NewMangaUpdates(network *NetworkPolicy) *MangaUpdates {
	h := client()
	network.protect(h)
	return &MangaUpdates{http: h, endpoint: "https://api.mangaupdates.com/v1", pace: pace{interval: 1200 * time.Millisecond}, health: newMonitor("mangaupdates", "MangaUpdates", true)}
}

func (m *MangaUpdates) request(ctx context.Context, path string, body any, output any) error {
	return m.health.run(ctx, m.pace.wait, func() error {
		method := http.MethodGet
		var data []byte
		if body != nil {
			var err error
			data, err = json.Marshal(body)
			if err != nil {
				return err
			}
			method = http.MethodPost
		}
		req, err := http.NewRequestWithContext(ctx, method, m.endpoint+path, bytes.NewReader(data))
		if err != nil {
			return err
		}
		req.Header.Set("User-Agent", userAgent)
		req.Header.Set("Accept", "application/json")
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		response, err := m.http.Do(req)
		if err != nil {
			if isLocalOnly(err) {
				return err
			}
			return failure("network", "no se pudo conectar con MangaUpdates")
		}
		if response.StatusCode == 401 || response.StatusCode == 403 {
			response.Body.Close()
			return failure("access", "MangaUpdates rechazó la consulta")
		}
		return responseJSON(response, output)
	})
}

func (m *MangaUpdates) Search(ctx context.Context, query string) ([]manhwa.Candidate, error) {
	return m.searchType(ctx, query, "Manhwa")
}

func (m *MangaUpdates) searchType(ctx context.Context, query, medium string) ([]manhwa.Candidate, error) {
	query = strings.TrimSpace(query)
	if len([]rune(query)) < 2 || len(query) > 250 {
		return nil, failure("request", "ingresá entre 2 y 250 caracteres para buscar")
	}
	var data struct {
		Results []struct {
			Record struct {
				ID          int64 `json:"series_id"`
				Title, Type string
			}
		}
	}
	if err := m.request(ctx, "/series/search", map[string]any{"search": query, "perpage": 20, "type": medium}, &data); err != nil {
		return nil, err
	}
	items := []manhwa.Candidate{}
	seen := map[int64]bool{}
	for _, hit := range data.Results {
		r := hit.Record
		if r.Type == medium && r.ID > 0 && !seen[r.ID] && strings.TrimSpace(r.Title) != "" {
			items = append(items, manhwa.Candidate{ID: strconv.FormatInt(r.ID, 10), Title: r.Title})
			seen[r.ID] = true
		}
	}
	return items, nil
}

type muGroup struct {
	ID        int64 `json:"group_id"`
	Name, URL string
}

func (m *MangaUpdates) Ratings(ctx context.Context, id string) ([]manhwa.RatingBucket, error) {
	if !manhwa.ValidCatalogID(id) {
		return nil, failure("request", "ID de MangaUpdates inválido")
	}
	var data struct{ Rainbow []manhwa.RatingBucket }
	if err := m.request(ctx, "/series/"+id+"/ratingrainbow", nil, &data); err != nil {
		return nil, err
	}
	result := []manhwa.RatingBucket{}
	seen := map[int]bool{}
	for _, bucket := range data.Rainbow {
		if bucket.Rating >= 1 && bucket.Rating <= 10 && bucket.Count >= 0 && !seen[bucket.Rating] {
			result = append(result, bucket)
			seen[bucket.Rating] = true
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Rating < result[j].Rating })
	return result, nil
}

type muRelease struct {
	Chapter     string
	Groups      []muGroup
	ReleaseDate string `json:"release_date"`
}

func (m *MangaUpdates) releases(ctx context.Context, id, group string) ([]struct{ Record muRelease }, error) {
	body := map[string]any{"search": id, "search_type": "series", "orderby": "date", "asc": "desc", "perpage": 40, "page": 1}
	if group != "" {
		body["group_id"] = json.Number(group)
	}
	var data struct{ Results []struct{ Record muRelease } }
	if err := m.request(ctx, "/releases/search", body, &data); err != nil {
		return nil, err
	}
	return data.Results, nil
}

var releaseChapter = regexp.MustCompile(`^([0-9]+)(?:\.[0-9]+)?$`)
var originalCount = regexp.MustCompile(`(?i)^\s*([0-9]+)\s+chapters?\b`)

func chapterNumber(value string, pattern *regexp.Regexp) *int {
	match := pattern.FindStringSubmatch(strings.TrimSpace(value))
	if len(match) != 2 {
		return nil
	}
	n, err := strconv.Atoi(match[1])
	if err != nil || n < 1 || n > manhwa.MaxChapter {
		return nil
	}
	return &n
}

func (m *MangaUpdates) Latest(ctx context.Context, id, group string) (*int, error) {
	if !manhwa.ValidCatalogID(id) || !manhwa.ValidCatalogID(group) {
		return nil, failure("request", "fuente de traducción inválida")
	}
	rows, err := m.releases(ctx, id, group)
	if err != nil {
		return nil, err
	}
	var latest *int
	for _, row := range rows {
		if date, err := time.Parse(time.DateOnly, row.Record.ReleaseDate); err != nil || row.Record.ReleaseDate == "" || date.Format(time.DateOnly) > time.Now().Format(time.DateOnly) {
			continue
		}
		for _, source := range row.Record.Groups {
			if strconv.FormatInt(source.ID, 10) == group {
				if n := chapterNumber(row.Record.Chapter, releaseChapter); n != nil && (latest == nil || *n > *latest) {
					latest = n
				}
				break
			}
		}
	}
	return latest, nil
}

func (m *MangaUpdates) Detail(ctx context.Context, id string) (manhwa.Snapshot, error) {
	return m.detailType(ctx, id, "Manhwa")
}

func (m *MangaUpdates) detailType(ctx context.Context, id, medium string) (manhwa.Snapshot, error) {
	if !manhwa.ValidCatalogID(id) {
		return manhwa.Snapshot{}, failure("request", "obra de MangaUpdates inválida")
	}
	var data struct {
		ID                                    int64 `json:"series_id"`
		Title, Type, URL, Description, Status string
		Year                                  string `json:"year"`
		Completed                             bool
		Rating                                *float64 `json:"bayesian_rating"`
		Votes                                 int      `json:"rating_votes"`
		Image                                 struct{ URL struct{ Original string } }
		Associated                            []struct{ Title string }
		Authors                               []struct{ Name, Type string }
		Genres                                []struct{ Genre string }
		Categories                            []struct{ Category string }
		Publishers                            []struct {
			ID               int64  `json:"publisher_id"`
			Name             string `json:"publisher_name"`
			Type, URL, Notes string
		}
	}
	if err := m.request(ctx, "/series/"+id, nil, &data); err != nil {
		return manhwa.Snapshot{}, err
	}
	if data.Type != medium || strconv.FormatInt(data.ID, 10) != id {
		if medium == "Manga" {
			return manhwa.Snapshot{}, failure("response", "This MangaUpdates entry is not a manga")
		}
		return manhwa.Snapshot{}, failure("response", "la ficha no corresponde a un manhwa de MangaUpdates")
	}
	s := manhwa.Snapshot{Candidate: manhwa.Candidate{ID: id, Title: data.Title}, URL: manhwa.ProviderURL(data.URL), Synopsis: plain(data.Description), PublicationNotes: plain(data.Status), FetchedAt: time.Now().UTC().Format(time.RFC3339Nano), Votes: data.Votes}
	firstLine, _, _ := strings.Cut(s.PublicationNotes, "\n")
	if len(data.Year) == 4 {
		if year, err := strconv.Atoi(data.Year); err == nil && year > 0 {
			s.Year = data.Year
		}
	}
	s.OriginalChapters = chapterNumber(firstLine, originalCount)
	status := strings.ToLower(firstLine)
	switch {
	case data.Completed:
		s.PublicationStatus = "completed"
	case strings.Contains(status, "ongoing"):
		s.PublicationStatus = "ongoing"
	case strings.Contains(status, "hiatus"):
		s.PublicationStatus = "hiatus"
	case strings.Contains(status, "cancelled") || strings.Contains(status, "canceled"):
		s.PublicationStatus = "cancelled"
	}
	if data.Votes > 0 {
		s.Rating = data.Rating
	}
	if strings.HasPrefix(data.Image.URL.Original, "https://cdn.mangaupdates.com/") && catalog.ValidCoverURL(data.Image.URL.Original) {
		s.CoverURL = data.Image.URL.Original
	}
	for _, item := range data.Associated {
		if item.Title != "" {
			s.AlternativeTitles = append(s.AlternativeTitles, item.Title)
		}
	}
	for _, item := range data.Authors {
		switch item.Type {
		case "Author":
			s.Authors = append(s.Authors, item.Name)
		case "Artist":
			s.Artists = append(s.Artists, item.Name)
		}
	}
	for _, item := range data.Publishers {
		if item.ID > 0 && item.Name != "" && item.Type != "Original" && item.Type != "" {
			s.Official = append(s.Official, manhwa.Source{ID: strconv.FormatInt(item.ID, 10), Name: item.Name, Language: item.Type, URL: manhwa.ProviderURL(item.URL), Notes: plain(item.Notes)})
		}
	}
	for _, item := range data.Genres {
		if n := strings.TrimSpace(item.Genre); n != "" && len([]rune(n)) <= 80 && len(s.Classification.Genres) < 100 {
			s.Classification.Genres = append(s.Classification.Genres, n)
		}
	}
	for _, item := range data.Categories {
		if n := strings.TrimSpace(item.Category); n != "" && len([]rune(n)) <= 80 && len(s.Classification.Tags) < 100 {
			s.Classification.Tags = append(s.Classification.Tags, n)
		}
	}
	var err error
	s.Classification, err = classification.Normalize(s.Classification)
	if err != nil {
		return manhwa.Snapshot{}, err
	}
	return s, s.Validate()
}

func (m *MangaUpdates) Groups(ctx context.Context, id string) ([]manhwa.Source, error) {
	if !manhwa.ValidCatalogID(id) {
		return nil, failure("request", "obra de MangaUpdates inválida")
	}
	var data struct {
		GroupList []struct {
			muGroup
			Official bool `json:"official_publisher"`
		} `json:"group_list"`
	}
	err := m.request(ctx, "/series/"+id+"/groups", nil, &data)
	if err != nil {
		return nil, err
	}
	seen := map[int64]bool{}
	groups := []manhwa.Source{}
	for _, item := range data.GroupList {
		if !item.Official && item.ID > 0 && item.Name != "" && !seen[item.ID] {
			seen[item.ID] = true
			groups = append(groups, manhwa.Source{ID: strconv.FormatInt(item.ID, 10), Name: item.Name, URL: manhwa.ProviderURL(item.URL)})
		}
	}
	return groups, nil
}
