package providers

import (
	"context"
	"errors"
	"math"
	"strings"

	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/manhwa"
)

type MangaCatalog struct {
	dex     *MangaDex
	updates *MangaUpdates
}

func NewMangaCatalog(dex *MangaDex, updates *MangaUpdates) *MangaCatalog {
	return &MangaCatalog{dex, updates}
}

func (m *MangaCatalog) Search(ctx context.Context, query string) ([]manga.Candidate, error) {
	query = strings.TrimSpace(query)
	if len([]rune(query)) < 2 || len(query) > 250 {
		return nil, errors.New("Enter a manga search between 2 and 250 characters")
	}
	works, primaryErr := m.dex.searchLanguage(ctx, query, false, "ja")
	items := []manga.Candidate{}
	if primaryErr == nil {
		for _, work := range works {
			c := manga.Candidate{Provider: manga.MangaDex, ID: work.ID, Title: dexText(work.Attributes.Title)}
			if work.Attributes.OriginalLanguage == "ja" && c.Valid() {
				items = append(items, c)
			}
		}
	}
	if len(items) > 0 {
		return items, nil
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	other, err := m.updates.searchType(ctx, query, "Manga")
	if err != nil {
		return nil, errors.Join(primaryErr, err)
	}
	for _, c := range other {
		items = append(items, manga.Candidate{Provider: manga.MangaUpdates, ID: c.ID, Title: c.Title})
	}
	if len(items) == 0 && primaryErr != nil {
		return nil, primaryErr
	}
	return items, nil
}

func (m *MangaCatalog) Detail(ctx context.Context, candidate manga.Candidate) (manga.Snapshot, error) {
	if !candidate.Valid() {
		return manga.Snapshot{}, errors.New("Invalid manga catalog entry")
	}
	var raw manhwa.Snapshot
	var err error
	switch candidate.Provider {
	case manga.MangaDex:
		raw, err = m.dex.detailLanguage(ctx, candidate.ID, "ja")
	case manga.MangaUpdates:
		raw, err = m.updates.detailType(ctx, candidate.ID, "Manga")
	}
	if err != nil {
		return manga.Snapshot{}, err
	}
	candidate.Title = raw.Title
	s := manga.Snapshot{Candidate: candidate, Authors: raw.Authors, Artists: raw.Artists, CoverURL: raw.CoverURL, Synopsis: raw.Synopsis, Year: raw.Year, PublicationStatus: raw.PublicationStatus, Rating: raw.Rating, FetchedAt: raw.FetchedAt}
	s.AlternativeTitles = raw.AlternativeTitles
	s.EnglishTitle, s.Votes = raw.EnglishTitle, raw.Votes
	if len(raw.Classification.Genres)+len(raw.Classification.Tags) > 0 {
		s.Classification = &raw.Classification
	}
	if candidate.Provider == manga.MangaDex {
		var stats struct {
			Statistics map[string]struct {
				Rating struct {
					Average      *float64
					Distribution map[string]int
				}
			}
		}
		if err := m.dex.get(ctx, "/statistics/manga/"+candidate.ID, &stats); err == nil {
			if score := stats.Statistics[candidate.ID].Rating.Average; score != nil && !math.IsNaN(*score) && *score >= 0 && *score <= 10 {
				s.Rating = score
				for _, count := range stats.Statistics[candidate.ID].Rating.Distribution {
					if count > 0 && count <= math.MaxInt-s.Votes {
						s.Votes += count
					}
				}
			}
		}
	}
	return s, s.Validate()
}
