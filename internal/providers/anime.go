package providers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/Santiparra/Trove/internal/anime"
)

type AnimeCatalog struct {
	http                     *http.Client
	network                  *NetworkPolicy
	kitsu, shiki             animeEndpoint
	kitsuIndex               map[string]string
	kitsuHealth, shikiHealth *monitor
}

type animeEndpoint struct {
	base     string
	pace     pace
	cooldown time.Time // guarded by pace.mu
}

func NewAnimeCatalog(network *NetworkPolicy) *AnimeCatalog {
	c := &AnimeCatalog{http: client(), network: network,
		kitsuHealth: newMonitor("kitsu", "Kitsu", true), shikiHealth: newMonitor("shikimori", "Shikimori", true),
		kitsu: animeEndpoint{base: "https://kitsu.io/api/edge", pace: pace{interval: time.Second}},
		shiki: animeEndpoint{base: "https://shikimori.io/api/graphql", pace: pace{interval: time.Second}}}
	if network != nil {
		network.protect(c.http)
	}
	return c
}

func (c *AnimeCatalog) request(ctx context.Context, ep *animeEndpoint, path, body string, out any) error {
	if c.network != nil && c.network.LocalOnly() {
		return localOnlyError()
	}
	health := c.kitsuHealth
	if ep == &c.shiki {
		health = c.shikiHealth
	}
	return health.run(ctx, ep.pace.wait, func() error { return c.requestAnime(ctx, ep, path, body, out) })
}

func (c *AnimeCatalog) checkKitsu(ctx context.Context) error {
	var result struct{ Data kitsuAnime }
	return c.request(ctx, &c.kitsu, "/anime/1", "", &result)
}

func (c *AnimeCatalog) checkShikimori(ctx context.Context) error {
	_, err := c.shikimori(ctx, "ids", "1")
	return err
}

func (c *AnimeCatalog) requestAnime(ctx context.Context, ep *animeEndpoint, path, body string, out any) error {
	ep.pace.mu.Lock()
	blocked := ep.cooldown.After(time.Now())
	ep.pace.mu.Unlock()
	if blocked {
		return failure("rate-limit", "anime catalog is temporarily rate limited")
	}
	method := http.MethodGet
	if body != "" {
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, ep.base+path, strings.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "application/json")
	if ep == &c.kitsu {
		req.Header.Set("Accept", "application/vnd.api+json")
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	err = responseJSON(resp, out)
	var pe *providerError
	if errors.As(err, &pe) && pe.kind == "rate-limit" {
		ep.pace.mu.Lock()
		if retry := time.Now().Add(pe.retry); retry.After(ep.cooldown) {
			ep.cooldown = retry
		}
		ep.pace.mu.Unlock()
	}
	return err
}

type kitsuAnime struct {
	ID, Type   string
	Attributes struct {
		CanonicalTitle, Subtype, Synopsis, Description                       string
		EpisodeCount                                                         *int
		PosterImage                                                          struct{ Small string }
		Status, StartDate, EndDate, AverageRating, AgeRating, AgeRatingGuide string
		EpisodeLength                                                        int
		Titles                                                               map[string]string
		AbbreviatedTitles                                                    []string
		RatingFrequencies                                                    map[string]json.Number
	}
}

func (k kitsuAnime) entry(malID string) anime.CatalogEntry {
	a := k.Attributes
	e := anime.CatalogEntry{Provider: "kitsu", ID: k.ID, MALID: malID, Title: a.CanonicalTitle, Format: a.Subtype, Total: animeTotal(a.EpisodeCount), CoverURL: a.PosterImage.Small, Synopsis: animeSynopsis(a.Synopsis), Status: a.Status}
	if e.Synopsis == "" {
		e.Synopsis = animeSynopsis(a.Description)
	}
	e.Duration = a.EpisodeLength
	e.AgeRating = strings.TrimSpace(strings.TrimSpace(a.AgeRating + " " + a.AgeRatingGuide))
	if d, err := time.Parse(time.DateOnly, a.StartDate); err == nil {
		e.Year = d.Year()
		e.AiredOn = anime.CatalogDate{Year: d.Year(), Month: int(d.Month()), Day: d.Day()}
	}
	if d, err := time.Parse(time.DateOnly, a.EndDate); err == nil {
		e.ReleasedOn = anime.CatalogDate{Year: d.Year(), Month: int(d.Month()), Day: d.Day()}
	}
	if score, err := strconv.ParseFloat(a.AverageRating, 64); err == nil && score > 0 && score <= 100 {
		e.CommunityRating = strconv.FormatFloat(score/10, 'f', -1, 64) + " / 10 · Kitsu"
		for _, count := range a.RatingFrequencies {
			if n, err := strconv.Atoi(count.String()); err == nil && n > 0 {
				e.CommunityVotes += n
			}
		}
	}
	for _, key := range []string{"en", "en_jp", "en_us", "ja_jp"} {
		e.Aliases = appendAnimeName(e.Aliases, a.Titles[key], e.Title)
	}
	for _, name := range a.AbbreviatedTitles {
		e.Aliases = appendAnimeName(e.Aliases, name, e.Title)
	}
	return e
}

func animeSynopsis(raw string) string {
	text := plain(raw)
	if strings.ContainsFunc(text, func(r rune) bool { return unicode.Is(unicode.Cyrillic, r) }) {
		return ""
	}
	return text
}

func mergeAnimeCatalog(e, s anime.CatalogEntry) anime.CatalogEntry {
	if e.MALID == "" || e.MALID != s.MALID {
		return e
	}
	e = e.WithSupplement(s)
	for _, title := range append(append([]string(nil), s.Aliases...), s.Title) {
		e.Aliases = appendAnimeName(e.Aliases, title, e.Title)
	}
	return e
}

func (c *AnimeCatalog) enrichKitsu(ctx context.Context, e anime.CatalogEntry) anime.CatalogEntry {
	if e.MALID != "" {
		if items, err := c.shikimori(ctx, "ids", e.MALID); err == nil && len(items) == 1 {
			return mergeAnimeCatalog(e, items[0])
		}
	}
	return e
}

func appendAnimeName(names []string, name, title string) []string {
	name = strings.TrimSpace(name)
	if name == "" || strings.EqualFold(name, title) {
		return names
	}
	for _, prior := range names {
		if strings.EqualFold(prior, name) {
			return names
		}
	}
	return append(names, name)
}

func animeTotal(n *int) *int {
	if n != nil && *n > 0 {
		return n
	}
	return nil
}

// ResolveBatch reconciles at most twelve MAL IDs per call. The Kitsu response
// includes the linked anime, so no per-title detail requests are needed.
func (c *AnimeCatalog) ResolveBatch(ctx context.Context, ids []string) (map[string]anime.CatalogEntry, error) {
	if len(ids) == 0 || len(ids) > 12 {
		return nil, errors.New("invalid anime catalog batch size")
	}
	wanted := map[string]bool{}
	for _, id := range ids {
		if !anime.ValidID(id) || wanted[id] {
			return nil, errors.New("invalid anime catalog batch identity")
		}
		wanted[id] = true
	}
	matches, kitsuErr := c.kitsuBatch(ctx, ids, wanted)
	if isLocalOnly(kitsuErr) {
		return nil, kitsuErr
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	items, err := c.shikimori(ctx, "ids", strings.Join(ids, ","))
	if err != nil {
		return matches, err
	}
	count, reverse := map[string]int{}, map[string]int{}
	for _, item := range items {
		count[item.MALID]++
		reverse[item.ID]++
	}
	for _, item := range items {
		if !wanted[item.MALID] || count[item.MALID] != 1 || reverse[item.ID] != 1 {
			continue
		}
		if primary, ok := matches[item.MALID]; ok {
			matches[item.MALID] = mergeAnimeCatalog(primary, item)
		} else {
			matches[item.MALID] = item
		}
	}
	return matches, nil
}

func (c *AnimeCatalog) kitsuBatch(ctx context.Context, ids []string, wanted map[string]bool) (map[string]anime.CatalogEntry, error) {
	var result struct {
		Data []struct {
			Attributes    struct{ ExternalSite, ExternalID string }
			Relationships struct {
				Item struct{ Data struct{ ID, Type string } }
			}
		}
		Included []kitsuAnime
		Meta     struct{ Count int }
	}
	params := url.Values{"filter[externalSite]": {"myanimelist/anime"}, "filter[externalId]": {strings.Join(ids, ",")}, "include": {"item"}, "page[limit]": {"20"}}
	kitsuErr := c.request(ctx, &c.kitsu, "/mappings?"+params.Encode(), "", &result)
	matches := map[string]anime.CatalogEntry{}
	if kitsuErr == nil && result.Meta.Count == len(result.Data) {
		items := map[string]kitsuAnime{}
		for _, item := range result.Included {
			if item.Type == "anime" {
				items[item.ID] = item
			}
		}
		counts, reverse := map[string]int{}, map[string]int{}
		for _, m := range result.Data {
			if m.Attributes.ExternalSite != "myanimelist/anime" {
				continue
			}
			counts[m.Attributes.ExternalID]++
			if ref := m.Relationships.Item.Data; ref.Type == "anime" {
				reverse[ref.ID]++
			}
		}
		for _, m := range result.Data {
			id, ref := m.Attributes.ExternalID, m.Relationships.Item.Data
			if !wanted[id] || m.Attributes.ExternalSite != "myanimelist/anime" || counts[id] != 1 || ref.Type != "anime" || reverse[ref.ID] != 1 {
				continue
			}
			if expected, indexed := c.kitsuIndex[id]; indexed && expected != ref.ID {
				continue
			}
			if entry := items[ref.ID].entry(id); entry.Valid() {
				matches[id] = entry
			}
		}
	}
	return matches, kitsuErr
}

func (c *AnimeCatalog) Search(ctx context.Context, q string) ([]anime.CatalogEntry, error) {
	var data struct{ Data []kitsuAnime }
	params := url.Values{"filter[text]": {q}, "page[limit]": {"12"}}
	err := c.request(ctx, &c.kitsu, "/anime?"+params.Encode(), "", &data)
	var items []anime.CatalogEntry
	if err == nil {
		for _, k := range data.Data {
			if e := k.entry(""); k.Type == "anime" && e.Valid() {
				items = append(items, e)
			}
		}
	}
	if len(items) > 0 {
		return items, nil
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if isLocalOnly(err) {
		return nil, err
	}
	return c.shikimori(ctx, "search", q)
}

// Resolve verifies exact MAL identity across the two catalogs.
func (c *AnimeCatalog) Resolve(ctx context.Context, id string) (anime.CatalogEntry, error) {
	if !anime.ValidID(id) {
		return anime.CatalogEntry{}, errors.New("invalid MyAnimeList anime ID")
	}
	var mappings struct {
		Data []struct {
			ID         string
			Attributes struct{ ExternalSite, ExternalID string }
		}
		Meta struct{ Count int }
	}
	q := url.Values{"filter[externalSite]": {"myanimelist/anime"}, "filter[externalId]": {id}, "page[limit]": {"2"}}
	err := c.request(ctx, &c.kitsu, "/mappings?"+q.Encode(), "", &mappings)
	if err == nil && mappings.Meta.Count == 1 && len(mappings.Data) == 1 {
		m := mappings.Data[0]
		if anime.ValidID(m.ID) && m.Attributes.ExternalSite == "myanimelist/anime" && m.Attributes.ExternalID == id {
			var result struct{ Data kitsuAnime }
			if err := c.request(ctx, &c.kitsu, "/mappings/"+m.ID+"/item", "", &result); err == nil {
				if e := result.Data.entry(id); result.Data.Type == "anime" && e.Valid() {
					if reverse, err := c.kitsuMALID(ctx, e.ID); err == nil && reverse == id {
						return c.enrichKitsu(ctx, e), nil
					}
				}
			}
		}
	}
	if ctx.Err() != nil {
		return anime.CatalogEntry{}, ctx.Err()
	}
	if isLocalOnly(err) {
		return anime.CatalogEntry{}, err
	}
	items, err := c.shikimori(ctx, "ids", id)
	if err != nil {
		return anime.CatalogEntry{}, err
	}
	if len(items) == 1 && items[0].MALID == id {
		return items[0], nil
	}
	return anime.CatalogEntry{}, failure("missing", "no verified anime catalog match")
}

func (c *AnimeCatalog) kitsuMALID(ctx context.Context, id string) (string, error) {
	var result struct {
		Data []struct {
			Attributes struct{ ExternalSite, ExternalID string }
		}
		Meta struct{ Count int }
	}
	if err := c.request(ctx, &c.kitsu, "/anime/"+id+"/mappings?page%5Blimit%5D=20", "", &result); err != nil {
		return "", err
	}
	if result.Meta.Count != len(result.Data) {
		return "", errors.New("incomplete Kitsu mappings")
	}
	idFound := ""
	for _, m := range result.Data {
		a := m.Attributes
		if a.ExternalSite != "myanimelist/anime" {
			continue
		}
		if !anime.ValidID(a.ExternalID) || (idFound != "" && idFound != a.ExternalID) {
			return "", errors.New("ambiguous Kitsu anime mapping")
		}
		idFound = a.ExternalID
	}
	return idFound, nil
}

func (c *AnimeCatalog) Detail(ctx context.Context, provider, id string) (anime.CatalogEntry, error) {
	if !anime.ValidID(id) {
		return anime.CatalogEntry{}, errors.New("invalid anime catalog ID")
	}
	switch provider {
	case "kitsu":
		var result struct{ Data kitsuAnime }
		if err := c.request(ctx, &c.kitsu, "/anime/"+id, "", &result); err != nil {
			return anime.CatalogEntry{}, err
		}
		malID, err := c.kitsuMALID(ctx, id)
		if err != nil {
			return anime.CatalogEntry{}, err
		}
		if e := result.Data.entry(malID); result.Data.Type == "anime" && e.ID == id && e.Valid() {
			return c.enrichKitsu(ctx, e), nil
		}
	case "shikimori":
		items, err := c.shikimori(ctx, "ids", id)
		if err != nil {
			return anime.CatalogEntry{}, err
		}
		if len(items) == 1 && items[0].ID == id {
			e := items[0]
			if e.MALID != "" {
				matches, _ := c.kitsuBatch(ctx, []string{e.MALID}, map[string]bool{e.MALID: true})
				e = mergeAnimeCatalog(e, matches[e.MALID])
			}
			return e, nil
		}
	}
	return anime.CatalogEntry{}, failure("missing", "no verified anime catalog match")
}

func (c *AnimeCatalog) shikimori(ctx context.Context, arg, value string) ([]anime.CatalogEntry, error) {
	fields := `id malId name english kind episodes status airedOn { year month day } score scoresStats { count } synonyms poster { originalUrl }`
	if arg == "ids" {
		fields += ` studios { name } genres { name kind } related { relationKind anime { id name english poster { originalUrl } } } duration episodesAired rating releasedOn { year month day } season isCensored updatedAt`
	}
	query := `query($value: String!) { animes(` + arg + `: $value, limit: 12) { ` + fields + ` } }`
	body, err := json.Marshal(map[string]any{"query": query, "variables": map[string]string{"value": value}})
	if err != nil {
		return nil, err
	}
	var result struct {
		Errors []json.RawMessage
		Data   struct {
			Animes []struct {
				ID, MALID, Name, English, Kind, Status string
				Score                                  json.Number
				Duration, EpisodesAired                int
				Rating, Season, UpdatedAt              string
				IsCensored                             *bool
				ReleasedOn                             anime.CatalogDate
				AiredOn                                anime.CatalogDate
				ScoresStats                            []struct{ Count int }
				Synonyms                               []string
				Studios                                []struct{ Name string }
				Genres                                 []struct{ Name, Kind string }
				Related                                []struct {
					RelationKind string
					Anime        *struct {
						ID, Name, English string
						Poster            struct{ OriginalURL string }
					}
				}
				Episodes *int
				Poster   struct{ OriginalURL string }
			}
		}
	}
	if err := c.request(ctx, &c.shiki, "", string(body), &result); err != nil {
		return nil, err
	}
	if len(result.Errors) > 0 {
		return nil, failure("response", "Shikimori could not resolve the catalog query")
	}
	items := []anime.CatalogEntry{}
	for _, v := range result.Data.Animes {
		title := v.English
		if strings.TrimSpace(title) == "" {
			title = v.Name
		}
		e := anime.CatalogEntry{Provider: "shikimori", ID: v.ID, MALID: v.MALID, Title: title, Format: v.Kind, Total: animeTotal(v.Episodes), CoverURL: v.Poster.OriginalURL, Status: v.Status, Year: v.AiredOn.Year, AiredOn: v.AiredOn, ReleasedOn: v.ReleasedOn, Duration: v.Duration, EpisodesAired: v.EpisodesAired, AgeRating: v.Rating, Season: v.Season, UpdatedAt: v.UpdatedAt, Censored: v.IsCensored}
		if score, err := v.Score.Float64(); err == nil && score > 0 {
			e.CommunityRating = v.Score.String() + " / 10 · Shikimori"
			for _, stat := range v.ScoresStats {
				if stat.Count > 0 {
					e.CommunityVotes += stat.Count
				}
			}
		}
		for _, name := range append(v.Synonyms, v.Name) {
			e.Aliases = appendAnimeName(e.Aliases, name, title)
		}
		for _, s := range v.Studios {
			e.Studios = appendAnimeName(e.Studios, s.Name, "")
		}
		for _, g := range v.Genres {
			if g.Kind == "theme" || g.Kind == "demographic" {
				e.Themes = appendAnimeName(e.Themes, g.Name, "")
			} else {
				e.Genres = appendAnimeName(e.Genres, g.Name, "")
			}
		}
		for _, r := range v.Related {
			if r.Anime != nil && anime.ValidID(r.Anime.ID) {
				name := r.Anime.English
				if name == "" {
					name = r.Anime.Name
				}
				if name != "" {
					e.Related = append(e.Related, anime.Related{ID: r.Anime.ID, Title: name, Kind: r.RelationKind, CoverURL: r.Anime.Poster.OriginalURL})
				}
			}
		}
		if e.Valid() {
			items = append(items, e)
		}
	}
	return items, nil
}
