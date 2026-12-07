package anime

import (
	"strconv"
	"strings"

	"github.com/Santiparra/Trove/internal/catalog"
)

type CatalogEntry struct {
	Provider        string      `json:"provider"`
	ID              string      `json:"id"`
	MALID           string      `json:"malID,omitempty"`
	Title           string      `json:"title"`
	Format          string      `json:"format"`
	Total           *int        `json:"total,omitempty"`
	CoverURL        string      `json:"coverURL,omitempty"`
	Synopsis        string      `json:"synopsis,omitempty"`
	Status          string      `json:"status,omitempty"`
	Year            int         `json:"year,omitempty"`
	Studios         []string    `json:"studios,omitempty"`
	Genres          []string    `json:"genres,omitempty"`
	Themes          []string    `json:"themes,omitempty"`
	Aliases         []string    `json:"aliases,omitempty"`
	CommunityRating string      `json:"communityRating,omitempty"`
	CommunityVotes  int         `json:"communityVotes,omitempty"`
	Related         []Related   `json:"related,omitempty"`
	AiredOn         CatalogDate `json:"airedOn,omitzero"`
	ReleasedOn      CatalogDate `json:"releasedOn,omitzero"`
	Duration        int         `json:"duration,omitempty"`
	EpisodesAired   int         `json:"episodesAired,omitempty"`
	AgeRating       string      `json:"ageRating,omitempty"`
	Season          string      `json:"season,omitempty"`
	UpdatedAt       string      `json:"updatedAt,omitempty"`
	Censored        *bool       `json:"censored,omitempty"`
}

type CatalogDate struct {
	Year  int `json:"year"`
	Month int `json:"month"`
	Day   int `json:"day"`
}

// WithSupplement only combines metadata when both catalogs identify the same anime.
func (e CatalogEntry) WithSupplement(s CatalogEntry) CatalogEntry {
	if e.MALID == "" || e.MALID != s.MALID {
		return e
	}
	if e.Synopsis == "" {
		e.Synopsis = s.Synopsis
	}
	if e.CoverURL == "" {
		e.CoverURL = s.CoverURL
	}
	if e.Format == "" {
		e.Format = s.Format
	}
	if e.Total == nil {
		e.Total = s.Total
	}
	if e.Status == "" {
		e.Status = s.Status
	}
	if e.Year == 0 {
		e.Year = s.Year
	}
	if e.Duration == 0 {
		e.Duration = s.Duration
	}
	if e.EpisodesAired == 0 {
		e.EpisodesAired = s.EpisodesAired
	}
	if e.AgeRating == "" {
		e.AgeRating = s.AgeRating
	}
	if e.Season == "" {
		e.Season = s.Season
	}
	if e.UpdatedAt == "" {
		e.UpdatedAt = s.UpdatedAt
	}
	if e.Censored == nil {
		e.Censored = s.Censored
	}
	if e.AiredOn.Year == 0 {
		e.AiredOn = s.AiredOn
	}
	if e.ReleasedOn.Year == 0 {
		e.ReleasedOn = s.ReleasedOn
	}
	if e.CommunityRating == "" {
		e.CommunityRating, e.CommunityVotes = s.CommunityRating, s.CommunityVotes
	}
	if len(e.Studios) == 0 {
		e.Studios = s.Studios
	}
	if len(e.Genres) == 0 {
		e.Genres = s.Genres
	}
	if len(e.Themes) == 0 {
		e.Themes = s.Themes
	}
	if len(e.Related) == 0 {
		e.Related = s.Related
	}
	if len(e.Aliases) == 0 {
		e.Aliases = s.Aliases
	}
	return e
}

type Related struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Kind     string `json:"kind"`
	CoverURL string `json:"coverURL,omitempty"`
}

func ValidID(id string) bool {
	n, err := strconv.ParseUint(id, 10, 64)
	return err == nil && n > 0 && strconv.FormatUint(n, 10) == id
}

func (e CatalogEntry) Valid() bool {
	return (e.Provider == "kitsu" || e.Provider == "shikimori") && ValidID(e.ID) && (e.MALID == "" || ValidID(e.MALID)) && strings.TrimSpace(e.Title) != "" && (e.Total == nil || *e.Total > 0) && catalog.ValidCoverURL(e.CoverURL)
}
