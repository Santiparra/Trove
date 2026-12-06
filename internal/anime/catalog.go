package anime

import (
	"strconv"
	"strings"

	"github.com/Santiparra/Trove/internal/catalog"
)

type CatalogEntry struct {
	Provider        string    `json:"provider"`
	ID              string    `json:"id"`
	MALID           string    `json:"malID,omitempty"`
	Title           string    `json:"title"`
	Format          string    `json:"format"`
	Total           *int      `json:"total,omitempty"`
	CoverURL        string    `json:"coverURL,omitempty"`
	Synopsis        string    `json:"synopsis,omitempty"`
	Status          string    `json:"status,omitempty"`
	Year            int       `json:"year,omitempty"`
	Studios         []string  `json:"studios,omitempty"`
	Genres          []string  `json:"genres,omitempty"`
	Themes          []string  `json:"themes,omitempty"`
	Aliases         []string  `json:"aliases,omitempty"`
	CommunityRating string    `json:"communityRating,omitempty"`
	CommunityVotes  int       `json:"communityVotes,omitempty"`
	Related         []Related `json:"related,omitempty"`
}

type Related struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
}

func ValidID(id string) bool {
	n, err := strconv.ParseUint(id, 10, 64)
	return err == nil && n > 0 && strconv.FormatUint(n, 10) == id
}

func (e CatalogEntry) Valid() bool {
	return (e.Provider == "kitsu" || e.Provider == "shikimori") && ValidID(e.ID) && (e.MALID == "" || ValidID(e.MALID)) && strings.TrimSpace(e.Title) != "" && (e.Total == nil || *e.Total > 0) && catalog.ValidCoverURL(e.CoverURL)
}
