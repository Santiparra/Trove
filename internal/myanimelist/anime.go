package myanimelist

import (
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/Santiparra/Trove/internal/anime"
	"github.com/Santiparra/Trove/internal/storygraph"
)

// AnimeRow holds the local data that can be carried across even without a catalog match.
type AnimeRow struct {
	MALID, Title, Format, Status string
	Watched, Total, Score        *int
	StartedOn, FinishedOn, Notes string
	Tags                         []string
}

func (r AnimeRow) SourceKey() string { return "myanimelist:anime:" + r.MALID }

func (r AnimeRow) LocalEntry() anime.Entry {
	e := anime.Entry{ID: r.SourceKey(), MALID: r.MALID, Title: r.Title, Format: r.Format, Status: r.Status,
		Watched: r.Watched, Total: r.Total, StartedOn: r.StartedOn, FinishedOn: r.FinishedOn, Notes: r.Notes, Tags: r.Tags}
	if r.Score != nil {
		v := float64(*r.Score)
		e.Rating = &v
	}
	return e
}

type animeExportRow struct {
	ID       string `xml:"series_animedb_id"`
	Title    string `xml:"series_title"`
	Format   string `xml:"series_type"`
	Total    string `xml:"series_episodes"`
	Status   string `xml:"my_status"`
	Watched  string `xml:"my_watched_episodes"`
	Score    string `xml:"my_score"`
	Started  string `xml:"my_start_date"`
	Finished string `xml:"my_finish_date"`
	Notes    string `xml:"my_comments"`
	Tags     string `xml:"my_tags"`
}

func ParseAnime(input io.Reader) ([]AnimeRow, error) {
	return parseExport(input, "anime", normalizeAnime, func(r AnimeRow) string { return r.MALID })
}

func normalizeAnime(raw animeExportRow, _ int) (AnimeRow, error) {
	id, err := strconv.ParseUint(strings.TrimSpace(raw.ID), 10, 64)
	title := strings.TrimSpace(raw.Title)
	if err != nil || id == 0 || title == "" {
		return AnimeRow{}, errors.New("a catalog ID and title are required")
	}
	row := AnimeRow{MALID: strconv.FormatUint(id, 10), Title: title, Format: strings.TrimSpace(raw.Format),
		StartedOn: sourceDate(raw.Started), FinishedOn: sourceDate(raw.Finished), Notes: strings.TrimSpace(raw.Notes), Tags: storygraph.Terms(raw.Tags)}
	switch storygraph.Fold(raw.Status) {
	case "watching":
		row.Status = "watching"
	case "completed":
		row.Status = "watched"
	case "on-hold":
		row.Status = "paused"
	case "dropped":
		row.Status = "did-not-finish"
	default:
		row.Status = "to-watch"
	}
	if row.Watched, err = optionalCount(raw.Watched, 1<<31-1); err != nil {
		return AnimeRow{}, fmt.Errorf("episodes watched: %w", err)
	}
	if row.Total, err = optionalCount(raw.Total, 1<<31-1); err != nil {
		return AnimeRow{}, fmt.Errorf("episode total: %w", err)
	}
	if row.Score, err = optionalCount(raw.Score, 10); err != nil {
		return AnimeRow{}, fmt.Errorf("score: %w", err)
	}
	if row.Total != nil && *row.Total == 0 {
		row.Total = nil
	}
	if row.Score != nil && *row.Score == 0 {
		row.Score = nil
	}
	return row, nil
}
