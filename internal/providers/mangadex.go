package providers

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"path"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/classification"
	"github.com/Santiparra/Trove/internal/manhwa"
)

// MangaDex is used for series metadata only. Its editions and chapter feeds
// cannot replace the exact MangaUpdates group selected for release notices.
type MangaDex struct {
	http     *http.Client
	endpoint string
	pace     pace
	health   *monitor
}

func (d *MangaDex) check(ctx context.Context) error {
	_, err := d.search(ctx, "Solo Leveling", false)
	return err
}

func NewMangaDex(network *NetworkPolicy) *MangaDex {
	h := client()
	network.protect(h)
	return &MangaDex{http: h, endpoint: "https://api.mangadex.org", pace: pace{interval: 1200 * time.Millisecond}, health: newMonitor("mangadex", "MangaDex", true)}
}

type dexWork struct {
	ID         string
	Attributes struct {
		Title, Description       map[string]string
		AltTitles                []map[string]string
		OriginalLanguage, Status string
		Year                     int
		Links                    map[string]string
		Tags                     []struct {
			Attributes struct {
				Name  map[string]string
				Group string
			}
		}
	}
	Relationships []struct {
		Type       string
		Attributes struct{ Name, FileName string }
	}
}

func (d *MangaDex) get(ctx context.Context, resource string, output any) error {
	return d.health.run(ctx, d.pace.wait, func() error {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.endpoint+resource, nil)
		if err != nil {
			return err
		}
		req.Header.Set("User-Agent", userAgent)
		req.Header.Set("Accept", "application/json")
		response, err := d.http.Do(req)
		if err != nil {
			if isLocalOnly(err) {
				return err
			}
			return failure("network", "no se pudo conectar con MangaDex")
		}
		if response.StatusCode == 401 || response.StatusCode == 403 {
			response.Body.Close()
			return failure("access", "MangaDex no permite la consulta desde esta conexión")
		}
		return responseJSON(response, output)
	})
}

func dexText(values map[string]string) string {
	for _, lang := range []string{"en", "ko", "ko-ro", "es"} {
		if value := strings.TrimSpace(values[lang]); value != "" {
			return value
		}
	}
	keys := make([]string, 0, len(values))
	for lang := range values {
		keys = append(keys, lang)
	}
	sort.Strings(keys)
	for _, lang := range keys {
		if value := strings.TrimSpace(values[lang]); value != "" {
			return value
		}
	}
	return ""
}

func (d *MangaDex) search(ctx context.Context, title string, details bool) ([]dexWork, error) {
	return d.searchLanguage(ctx, title, details, "ko")
}

func (d *MangaDex) searchLanguage(ctx context.Context, title string, details bool, language string) ([]dexWork, error) {
	query := url.Values{"title": {title}, "limit": {"10"}, "originalLanguage[]": {language}}
	if details {
		query["includes[]"] = []string{"author", "artist", "cover_art"}
	}
	var response struct {
		Result string
		Data   []dexWork
	}
	if err := d.get(ctx, "/manga?"+query.Encode(), &response); err != nil {
		return nil, err
	}
	if response.Result != "ok" {
		return nil, failure("response", "MangaDex no devolvió un catálogo válido")
	}
	return response.Data, nil
}

func dexSnapshot(work dexWork) (manhwa.Snapshot, error) {
	return dexSnapshotLanguage(work, "ko")
}

func dexSnapshotLanguage(work dexWork, language string) (manhwa.Snapshot, error) {
	if work.Attributes.OriginalLanguage != language || !manhwa.ValidDexID(work.ID) {
		if language == "ja" {
			return manhwa.Snapshot{}, errors.New("This MangaDex entry is not a Japanese manga")
		}
		return manhwa.Snapshot{}, errors.New("la ficha no corresponde al catálogo coreano de MangaDex")
	}
	a := work.Attributes
	s := manhwa.Snapshot{Candidate: manhwa.Candidate{ID: "mangadex:" + work.ID, Title: dexText(a.Title)}, MangaDexID: work.ID, MangaUpdatesLink: a.Links["mu"], URL: "https://mangadex.org/title/" + work.ID, Synopsis: plain(dexText(a.Description)), FetchedAt: time.Now().UTC().Format(time.RFC3339Nano)}
	if a.Year > 0 {
		s.Year = strconv.Itoa(a.Year)
	}
	switch a.Status {
	case "ongoing", "completed", "cancelled", "hiatus":
		s.PublicationStatus = a.Status
	}
	for _, title := range a.AltTitles {
		if language == "ja" && s.EnglishTitle == "" && strings.TrimSpace(title["en"]) != "" {
			s.EnglishTitle = strings.TrimSpace(title["en"])
		}
		if value := dexText(title); value != "" {
			s.AlternativeTitles = append(s.AlternativeTitles, value)
		}
	}
	if language == "ja" && s.EnglishTitle == "" {
		s.EnglishTitle = strings.TrimSpace(a.Title["en"])
	}
	for _, rel := range work.Relationships {
		switch rel.Type {
		case "author":
			if rel.Attributes.Name != "" {
				s.Authors = append(s.Authors, rel.Attributes.Name)
			}
		case "artist":
			if rel.Attributes.Name != "" {
				s.Artists = append(s.Artists, rel.Attributes.Name)
			}
		case "cover_art":
			file := rel.Attributes.FileName
			if file != "" && file != "." && file != ".." && !strings.ContainsAny(file, "/\\") {
				s.CoverURL = "https://uploads.mangadex.org/covers/" + work.ID + "/" + url.PathEscape(file) + ".256.jpg"
			}
		}
	}
	for _, tag := range a.Tags {
		if name := dexText(tag.Attributes.Name); name != "" && len([]rune(name)) <= 80 {
			if tag.Attributes.Group == "genre" {
				s.Classification.Genres = append(s.Classification.Genres, name)
			} else {
				s.Classification.Tags = append(s.Classification.Tags, name)
			}
		}
	}
	var err error
	s.Classification, err = classification.Normalize(s.Classification)
	if err != nil {
		return manhwa.Snapshot{}, err
	}
	return s, s.Validate()
}

func (d *MangaDex) detail(ctx context.Context, id string) (manhwa.Snapshot, error) {
	return d.detailLanguage(ctx, id, "ko")
}

func (d *MangaDex) detailLanguage(ctx context.Context, id, language string) (manhwa.Snapshot, error) {
	id = strings.TrimPrefix(id, "mangadex:")
	if !manhwa.ValidDexID(id) {
		return manhwa.Snapshot{}, errors.New("ID de MangaDex inválido")
	}
	var response struct {
		Result string
		Data   dexWork
	}
	if err := d.get(ctx, "/manga/"+id+"?includes%5B%5D=author&includes%5B%5D=artist&includes%5B%5D=cover_art", &response); err != nil {
		return manhwa.Snapshot{}, err
	}
	if response.Result != "ok" || response.Data.ID != id {
		return manhwa.Snapshot{}, failure("response", "MangaDex devolvió una ficha diferente")
	}
	return dexSnapshotLanguage(response.Data, language)
}

type ManhwaCascade struct {
	primary   *MangaUpdates
	secondary *MangaDex
}

func NewManhwaCascade(primary *MangaUpdates, secondary *MangaDex) *ManhwaCascade {
	return &ManhwaCascade{primary, secondary}
}

func (p *ManhwaCascade) Search(ctx context.Context, query string) ([]manhwa.Candidate, error) {
	primaryCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	items, err := p.primary.Search(primaryCtx, query)
	if len(items) > 0 || isLocalOnly(err) || ctx.Err() != nil {
		return items, err
	}
	var issue *providerError
	if errors.As(err, &issue) && issue.kind == "request" {
		return nil, err
	}
	works, secondaryErr := p.secondary.search(ctx, strings.TrimSpace(query), false)
	if secondaryErr != nil {
		return items, errors.Join(err, secondaryErr)
	}
	result := []manhwa.Candidate{}
	for _, work := range works {
		if s, e := dexSnapshot(work); e == nil {
			result = append(result, s.Candidate)
		}
	}
	return result, nil
}

func (p *ManhwaCascade) Detail(ctx context.Context, id string) (manhwa.Snapshot, error) {
	if manhwa.IsDex(id) {
		return p.secondary.detail(ctx, id)
	}
	primaryCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return p.primary.Detail(primaryCtx, id)
}

func (p *ManhwaCascade) RecoverDetail(ctx context.Context, previous manhwa.Snapshot) (manhwa.Snapshot, error) {
	if !manhwa.ValidDexID(previous.MangaDexID) || manhwa.IsDex(previous.ID) {
		return manhwa.Snapshot{}, errors.New("no hay una ficha secundaria vinculada")
	}
	dex, err := p.secondary.detail(ctx, previous.MangaDexID)
	if err != nil {
		return manhwa.Snapshot{}, err
	}
	fillDex(&previous, dex)
	return previous, previous.Validate()
}

func (p *ManhwaCascade) Supplement(ctx context.Context, primary *manhwa.Snapshot, previous *manhwa.Snapshot) error {
	if manhwa.IsDex(primary.ID) {
		return nil
	}
	needs := primary.CoverURL == "" || primary.Synopsis == "" || primary.Year == "" || primary.PublicationStatus == "" || len(primary.Authors) == 0 || len(primary.Artists) == 0 || len(primary.AlternativeTitles) == 0 || len(primary.Classification.Genres) == 0 || len(primary.Classification.Tags) == 0
	if previous != nil && previous.ID == primary.ID && previous.MangaDexID != "" {
		if !needs {
			primary.MangaDexID = previous.MangaDexID
			return nil
		}
		dex, err := p.secondary.detail(ctx, previous.MangaDexID)
		if err != nil {
			return err
		}
		fillDex(primary, dex)
		return nil
	}
	if !needs {
		return nil
	}
	works, err := p.secondary.search(ctx, primary.Title, true)
	if err != nil {
		return err
	}
	u, _ := url.Parse(primary.URL)
	slug := ""
	if u != nil {
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) >= 2 && parts[0] == "series" {
			slug = parts[1]
		}
	}
	for _, work := range works {
		link := work.Attributes.Links["mu"]
		if u, e := url.Parse(manhwa.ProviderURL(link)); e == nil && u.Host != "" {
			parts := strings.Split(strings.Trim(u.Path, "/"), "/")
			if len(parts) >= 2 && parts[0] == "series" {
				link = parts[1]
			} else {
				link = path.Base(u.Path)
			}
		}
		if link == "" || (link != primary.ID && link != slug) {
			continue
		}
		dex, e := dexSnapshot(work)
		if e == nil {
			fillDex(primary, dex)
			return nil
		}
	}
	return nil
}

func fillDex(primary *manhwa.Snapshot, secondary manhwa.Snapshot) {
	primary.MangaDexID = secondary.MangaDexID
	if primary.CoverURL == "" {
		primary.CoverURL = secondary.CoverURL
	}
	if primary.Synopsis == "" {
		primary.Synopsis = secondary.Synopsis
	}
	if primary.Year == "" {
		primary.Year = secondary.Year
	}
	if primary.PublicationStatus == "" {
		primary.PublicationStatus = secondary.PublicationStatus
	}
	if len(primary.Authors) == 0 {
		primary.Authors = secondary.Authors
	}
	if len(primary.Artists) == 0 {
		primary.Artists = secondary.Artists
	}
	if len(primary.AlternativeTitles) == 0 {
		primary.AlternativeTitles = secondary.AlternativeTitles
	}
	if len(primary.Classification.Genres) == 0 {
		primary.Classification.Genres = secondary.Classification.Genres
	}
	if len(primary.Classification.Tags) == 0 {
		primary.Classification.Tags = secondary.Classification.Tags
	}
}

func (p *ManhwaCascade) Groups(ctx context.Context, id string) ([]manhwa.Source, error) {
	if manhwa.IsDex(id) {
		return nil, nil
	}
	return p.primary.Groups(ctx, id)
}
func (p *ManhwaCascade) Latest(ctx context.Context, id, group string) (*int, error) {
	return p.primary.Latest(ctx, id, group)
}

func (p *ManhwaCascade) Ratings(ctx context.Context, id string) ([]manhwa.RatingBucket, error) {
	return p.primary.Ratings(ctx, id)
}

func (p *ManhwaCascade) DexAvailability(ctx context.Context, id, language string) (*int, error) {
	if !manhwa.ValidDexID(id) || strings.TrimSpace(language) == "" || len(language) > 35 {
		return nil, failure("request", "ficha o idioma de MangaDex inválido")
	}
	query := url.Values{"translatedLanguage[]": {strings.ToLower(strings.TrimSpace(language))}}
	var data struct {
		Result  string
		Volumes map[string]struct {
			Chapters map[string]struct {
				Chapter string
				Count   int
			}
		}
	}
	if err := p.secondary.get(ctx, "/manga/"+id+"/aggregate?"+query.Encode(), &data); err != nil {
		return nil, err
	}
	if data.Result != "ok" {
		return nil, failure("response", "MangaDex no devolvió una disponibilidad válida")
	}
	var latest *int
	for _, volume := range data.Volumes {
		for _, chapter := range volume.Chapters {
			if chapter.Count > 0 {
				if n := chapterNumber(chapter.Chapter, releaseChapter); n != nil && (latest == nil || *n > *latest) {
					latest = n
				}
			}
		}
	}
	return latest, nil
}
