package manhwa

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/classification"
)

const MaxChapter = 1000000
const MaxCoverBytes = 1 << 20

var ErrNotFound = errors.New("el manhwa no existe; actualizá la biblioteca")

type Entry struct {
	Owned               bool                 `json:"owned,omitempty"`
	AdultEdition        bool                 `json:"adultEdition,omitempty"`
	ReadingLocation     string               `json:"readingLocation,omitempty"`
	Catalog             *Snapshot            `json:"catalog,omitempty"`
	TranslationGroupID  string               `json:"translationGroupId,omitempty"`
	ReleaseCheck        *ReleaseCheck        `json:"releaseCheck,omitempty"`
	ID                  string               `json:"id"`
	Title               string               `json:"title"`
	AlternativeTitles   []string             `json:"alternativeTitles"`
	Authors             []string             `json:"authors"`
	Artists             []string             `json:"artists"`
	Synopsis            string               `json:"synopsis"`
	Cover               string               `json:"cover,omitempty"`
	PublicationStatus   string               `json:"publicationStatus"`
	Classification      classification.Input `json:"classification"`
	Status              string               `json:"status"`
	Chapter             int                  `json:"chapter"`
	OriginalChapters    *int                 `json:"originalChapters"`
	TranslatedChapter   *int                 `json:"translatedChapter"`
	TranslationLanguage string               `json:"translationLanguage"`
	TranslationSource   string               `json:"translationSource"`
	Rating              *float64             `json:"rating"`
	Notes               string               `json:"notes"`
	Favorite            bool                 `json:"favorite"`
	StartedOn           string               `json:"startedOn"`
	FinishedOn          string               `json:"finishedOn"`
}

func (e Entry) Validate() error {
	if len(e.ReadingLocation) > 2048 {
		return errors.New("el lugar de lectura supera el límite de texto")
	}
	if e.Catalog != nil {
		if err := e.Catalog.Validate(); err != nil {
			return err
		}
	}
	if e.TranslationGroupID != "" && (!ValidCatalogID(e.TranslationGroupID) || e.Catalog == nil) {
		return errors.New("grupo de traducción inválido")
	}
	if c := e.ReleaseCheck; c != nil {
		if e.TranslationGroupID == "" || (c.Chapter != nil && (*c.Chapter < 0 || *c.Chapter > MaxChapter)) {
			return errors.New("comprobación de traducción inválida")
		}
		if _, err := time.Parse(time.RFC3339Nano, c.CheckedAt); err != nil {
			return errors.New("fecha de comprobación inválida")
		}
	}
	if strings.TrimSpace(e.ID) == "" || strings.TrimSpace(e.Title) == "" || len(e.Title) > 512 {
		return errors.New("indicá un título de hasta 512 bytes")
	}
	if e.Status != "caught-up" && !books.ValidStatus(e.Status) {
		return errors.New("estado de lectura inválido")
	}
	switch e.PublicationStatus {
	case "", "ongoing", "completed", "hiatus", "cancelled":
	default:
		return errors.New("estado de publicación inválido")
	}
	if e.Chapter < 0 || e.Chapter > MaxChapter {
		return errors.New("capítulo leído fuera de rango")
	}
	for _, count := range []*int{e.OriginalChapters, e.TranslatedChapter} {
		if count != nil && (*count < 0 || *count > MaxChapter) {
			return errors.New("cantidad de capítulos fuera de rango")
		}
	}
	if e.TranslationLanguage == "" || len(e.TranslationLanguage) > 35 || len(e.TranslationSource) > 2048 {
		return errors.New("idioma o fuente de traducción inválidos")
	}
	if len(e.Synopsis) > 64000 || len(e.Notes) > 64000 {
		return errors.New("sinopsis o notas demasiado largas")
	}
	for _, list := range [][]string{e.AlternativeTitles, e.Authors, e.Artists} {
		if len(list) > 100 {
			return errors.New("demasiados nombres o títulos alternativos")
		}
		for _, name := range list {
			if strings.TrimSpace(name) == "" || len(name) > 512 {
				return errors.New("nombre o título alternativo inválido")
			}
		}
	}
	if len(e.Classification.Hidden) > 0 {
		return errors.New("la clasificación manual no admite exclusiones de catálogo")
	}
	if _, err := classification.Normalize(e.Classification); err != nil {
		return err
	}
	if e.StartedOn != "" {
		if _, err := time.Parse(time.DateOnly, e.StartedOn); err != nil {
			return errors.New("fecha de inicio inválida")
		}
	}
	if e.FinishedOn != "" {
		if _, err := time.Parse(time.DateOnly, e.FinishedOn); err != nil || (e.StartedOn != "" && e.FinishedOn < e.StartedOn) {
			return errors.New("fecha de finalización inválida")
		}
	}
	if err := (books.Cycle{ID: e.ID, Status: "read", Rating: e.Rating}).Validate(); err != nil {
		return err
	}
	return ValidateCover(e.Cover)
}

// ValidateCover checks the format and size of a user-supplied cover.
func ValidateCover(cover string) error {
	if cover == "" {
		return nil
	}
	header, content, ok := strings.Cut(cover, ",")
	if !ok || (header != "data:image/png;base64" && header != "data:image/jpeg;base64") || len(content) > base64.StdEncoding.EncodedLen(MaxCoverBytes) {
		return errors.New("elegí una portada PNG o JPG de hasta 1 MB")
	}
	data, err := base64.StdEncoding.Strict().DecodeString(content)
	if err != nil || len(data) > MaxCoverBytes {
		return errors.New("portada inválida")
	}
	config, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || header != "data:image/"+format+";base64" || config.Width < 1 || config.Height < 1 || config.Width > 4096 || config.Height > 4096 {
		return errors.New("portada inválida o mayor de 4096 píxeles por lado")
	}
	return nil
}

type Repository interface {
	ListManhwa(context.Context) ([]Entry, error)
	GetManhwa(context.Context, string) (Entry, error)
	SaveManhwa(context.Context, Entry, bool) error
	DeleteManhwa(context.Context, string) error
}
type Service struct{ repo Repository }

func NewService(repo Repository) *Service                    { return &Service{repo: repo} }
func (s *Service) List(ctx context.Context) ([]Entry, error) { return s.repo.ListManhwa(ctx) }
func (s *Service) Get(ctx context.Context, id string) (Entry, error) {
	return s.repo.GetManhwa(ctx, id)
}
func (s *Service) Delete(ctx context.Context, id string) error { return s.repo.DeleteManhwa(ctx, id) }
func (s *Service) Save(ctx context.Context, e Entry) (Entry, error) {
	create := e.ID == ""
	if create {
		e.ID = rand.Text()
		if e.Status == "" {
			e.Status = "to-read"
		}
	}
	e.Title = strings.TrimSpace(e.Title)
	e.TranslationLanguage = strings.TrimSpace(e.TranslationLanguage)
	if e.TranslationLanguage == "" {
		e.TranslationLanguage = "en"
	}
	e.TranslationSource = strings.TrimSpace(e.TranslationSource)
	if create {
		e.Catalog, e.ReleaseCheck, e.TranslationGroupID = nil, nil, ""
	} else {
		current, err := s.Get(ctx, e.ID)
		if err != nil {
			return Entry{}, err
		}
		e.Catalog, e.ReleaseCheck, e.TranslationGroupID = current.Catalog, current.ReleaseCheck, current.TranslationGroupID
		applyStatusTransition(&e, current.Status, e.Status, time.Now().Format(time.DateOnly))
		if e.TranslationLanguage != current.TranslationLanguage || e.TranslationSource != current.TranslationSource {
			e.TranslationGroupID, e.ReleaseCheck = "", nil
		}
	}
	var err error
	e.Classification, err = classification.Normalize(e.Classification)
	if err != nil {
		return Entry{}, err
	}
	return s.persist(ctx, e, create)
}

func (s *Service) Link(ctx context.Context, e Entry, snapshot Snapshot) (Entry, error) {
	create := e.ID == ""
	if create {
		e = Entry{ID: rand.Text(), Title: snapshot.Title, Status: "to-read", TranslationLanguage: "en"}
	}
	if e.Catalog == nil || e.Catalog.ID != snapshot.ID {
		items, err := s.List(ctx)
		if err != nil {
			return Entry{}, err
		}
		for _, item := range items {
			if item.ID != e.ID && item.Catalog != nil && (item.Catalog.ID == snapshot.ID || (snapshot.MangaDexID != "" && item.Catalog.MangaDexID == snapshot.MangaDexID)) {
				return Entry{}, errors.New("esa obra de catálogo ya está vinculada a otro manhwa")
			}
		}
		e.TranslationGroupID, e.ReleaseCheck = "", nil
	}
	e.Catalog = &snapshot
	return s.persist(ctx, e, create)
}

func (s *Service) FollowGroup(ctx context.Context, id, group string) (Entry, error) {
	e, err := s.Get(ctx, id)
	if err != nil {
		return Entry{}, err
	}
	if group == e.TranslationGroupID {
		return e, nil
	}
	if group != "" {
		if !strings.EqualFold(e.TranslationLanguage, "en") {
			return Entry{}, errors.New("el seguimiento por grupo solo está disponible para traducciones al inglés")
		}
		found := false
		if e.Catalog != nil {
			for _, source := range e.Catalog.Groups {
				if source.ID == group {
					found = true
					e.TranslationSource = source.Name
					break
				}
			}
		}
		if !found {
			return Entry{}, errors.New("elegí un grupo de la ficha vinculada")
		}
	}
	e.TranslationGroupID, e.ReleaseCheck = group, nil
	return s.persist(ctx, e, false)
}

func (s *Service) RecordCheck(ctx context.Context, expected Entry, check ReleaseCheck) error {
	e, err := s.Get(ctx, expected.ID)
	if err != nil {
		return err
	}
	if e.Status != "caught-up" || e.Catalog == nil || e.Catalog.ID != expected.Catalog.ID || e.TranslationGroupID != expected.TranslationGroupID || e.TranslationLanguage != expected.TranslationLanguage {
		return nil
	}
	if e.ReleaseCheck != nil && e.ReleaseCheck.Chapter != nil && (check.Chapter == nil || *check.Chapter < *e.ReleaseCheck.Chapter) {
		check.Chapter = e.ReleaseCheck.Chapter
	}
	e.ReleaseCheck = &check
	_, err = s.persist(ctx, e, false)
	return err
}
func (s *Service) SetChapter(ctx context.Context, id string, chapter int) (Entry, error) {
	e, err := s.repo.GetManhwa(ctx, id)
	if err != nil {
		return Entry{}, err
	}
	e.Chapter = chapter
	return s.persist(ctx, e, false)
}
func (s *Service) SetStatus(ctx context.Context, id, status string) (Entry, error) {
	e, err := s.repo.GetManhwa(ctx, id)
	if err != nil {
		return Entry{}, err
	}
	applyStatusTransition(&e, e.Status, status, time.Now().Format(time.DateOnly))
	return s.persist(ctx, e, false)
}

func applyStatusTransition(e *Entry, previous, status, today string) {
	if previous != status {
		if status == "reading" && e.StartedOn == "" && (e.FinishedOn == "" || today <= e.FinishedOn) {
			e.StartedOn = today
		}
		if status == "read" {
			if e.FinishedOn == "" && e.StartedOn <= today {
				e.FinishedOn = today
			}
			state, total := e.PublicationStatus, e.OriginalChapters
			if e.Catalog != nil {
				if state == "" {
					state = e.Catalog.PublicationStatus
				}
				if total == nil {
					total = e.Catalog.OriginalChapters
				}
			}
			if state == "completed" && total != nil && *total > 0 {
				e.Chapter = *total
			}
		}
	}
	e.Status = status
}
func (s *Service) persist(ctx context.Context, e Entry, create bool) (Entry, error) {
	if err := e.Validate(); err != nil {
		return Entry{}, err
	}
	if err := s.repo.SaveManhwa(ctx, e, create); err != nil {
		return Entry{}, err
	}
	return e, nil
}
