// Package manga owns the local manga library and its reading progress.
package manga

import (
	"context"
	"crypto/rand"
	"errors"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/classification"
	"github.com/Santiparra/Trove/internal/manhwa"
)

var ErrNotFound = errors.New("manga entry not found")

const MaxProgress = 1000000

type Entry struct {
	Cover             string               `json:"cover,omitempty"`
	AlternativeTitles []string             `json:"alternativeTitles,omitempty"`
	Synopsis          string               `json:"synopsis,omitempty"`
	PublicationStatus string               `json:"publicationStatus,omitempty"`
	Catalog           *Snapshot            `json:"catalog,omitempty"`
	ID                string               `json:"id"`
	Title             string               `json:"title"`
	Authors           []string             `json:"authors"`
	Artists           []string             `json:"artists"`
	Status            string               `json:"status"`
	Chapter           int                  `json:"chapter"`
	VolumesRead       *int                 `json:"volumesRead"`
	StartedOn         string               `json:"startedOn"`
	FinishedOn        string               `json:"finishedOn"`
	Rating            *float64             `json:"rating"`
	Notes             string               `json:"notes"`
	Favorite          bool                 `json:"favorite"`
	Owned             bool                 `json:"owned"`
	Classification    classification.Input `json:"classification"`
}

func (e Entry) Validate() error {
	switch e.PublicationStatus {
	case "", "ongoing", "completed", "hiatus", "cancelled":
	default:
		return errors.New("invalid manga publication status")
	}
	if err := manhwa.ValidateCover(e.Cover); err != nil {
		return err
	}
	if e.Catalog != nil {
		if err := e.Catalog.Validate(); err != nil {
			return err
		}
	}
	if strings.TrimSpace(e.Title) == "" {
		return errors.New("a manga title is required")
	}
	if e.Chapter < 0 || e.Chapter > MaxProgress || (e.VolumesRead != nil && (*e.VolumesRead < 0 || *e.VolumesRead > MaxProgress)) {
		return errors.New("manga progress must be a nonnegative whole number within range")
	}
	status := e.Status
	if status == "caught-up" {
		status = "reading"
	}
	if err := (books.Cycle{ID: e.ID, Status: status, StartedOn: e.StartedOn, FinishedOn: e.FinishedOn, Rating: e.Rating}).Validate(); err != nil {
		return err
	}
	_, err := classification.Normalize(e.Classification)
	return err
}

type Repository interface {
	ListManga(context.Context) ([]Entry, error)
	GetManga(context.Context, string) (Entry, error)
	SaveManga(context.Context, Entry, bool) error
	DeleteManga(context.Context, string) error
}

type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo: repo} }

func (s *Service) List(ctx context.Context) ([]Entry, error)         { return s.repo.ListManga(ctx) }
func (s *Service) Get(ctx context.Context, id string) (Entry, error) { return s.repo.GetManga(ctx, id) }
func (s *Service) Delete(ctx context.Context, id string) error       { return s.repo.DeleteManga(ctx, id) }

func (s *Service) Save(ctx context.Context, e Entry) (Entry, error) {
	create := e.ID == ""
	e.Catalog = nil
	if !create {
		current, err := s.Get(ctx, e.ID)
		if err != nil {
			return Entry{}, err
		}
		e.Catalog = current.Catalog
	}
	if create {
		e.ID = rand.Text()
		if e.Status == "" {
			e.Status = "to-read"
		}
	}
	e.Title = strings.TrimSpace(e.Title)
	var err error
	e.Classification, err = classification.Normalize(e.Classification)
	if err != nil {
		return Entry{}, err
	}
	return s.persist(ctx, e, create)
}

func (s *Service) createLinked(ctx context.Context, snapshot Snapshot) (Entry, error) {
	return s.persist(ctx, Entry{ID: rand.Text(), Title: snapshot.Title, Authors: snapshot.Authors, Artists: snapshot.Artists, Status: "to-read", Catalog: &snapshot}, true)
}

func (s *Service) SetProgress(ctx context.Context, id string, chapter int, volumes *int) (Entry, error) {
	e, err := s.Get(ctx, id)
	if err != nil {
		return Entry{}, err
	}
	e.Chapter, e.VolumesRead = chapter, volumes
	return s.persist(ctx, e, false)
}

func (s *Service) SetStatus(ctx context.Context, id, status string) (Entry, error) {
	e, err := s.Get(ctx, id)
	if err != nil {
		return Entry{}, err
	}
	if status != e.Status {
		today := time.Now().Format(time.DateOnly)
		if status == "reading" && e.StartedOn == "" && e.FinishedOn == "" {
			e.StartedOn = today
		}
		if status == "read" && e.StartedOn != "" && e.FinishedOn == "" && e.StartedOn <= today {
			e.FinishedOn = today
		}
	}
	e.Status = status
	return s.persist(ctx, e, false)
}

func (s *Service) persist(ctx context.Context, e Entry, create bool) (Entry, error) {
	if err := e.Validate(); err != nil {
		return Entry{}, err
	}
	if err := s.repo.SaveManga(ctx, e, create); err != nil {
		return Entry{}, err
	}
	return e, nil
}
