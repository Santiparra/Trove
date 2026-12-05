package myanimelist

import (
	"errors"
	"strconv"

	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/storygraph"
)

const Manga = "manga"
const Novels = "light-novels"

type ReviewRow struct {
	Row
	Destination  string                      `json:"destination"`
	Matches      map[string]storygraph.Match `json:"matches,omitempty"`
	MangaCatalog *manga.Snapshot             `json:"mangaCatalog,omitempty"`
	NovelCatalog *novelcatalog.Series        `json:"novelCatalog,omitempty"`
}

func (r ReviewRow) Includes(medium string) bool {
	return r.Destination == medium || r.Destination == "both"
}

type Review struct {
	ID           string                 `json:"id"`
	FileName     string                 `json:"fileName"`
	MangaPolicy  string                 `json:"mangaPolicy"`
	NovelsPolicy string                 `json:"novelsPolicy"`
	Queue        string                 `json:"queue"`
	Applied      bool                   `json:"applied"`
	Rows         []ReviewRow            `json:"rows"`
	Processing   *storygraph.Processing `json:"processing,omitempty"`
}

func (r Review) Policy(medium string) string {
	if medium == Manga {
		return r.MangaPolicy
	}
	if medium == Novels {
		return r.NovelsPolicy
	}
	return ""
}

func (r Review) Validate() error {
	if r.ID == "" || r.FileName == "" || !storygraph.ValidPolicy(r.MangaPolicy) || !storygraph.ValidPolicy(r.NovelsPolicy) || len(r.Rows) == 0 || len(r.Rows) > storygraph.MaxRows || (r.Queue != "" && r.Queue != "running" && r.Queue != "paused") || r.Processing != nil {
		return errors.New("invalid MyAnimeList review")
	}
	seen := map[string]bool{}
	for i, row := range r.Rows {
		if row.Number != i+1 || !validID(row.MALID) || row.Title == "" || seen[row.MALID] {
			return errors.New("invalid MyAnimeList row")
		}
		seen[row.MALID] = true
		switch row.Destination {
		case "", Manga, Novels, "both", "discard":
		default:
			return errors.New("invalid MyAnimeList destination")
		}
		for medium, match := range row.Matches {
			if r.Policy(medium) == "" || !row.Includes(medium) || (match.State == "ready") != (match.Target != nil) {
				return errors.New("invalid MyAnimeList match")
			}
			switch match.State {
			case "ready", "review", "waiting", "discarded":
			default:
				return errors.New("invalid MyAnimeList match state")
			}
		}
		if s := row.MangaCatalog; s != nil {
			t := row.Matches[Manga].Target
			if s.Validate() != nil || t == nil || t.Kind != s.Provider || t.ID != s.ID {
				return errors.New("invalid MyAnimeList manga link")
			}
		}
		if s := row.NovelCatalog; s != nil {
			t := row.Matches[Novels].Target
			if s.Validate() != nil || t == nil || t.Kind != "ranobedb-series" || t.ID != s.ID {
				return errors.New("invalid MyAnimeList novel link")
			}
		}
	}
	return nil
}

type Receipt struct {
	Medium string `json:"medium"`
	MALID  string `json:"malID"`
	ID     string `json:"id"`
}

func (r Receipt) Valid() bool {
	return (r.Medium == Manga || r.Medium == Novels) && validID(r.MALID) && r.ID != "" && len(r.ID) <= 128
}

func validID(s string) bool {
	n, err := strconv.ParseUint(s, 10, 64)
	return err == nil && n > 0 && strconv.FormatUint(n, 10) == s
}

func (r Row) LocalID(medium string) string { return r.localID(medium) }
