// Package myanimelist reads MAL list exports and maps personal data to Trove.
package myanimelist

import (
	"bufio"
	"compress/gzip"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type Row struct {
	Number       int      `json:"number"`
	MALID        string   `json:"malID"`
	Title        string   `json:"title"`
	Status       string   `json:"status"`
	ChaptersRead *int     `json:"chaptersRead"`
	VolumesRead  *int     `json:"volumesRead"`
	Rating       *float64 `json:"rating"`
	Comments     string   `json:"comments"`
	Tags         []string `json:"tags"`
	StartedOn    string   `json:"startedOn"`
	FinishedOn   string   `json:"finishedOn"`
}

// SourceKey is independent of row order, title, progress and destination.
func (r Row) SourceKey() string { return "myanimelist:manga:" + r.MALID }

type exportRow struct {
	ID       string `xml:"manga_mangadb_id"`
	Title    string `xml:"manga_title"`
	Status   string `xml:"my_status"`
	Chapters string `xml:"my_read_chapters"`
	Volumes  string `xml:"my_read_volumes"`
	Score    string `xml:"my_score"`
	Comments string `xml:"my_comments"`
	Tags     string `xml:"my_tags"`
	Started  string `xml:"my_start_date"`
	Finished string `xml:"my_finish_date"`
}

// Parse accepts the reading-list XML or its gzip representation. Account data
// and descriptive totals are deliberately not retained.
func Parse(input io.Reader) ([]Row, error) {
	return parseExport(input, "manga", func(r exportRow, n int) (Row, error) { return r.normalize(n) }, func(r Row) string { return r.MALID })
}

func parseExport[Raw, Row any](input io.Reader, element string, normalize func(Raw, int) (Row, error), identity func(Row) string) ([]Row, error) {
	wire := &io.LimitedReader{R: input, N: storygraph.MaxFileBytes + 1}
	buffer := bufio.NewReader(wire)
	var source io.Reader = buffer
	if magic, _ := buffer.Peek(2); len(magic) == 2 && magic[0] == 0x1f && magic[1] == 0x8b {
		gz, err := gzip.NewReader(buffer)
		if err != nil {
			return nil, errors.New("invalid MyAnimeList gzip export")
		}
		defer gz.Close()
		source = gz
	}
	plain := &io.LimitedReader{R: source, N: storygraph.MaxFileBytes + 1}
	dec := xml.NewDecoder(plain)
	dec.CharsetReader = func(label string, r io.Reader) (io.Reader, error) {
		if strings.EqualFold(label, "utf-8") {
			return r, nil
		}
		return nil, errors.New("unsupported XML encoding")
	}
	var rows []Row
	seen := map[string]bool{}
	root, closed := false, false
	for {
		t, err := dec.Token()
		if wire.N == 0 || plain.N == 0 {
			return nil, errors.New("MyAnimeList export exceeds the import size limit")
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, errors.New("invalid MyAnimeList XML export")
		}
		switch v := t.(type) {
		case xml.StartElement:
			if !root && v.Name == (xml.Name{Local: "myanimelist"}) {
				root = true
				continue
			}
			if !root || closed {
				return nil, errors.New("expected a MyAnimeList reading-list export")
			}
			switch v.Name {
			case xml.Name{Local: "myinfo"}:
				if dec.Skip() != nil {
					return nil, errors.New("invalid MyAnimeList export header")
				}
			case xml.Name{Local: element}:
				if len(rows) >= storygraph.MaxRows {
					return nil, errors.New("MyAnimeList export exceeds the row limit")
				}
				var raw Raw
				if dec.DecodeElement(&raw, &v) != nil {
					return nil, errors.New("invalid MyAnimeList reading-list row")
				}
				r, err := normalize(raw, len(rows)+1)
				if err != nil {
					return nil, fmt.Errorf("MyAnimeList row %d: %w", len(rows)+1, err)
				}
				if id := identity(r); seen[id] {
					return nil, fmt.Errorf("MyAnimeList row %d: duplicate catalog ID", len(rows)+1)
				} else {
					seen[id] = true
				}
				rows = append(rows, r)
			default:
				return nil, errors.New("expected a MyAnimeList reading-list export")
			}
		case xml.EndElement:
			closed = true
		case xml.CharData:
			if strings.TrimSpace(string(v)) != "" {
				return nil, errors.New("unexpected text outside MyAnimeList rows")
			}
		case xml.Directive:
			return nil, errors.New("XML declarations other than the XML header are not supported")
		}
	}
	if !closed || len(rows) == 0 {
		return nil, errors.New("MyAnimeList export has no reading-list rows")
	}
	return rows, nil
}

func (raw exportRow) normalize(number int) (Row, error) {
	id, err := strconv.ParseUint(strings.TrimSpace(raw.ID), 10, 64)
	title := strings.TrimSpace(raw.Title)
	if err != nil || id == 0 || title == "" {
		return Row{}, errors.New("a catalog ID and title are required")
	}
	chapters, err := optionalCount(raw.Chapters, manga.MaxProgress)
	if err != nil {
		return Row{}, fmt.Errorf("chapters read: %w", err)
	}
	volumes, err := optionalCount(raw.Volumes, manga.MaxProgress)
	if err != nil {
		return Row{}, fmt.Errorf("volumes read: %w", err)
	}
	score, err := optionalCount(raw.Score, 10)
	if err != nil {
		return Row{}, fmt.Errorf("personal score: %w", err)
	}
	var rating *float64
	if score != nil && *score != 0 {
		value := float64(*score)
		rating = &value
	}
	return Row{number, strconv.FormatUint(id, 10), title, localStatus(raw.Status), chapters, volumes, rating,
		strings.TrimSpace(raw.Comments), storygraph.Terms(raw.Tags), sourceDate(raw.Started), sourceDate(raw.Finished)}, nil
}

func optionalCount(raw string, max int) (*int, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < 0 || n > max {
		return nil, errors.New("expected a nonnegative whole number within range")
	}
	return &n, nil
}

func sourceDate(raw string) string {
	value := storygraph.Date(strings.TrimSpace(raw))
	if value < "0001-01-01" || value > "9999-12-31" {
		return ""
	}
	return value
}

func localStatus(raw string) string {
	switch storygraph.Fold(raw) {
	case "reading":
		return "reading"
	case "completed":
		return "read"
	case "on-hold":
		return "paused"
	case "dropped":
		return "did-not-finish"
	default:
		return "to-read"
	}
}
