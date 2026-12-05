// Package novels owns novel-level progress and independent volume records.
package novels

import (
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/classification"
	"github.com/Santiparra/Trove/internal/novelcatalog"
)

const MaxVolumes = 10000

var ErrNotFound = errors.New("la novela no existe; actualizá la biblioteca")

type Volume struct {
	Classification          *classification.Input     `json:"classification,omitempty"`
	EffectiveClassification *classification.Set       `json:"effectiveClassification,omitempty"`
	Label                   string                    `json:"label,omitempty"`
	Catalog                 *novelcatalog.Publication `json:"catalog,omitempty"`
	ID                      string                    `json:"id"`
	Number                  int                       `json:"number"`
	Title                   string                    `json:"title"`
	Description             string                    `json:"description"`
	Edition                 books.Edition             `json:"edition"`
	Cycle                   books.Cycle               `json:"cycle"`
	History                 []books.Cycle             `json:"history,omitempty"`
	Notes                   string                    `json:"notes"`
	Favorite                bool                      `json:"favorite"`
}
type Novel struct {
	Classification          *classification.Input `json:"classification,omitempty"`
	EffectiveClassification *classification.Set   `json:"effectiveClassification,omitempty"`
	RatingMode              string                `json:"ratingMode,omitempty"`
	Rating                  *float64              `json:"rating,omitempty"`
	Readings                []ReadingRun          `json:"readings,omitempty"`
	ActiveRunID             string                `json:"activeRunID,omitempty"`
	ActiveVolumeID          string                `json:"activeVolumeID,omitempty"`
	PreviousStatus          string                `json:"previousStatus,omitempty"`
	StatusChangedAt         string                `json:"statusChangedAt,omitempty"`
	Catalog                 *novelcatalog.Series  `json:"catalog,omitempty"`
	ID                      string                `json:"id"`
	Title                   string                `json:"title"`
	Authors                 []string              `json:"authors"`
	Status                  string                `json:"status"`
	Total                   *int                  `json:"total"`
	Completed               *int                  `json:"completed"`
	Notes                   string                `json:"notes"`
	Favorite                bool                  `json:"favorite"`
	AddedOn                 string                `json:"addedOn"`
	Volumes                 []Volume              `json:"volumes"`
}
type Input struct {
	StartAtVolume    int      `json:"startAtVolume,omitempty"`
	FillEarlier      bool     `json:"fillEarlier,omitempty"`
	ProgressVolumeID string   `json:"progressVolumeID,omitempty"`
	ProgressBookID   string   `json:"progressBookID,omitempty"`
	ID               string   `json:"id"`
	Title            string   `json:"title"`
	Authors          []string `json:"authors"`
	Status           string   `json:"status"`
	Total            *int     `json:"total"`
	Completed        *int     `json:"completed"`
	Notes            string   `json:"notes"`
	Favorite         bool     `json:"favorite"`
	AddedOn          string   `json:"addedOn"`
}
type VolumeInput struct {
	Label       string `json:"label,omitempty"`
	ID          string `json:"id"`
	Number      int    `json:"number"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Language    string `json:"language"`
	Format      string `json:"format"`
	Identifier  string `json:"identifier"`
	Owned       bool   `json:"owned"`
	Favorite    bool   `json:"favorite"`
	Notes       string `json:"notes"`
	StartedOn   string `json:"startedOn"`
	FinishedOn  string `json:"finishedOn"`
}

func validDate(value string) bool {
	if value == "" {
		return true
	}
	_, err := time.Parse("2006-01-02", value)
	return err == nil
}
func (n *Novel) Canonicalize() {
	if n.Catalog != nil && n.Catalog.Authors == nil {
		n.Catalog.Authors = []novelcatalog.Author{}
	}
	if n.Authors == nil {
		n.Authors = []string{}
	}
	if n.Volumes == nil {
		n.Volumes = []Volume{}
	}
	for i := range n.Volumes {
		if p := n.Volumes[i].Catalog; p != nil {
			if p.Sources == nil {
				p.Sources = map[string]novelcatalog.Source{}
			}
			if p.Warnings == nil {
				p.Warnings = []string{}
			}
		}
		if n.Volumes[i].Edition.Identifiers == nil {
			n.Volumes[i].Edition.Identifiers = []catalog.Identifier{}
		}
	}
	sort.Slice(n.Volumes, func(i, j int) bool { return n.Volumes[i].Number < n.Volumes[j].Number })
}

const StatusCaughtUp = "caught-up"

func ValidStatus(status string) bool { return status == StatusCaughtUp || books.ValidStatus(status) }

// Reading cycles describe a reading, not whether a series has new publications.
func cycleStatus(status string) string {
	if status == StatusCaughtUp {
		return "paused"
	}
	return status
}

func (n Novel) Validate() error {
	if n.Classification != nil {
		if _, err := classification.Normalize(*n.Classification); err != nil {
			return err
		}
	}
	for _, v := range n.Volumes {
		if v.Classification != nil {
			if _, err := classification.Normalize(*v.Classification); err != nil {
				return err
			}
		}
	}
	if err := validateRating(n.RatingMode, n.Rating); err != nil {
		return err
	}
	if n.StatusChangedAt != "" {
		if _, err := time.Parse(time.RFC3339Nano, n.StatusChangedAt); err != nil {
			return errors.New("fecha de cambio de estado inválida")
		}
	}
	if n.Catalog != nil {
		if err := n.Catalog.Validate(); err != nil {
			return err
		}
	}
	if n.Volumes == nil {
		return errors.New("falta la colección de volúmenes de la novela")
	}
	if strings.TrimSpace(n.ID) == "" || strings.TrimSpace(n.Title) == "" || !ValidStatus(n.Status) || !validDate(n.AddedOn) {
		return errors.New("identidad, título, estado o fecha de novela inválidos")
	}
	if n.Total != nil && (*n.Total < 1 || *n.Total > MaxVolumes) {
		return errors.New("el total debe estar entre 1 y 10000, o ser desconocido")
	}
	if n.Completed != nil && (*n.Completed < 0 || *n.Completed > MaxVolumes || (n.Total != nil && *n.Completed > *n.Total)) {
		return errors.New("el progreso no puede superar el total ni ser negativo")
	}
	if n.Run() == nil && n.Status == "read" && n.Total != nil && (n.Completed == nil || *n.Completed != *n.Total) {
		return errors.New("una novela leída con total conocido debe tener progreso completo")
	}
	if n.Status == "reading" && n.NextNumber() == 0 {
		return errors.New("la lectura activa requiere progreso conocido y un volumen pendiente")
	}
	ids, numbers, editionIDs, cycleIDs := map[string]bool{}, map[int]bool{}, map[string]bool{}, map[string]bool{}
	for _, v := range n.Volumes {
		if v.Catalog != nil {
			if err := v.Catalog.Validate(); err != nil {
				return err
			}
			if n.Catalog == nil || v.Catalog.SeriesID != n.Catalog.ID || v.Catalog.Number != v.Number {
				return errors.New("el vínculo del volumen no pertenece a esta novela")
			}
			ref, ok := n.Catalog.Ref(v.Number)
			if !ok || ref.ID != v.Catalog.BookID {
				return errors.New("el orden del catálogo contradice el volumen local")
			}
		}
		if v.ID == "" || ids[v.ID] || v.Number < 1 || v.Number > MaxVolumes || numbers[v.Number] || (n.Total != nil && v.Number > *n.Total) {
			return errors.New("identidad o número de volumen inválido o duplicado")
		}
		ids[v.ID], numbers[v.Number] = true, true
		if editionIDs[v.Edition.ID] || cycleIDs[v.Cycle.ID] {
			return errors.New("identidades de edición o ciclo duplicadas")
		}
		editionIDs[v.Edition.ID], cycleIDs[v.Cycle.ID] = true, true
		if v.Edition.ID == "" || v.Cycle.ID == "" || !books.ValidFormat(v.Edition.Format) || !books.ValidStatus(v.Cycle.Status) || !validDate(v.Cycle.StartedOn) || !validDate(v.Cycle.FinishedOn) || (v.Cycle.StartedOn != "" && v.Cycle.FinishedOn != "" && v.Cycle.FinishedOn < v.Cycle.StartedOn) {
			return errors.New("edición o fechas del volumen inválidas")
		}
		if err := v.Cycle.Validate(); err != nil {
			return err
		}
		if v.Cycle.RatingAutomatic {
			return errors.New("el puntaje de volumen debe ser personal")
		}
		for _, c := range v.History {
			if c.RatingAutomatic {
				return errors.New("el puntaje histórico de volumen debe ser personal")
			}
			if cycleIDs[c.ID] {
				return errors.New("identidad de lectura duplicada")
			}
			cycleIDs[c.ID] = true
			if err := c.Validate(); err != nil {
				return err
			}
		}
		if v.Edition.Catalog != nil {
			return errors.New("las publicaciones de novelas deben usar su propio vínculo de catálogo")
		}
		for _, id := range v.Edition.Identifiers {
			if !catalog.ValidIdentifier(id) {
				return errors.New("identificador de volumen inválido")
			}
		}
		if n.Run() == nil && n.Completed != nil {
			if v.Number <= *n.Completed && !v.HasCompleted() {
				return errors.New("el historial contradice el progreso completado")
			}
		}
	}
	if n.Run() == nil && n.Completed != nil {
		for number := 1; number <= *n.Completed; number++ {
			if !numbers[number] {
				return errors.New("faltan los registros del progreso histórico conocido")
			}
		}
	}
	if err := n.validateReadings(); err != nil {
		return err
	}
	return nil
}
func (n Novel) NextNumber() int {
	if n.ActiveVolumeID != "" {
		for _, v := range n.Volumes {
			if v.ID == n.ActiveVolumeID {
				return v.Number
			}
		}
	}
	if run := n.Run(); run != nil {
		if n.Status == "read" || n.Completed == nil || *n.Completed >= len(run.VolumeIDs) {
			return 0
		}
		id := run.VolumeIDs[*n.Completed]
		for _, v := range n.Volumes {
			if v.ID == id {
				return v.Number
			}
		}
		return 0
	}
	if n.Completed == nil || n.Status == "read" || (n.Total != nil && *n.Completed >= *n.Total) {
		return 0
	}
	return *n.Completed + 1
}
