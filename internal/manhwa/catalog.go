package manhwa

import (
	"errors"
	"math"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/classification"
)

var catalogID = regexp.MustCompile(`^[1-9][0-9]{0,17}$`)

func ValidCatalogID(id string) bool { return catalogID.MatchString(id) }

type Source struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	URL      string `json:"url"`
	Language string `json:"language"`
	Notes    string `json:"notes"`
}

type Candidate struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

type Snapshot struct {
	Candidate
	Year              string               `json:"year,omitempty"`
	URL               string               `json:"url"`
	CoverURL          string               `json:"coverURL"`
	AlternativeTitles []string             `json:"alternativeTitles"`
	Authors           []string             `json:"authors"`
	Artists           []string             `json:"artists"`
	Synopsis          string               `json:"synopsis"`
	PublicationStatus string               `json:"publicationStatus"`
	PublicationNotes  string               `json:"publicationNotes"`
	OriginalChapters  *int                 `json:"originalChapters"`
	Classification    classification.Input `json:"classification"`
	Rating            *float64             `json:"rating"`
	Votes             int                  `json:"votes"`
	Official          []Source             `json:"official"`
	Groups            []Source             `json:"groups"`
	FetchedAt         string               `json:"fetchedAt"`
}

type ReleaseCheck struct {
	Chapter   *int   `json:"chapter"`
	CheckedAt string `json:"checkedAt"`
}

func ProviderURL(value string) string {
	u, err := url.Parse(value)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || !strings.EqualFold(u.Hostname(), "www.mangaupdates.com") {
		return ""
	}
	return value
}

func (s Snapshot) Validate() error {
	if !ValidCatalogID(s.ID) || strings.TrimSpace(s.Title) == "" || !catalog.ValidCoverURL(s.CoverURL) {
		return errors.New("ficha de MangaUpdates inválida")
	}
	if s.URL != "" && ProviderURL(s.URL) == "" {
		return errors.New("enlace de MangaUpdates inválido")
	}
	if _, err := time.Parse(time.RFC3339Nano, s.FetchedAt); err != nil {
		return errors.New("fecha de catálogo inválida")
	}
	if s.Rating != nil && (math.IsNaN(*s.Rating) || *s.Rating < 0 || *s.Rating > 10 || s.Votes <= 0) {
		return errors.New("valoración de catálogo inválida")
	}
	if s.OriginalChapters != nil && (*s.OriginalChapters < 0 || *s.OriginalChapters > MaxChapter) {
		return errors.New("cantidad de capítulos de catálogo inválida")
	}
	for _, entries := range [][]Source{s.Official, s.Groups} {
		for _, source := range entries {
			if !ValidCatalogID(source.ID) || strings.TrimSpace(source.Name) == "" || (source.URL != "" && ProviderURL(source.URL) == "") {
				return errors.New("fuente de MangaUpdates inválida")
			}
		}
	}
	_, err := classification.Normalize(s.Classification)
	return err
}
