package desktop

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type StoryManualChoice struct {
	Number int    `json:"number"`
	Title  string `json:"title"`
	Volume int    `json:"volume"`
}

func (s *StoryGraph) DecideManualBatch(id, medium string, choices []StoryManualChoice) (*storygraph.Review, error) {
	if (medium != "books" && medium != "light-novels") || len(choices) == 0 || len(choices) > storygraph.MaxRows {
		return nil, errors.New("destino inválido")
	}
	targets := make(map[int]storygraph.Target, len(choices))
	for _, choice := range choices {
		title := strings.TrimSpace(choice.Title)
		if medium == "light-novels" && (title == "" || len(title) > 1024 || choice.Volume < 1 || choice.Volume > 10000) {
			return nil, errors.New("indicá el nombre de la novela y el número de volumen")
		}
		targets[choice.Number] = storygraph.Target{Kind: "manual", Title: title, Volume: choice.Volume}
	}
	return s.change(id, func(review *storygraph.Review) error {
		matched := 0
		for i := range review.Rows {
			row := &review.Rows[i]
			target, wanted := targets[row.Number]
			if !wanted {
				continue
			}
			state := row.Matches[medium].State
			if !row.Includes(medium) || (state != "" && state != "review" && state != "waiting") {
				return staleStoryTarget
			}
			if medium == "books" {
				target.Title, target.Volume = row.Fields["title"], 0
			}
			if row.Matches == nil {
				row.Matches = map[string]storygraph.Match{}
			}
			row.Matches[medium] = ready(target)
			matched++
		}
		if matched != len(choices) {
			return staleStoryTarget
		}
		return nil
	})
}

type StoryTargetDetails struct {
	Target      storygraph.Target `json:"target"`
	Authors     []string          `json:"authors,omitempty"`
	CoverURL    string            `json:"coverURL,omitempty"`
	PublishedOn string            `json:"publishedOn,omitempty"`
	Publisher   string            `json:"publisher,omitempty"`
	Language    string            `json:"language,omitempty"`
	Format      string            `json:"format,omitempty"`
	ISBN        string            `json:"isbn,omitempty"`
	VolumeTitle string            `json:"volumeTitle,omitempty"`
}

func (s *StoryGraph) PreviewTarget(medium string, target storygraph.Target) (StoryTargetDetails, error) {
	if s.resolver == nil {
		return StoryTargetDetails{}, errors.New("catálogo de importación no disponible")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	d := StoryTargetDetails{Target: target}
	fillBook := func(snapshot catalog.Snapshot) {
		d.CoverURL, d.PublishedOn, d.Publisher = snapshot.CoverURL, snapshot.Edition.PublishedOn, snapshot.Edition.Publisher
	}
	switch {
	case target.Kind == "local" && medium == "books":
		book, err := s.library.GetBook(target.ID, medium)
		if err != nil {
			return d, err
		}
		d.Target.Title, d.Authors, d.Language, d.Format, d.ISBN = book.Title, book.Authors, book.Edition.Language, book.Edition.Format, book.Edition.Identifier
		if book.Edition.Catalog != nil {
			fillBook(*book.Edition.Catalog)
		}
	case (target.Kind == "local" || target.Kind == "local-novel") && medium == "light-novels" && target.Volume > 0:
		s.library.gate.RLock()
		novel, err := s.resolver.localNovels.Get(ctx, target.ID)
		s.library.gate.RUnlock()
		if err != nil {
			return d, err
		}
		d.Target.Title, d.Authors = novel.Title, novel.Authors
		if novel.Catalog != nil {
			d.CoverURL = novel.Catalog.CoverURL
		}
		for _, v := range novel.Volumes {
			if v.Number != target.Volume {
				continue
			}
			d.VolumeTitle = v.Title
			if v.Catalog != nil && v.Catalog.CoverURL != "" {
				d.CoverURL = v.Catalog.CoverURL
			}
			break
		}
	case target.Kind == "hardcover" && medium == "books":
		if s.resolver.network.LocalOnly() {
			return d, errors.New("Modo solo local activo")
		}
		snapshot, err := s.resolver.books.Resolve(ctx, target.ID)
		if err != nil {
			return d, err
		}
		fillBook(snapshot)
		d.Target.Title, d.Authors, d.Language, d.Format, d.ISBN = snapshot.Edition.Title, snapshot.Work.Authors, snapshot.Edition.Language, snapshot.Edition.Format, catalog.PreferredISBN(snapshot.Identifiers)
	case target.Kind == "ranobedb" && medium == "light-novels" && target.Volume > 0:
		if s.resolver.network.LocalOnly() {
			return d, errors.New("Modo solo local activo")
		}
		series, err := s.resolver.novels.Series(ctx, target.ID)
		if err != nil {
			return d, err
		}
		pub, err := s.resolver.novels.Resolve(ctx, series, target.Volume, target.ReleaseID)
		if err != nil {
			return d, err
		}
		if target.BookID != "" && target.BookID != pub.BookID {
			return d, errors.New("cambió el volumen de catálogo; volvé a seleccionarlo")
		}
		d.Target.Title, d.Target.BookID, d.Target.ReleaseID = series.Title, pub.BookID, pub.ReleaseID
		d.VolumeTitle, d.CoverURL = pub.Title, pub.CoverURL
		if d.CoverURL == "" {
			d.CoverURL = series.CoverURL
		}
		for _, a := range series.Authors {
			d.Authors = append(d.Authors, a.Name)
		}
	default:
		return d, errors.New("destino inválido")
	}
	return d, nil
}
