// Package anime owns local viewing data independently of catalog availability.
package anime

import (
	"errors"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/classification"
)

type Entry struct {
	ID         string        `json:"id"`
	MALID      string        `json:"malID,omitempty"`
	Title      string        `json:"title"`
	Format     string        `json:"format,omitempty"`
	Status     string        `json:"status"`
	Watched    *int          `json:"watched,omitempty"`
	Total      *int          `json:"total,omitempty"`
	Rating     *float64      `json:"rating,omitempty"`
	StartedOn  string        `json:"startedOn,omitempty"`
	FinishedOn string        `json:"finishedOn,omitempty"`
	Notes      string        `json:"notes,omitempty"`
	Tags       []string      `json:"tags,omitempty"`
	Favorite   bool          `json:"favorite,omitempty"`
	UpdatedAt  string        `json:"updatedAt,omitempty"`
	Catalog    *CatalogEntry `json:"catalog,omitempty"`
}

func (e Entry) Validate() error {
	if strings.TrimSpace(e.ID) == "" || len(e.ID) > 128 || strings.TrimSpace(e.Title) == "" {
		return errors.New("anime ID and title are required")
	}
	if e.MALID != "" {
		id, err := strconv.ParseUint(e.MALID, 10, 64)
		if err != nil || id == 0 || strconv.FormatUint(id, 10) != e.MALID {
			return errors.New("invalid MyAnimeList anime ID")
		}
	}
	switch e.Status {
	case "to-watch", "up-next", "watching", "watched", "paused", "did-not-finish", "caught-up", "upcoming":
	default:
		return errors.New("invalid anime viewing status")
	}
	// Catalog totals can be stale and do not constrain imported watch counts.
	if (e.Watched != nil && *e.Watched < 0) || (e.Total != nil && *e.Total <= 0) {
		return errors.New("invalid anime episode count")
	}
	if e.Rating != nil {
		v := *e.Rating
		if math.IsNaN(v) || v < 1 || v > 10 || v*4 != math.Round(v*4) {
			return errors.New("invalid anime rating")
		}
	}
	for _, d := range []string{e.StartedOn, e.FinishedOn} {
		if d != "" {
			if _, err := time.Parse(time.DateOnly, d); err != nil || d < "0001-01-01" {
				return errors.New("invalid anime viewing date")
			}
		}
	}
	if e.Catalog != nil && (!e.Catalog.Valid() || (e.MALID != "" && e.Catalog.MALID != e.MALID)) {
		return errors.New("invalid anime catalog link")
	}
	_, err := classification.Normalize(classification.Input{Tags: e.Tags})
	return err
}
