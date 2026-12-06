package providers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/anime"
)

type AnimeCatalog struct {
	http         *http.Client
	network      *NetworkPolicy
	kitsu, shiki animeEndpoint
}

type animeEndpoint struct {
	base     string
	pace     pace
	cooldown time.Time // guarded by pace.mu
}

func NewAnimeCatalog(network *NetworkPolicy) *AnimeCatalog {
	c := &AnimeCatalog{http: client(), network: network,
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
	ep.pace.mu.Lock()
	blocked := ep.cooldown.After(time.Now())
	ep.pace.mu.Unlock()
	if blocked {
		return failure("rate-limit", "anime catalog is temporarily rate limited")
	}
	if err := ep.pace.wait(ctx); err != nil {
		return err
	}
	ep.pace.mu.Lock()
	blocked = ep.cooldown.After(time.Now())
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
		CanonicalTitle, Subtype string
		EpisodeCount            *int
		PosterImage             struct{ Small string }
	}
}

func (k kitsuAnime) entry(malID string) anime.CatalogEntry {
	return anime.CatalogEntry{Provider: "kitsu", ID: k.ID, MALID: malID, Title: k.Attributes.CanonicalTitle, Format: k.Attributes.Subtype, Total: animeTotal(k.Attributes.EpisodeCount), CoverURL: k.Attributes.PosterImage.Small}
}

func animeTotal(n *int) *int {
	if n != nil && *n > 0 {
		return n
	}
	return nil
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
						return e, nil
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
			return e, nil
		}
	case "shikimori":
		items, err := c.shikimori(ctx, "ids", id)
		if err != nil {
			return anime.CatalogEntry{}, err
		}
		if len(items) == 1 && items[0].ID == id {
			return items[0], nil
		}
	}
	return anime.CatalogEntry{}, failure("missing", "no verified anime catalog match")
}

func (c *AnimeCatalog) shikimori(ctx context.Context, arg, value string) ([]anime.CatalogEntry, error) {
	query := `query($value: String!) { animes(` + arg + `: $value, limit: 12) { id malId name english kind episodes poster { originalUrl } } }`
	body, err := json.Marshal(map[string]any{"query": query, "variables": map[string]string{"value": value}})
	if err != nil {
		return nil, err
	}
	var result struct {
		Errors []json.RawMessage
		Data   struct {
			Animes []struct {
				ID, MALID, Name, English, Kind string
				Episodes                       *int
				Poster                         struct{ OriginalURL string }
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
		e := anime.CatalogEntry{Provider: "shikimori", ID: v.ID, MALID: v.MALID, Title: title, Format: v.Kind, Total: animeTotal(v.Episodes), CoverURL: v.Poster.OriginalURL}
		if e.Valid() {
			items = append(items, e)
		}
	}
	return items, nil
}
