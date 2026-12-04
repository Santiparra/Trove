package manga

import (
	"context"
	"errors"
	"math"
	"regexp"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/classification"
)

const MangaDex = "mangadex"
const MangaUpdates = "mangaupdates"

var uuid = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
var numericID = regexp.MustCompile(`^[1-9][0-9]{0,17}$`)

type Candidate struct {
	Provider string `json:"provider"`
	ID       string `json:"id"`
	Title    string `json:"title"`
}

func (c Candidate) Valid() bool {
	return strings.TrimSpace(c.Title) != "" && ((c.Provider == MangaDex && uuid.MatchString(c.ID)) || (c.Provider == MangaUpdates && numericID.MatchString(c.ID)))
}

type Snapshot struct {
	Candidate
	EnglishTitle      string                `json:"englishTitle,omitempty"`
	Votes             int                   `json:"votes,omitempty"`
	Classification    *classification.Input `json:"classification,omitempty"`
	AlternativeTitles []string              `json:"alternativeTitles,omitempty"`
	Authors           []string              `json:"authors"`
	Artists           []string              `json:"artists"`
	CoverURL          string                `json:"coverURL"`
	Synopsis          string                `json:"synopsis"`
	Year              string                `json:"year"`
	PublicationStatus string                `json:"publicationStatus"`
	Rating            *float64              `json:"rating"`
	FetchedAt         string                `json:"fetchedAt"`
}

func (s Snapshot) Validate() error {
	if s.Classification != nil {
		if _, err := classification.Normalize(*s.Classification); err != nil {
			return err
		}
	}
	if !s.Candidate.Valid() || !catalog.ValidCoverURL(s.CoverURL) || (s.Rating != nil && (math.IsNaN(*s.Rating) || *s.Rating < 0 || *s.Rating > 10)) {
		return errors.New("Invalid manga catalog entry")
	}
	if _, err := time.Parse(time.RFC3339Nano, s.FetchedAt); err != nil {
		return errors.New("Invalid manga catalog timestamp")
	}
	return nil
}

func (s *Service) Link(ctx context.Context, id string, snapshot Snapshot) (Entry, error) {
	if err := snapshot.Validate(); err != nil {
		return Entry{}, err
	}
	items, err := s.List(ctx)
	if err != nil {
		return Entry{}, err
	}
	for _, e := range items {
		if e.ID != id && e.Catalog != nil && e.Catalog.Provider == snapshot.Provider && e.Catalog.ID == snapshot.ID {
			return Entry{}, errors.New("This manga is already linked in your library")
		}
	}
	if id == "" {
		return s.createLinked(ctx, snapshot)
	}
	e, err := s.Get(ctx, id)
	if err != nil {
		return Entry{}, err
	}
	if old := e.Catalog; old != nil && old.Provider == snapshot.Provider && old.ID == snapshot.ID {
		if snapshot.EnglishTitle == "" {
			snapshot.EnglishTitle = old.EnglishTitle
		}
		if snapshot.Classification == nil {
			snapshot.Classification = old.Classification
		}
		if len(snapshot.AlternativeTitles) == 0 {
			snapshot.AlternativeTitles = old.AlternativeTitles
		}
		if snapshot.CoverURL == "" {
			snapshot.CoverURL = old.CoverURL
		}
		if snapshot.Synopsis == "" {
			snapshot.Synopsis = old.Synopsis
		}
		if snapshot.Year == "" {
			snapshot.Year = old.Year
		}
		if snapshot.PublicationStatus == "" {
			snapshot.PublicationStatus = old.PublicationStatus
		}
		if snapshot.Rating == nil {
			snapshot.Rating = old.Rating
			snapshot.Votes = old.Votes
		}
		if len(snapshot.Authors) == 0 {
			snapshot.Authors = old.Authors
		}
		if len(snapshot.Artists) == 0 {
			snapshot.Artists = old.Artists
		}
	}
	e.Catalog = &snapshot
	return s.persist(ctx, e, false)
}
