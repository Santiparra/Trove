package desktop

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storygraph"
)

// StartWorker resumes active reviews. A result is committed only if its row,
// destination and library still match; interrupted lookups remain pending.
func StartStoryGraphWorker(ctx context.Context, s *StoryGraph, books *catalog.Service, remote *novelcatalog.Service, local *novels.Service, network *providers.NetworkPolicy) <-chan struct{} {
	resolver := &storyResolver{books: books, novels: remote, localNovels: local, network: network}
	s.resolver = resolver
	done := make(chan struct{})
	go func() {
		defer close(done)
		timer := time.NewTicker(time.Second)
		defer timer.Stop()
		cache := map[string]storygraph.Match{}
		lastReview := ""
		for {
			select {
			case <-ctx.Done():
				return
			case <-timer.C:
			}
			s.library.gate.RLock()
			epoch := s.library.dataEpoch
			review, err := s.store.StoryGraphReview(ctx)
			closing := s.library.closing
			if closing {
				s.library.gate.RUnlock()
				return
			}
			if err != nil || review == nil || review.Queue != "running" {
				s.library.gate.RUnlock()
				continue
			}
			key := fmt.Sprintf("%d/%s", epoch, review.ID)
			if lastReview != key {
				clear(cache)
				lastReview = key
			}
			row, medium, ok := nextStoryTarget(review, resolver.network.LocalOnly(), time.Now().Unix())
			if !ok {
				s.library.gate.RUnlock()
				continue
			}
			request, cancel := context.WithTimeout(ctx, 30*time.Second)
			s.processing.Store(&storyJob{id: review.ID, epoch: epoch, target: storygraph.Processing{Number: row.Number, Medium: medium}, cancel: cancel})
			s.library.gate.RUnlock()
			match := s.resolveStoryRow(request, row, medium, cache)
			cancel()
			s.processing.Store(nil)
			if ctx.Err() != nil {
				return
			}
			_ = s.finishStoryTarget(ctx, epoch, review.ID, row, medium, match)
		}
	}()
	return done
}

func nextStoryTarget(review *storygraph.Review, offline bool, now int64) (storygraph.Row, string, bool) {
	var retry storygraph.Row
	var retryMedium string
	for _, row := range review.Rows {
		for _, medium := range []string{"books", "light-novels"} {
			match := row.Matches[medium]
			if !row.Includes(medium) {
				continue
			}
			if match.State == "" {
				return row, medium, true
			}
			if retryMedium == "" && match.State == "waiting" && !offline && match.RetryAt <= now {
				retry, retryMedium = row, medium
			}
		}
	}
	return retry, retryMedium, retryMedium != ""
}

func (s *StoryGraph) resolveStoryRow(ctx context.Context, row storygraph.Row, medium string, cache map[string]storygraph.Match) storygraph.Match {
	if row.ISBN == "" {
		return needsReview("Sin ISBN fiable: buscá el destino o elegí añadir sin catálogo.")
	}
	local, err := s.localTargets(ctx, medium, row.ISBN, true)
	if err != nil {
		return waitCatalog("No se pudo revisar la biblioteca local.")
	}
	if len(local) == 1 {
		return ready(local[0])
	}
	if len(local) > 1 {
		return needsReview("Hay varias coincidencias locales por ISBN.", local...)
	}
	if s.resolver.network.LocalOnly() {
		return waitCatalog("Modo solo local: consulta de catálogo en espera.")
	}
	key := medium + "/" + row.ISBN
	if hit, ok := cache[key]; ok {
		return hit
	}
	match := s.resolver.catalogISBN(ctx, medium, row.ISBN)
	if match.State != "waiting" && len(cache) < 2000 {
		cache[key] = match
	}
	return match
}

var staleStoryTarget = errors.New("la revisión cambió")

func (s *StoryGraph) finishStoryTarget(ctx context.Context, epoch uint64, id string, expected storygraph.Row, medium string, match storygraph.Match) error {
	s.library.gate.Lock()
	defer s.library.gate.Unlock()
	if s.library.dataEpoch != epoch || s.library.closing || ctx.Err() != nil {
		return staleStoryTarget
	}
	_, err := s.store.ChangeStoryGraphReview(ctx, func(review *storygraph.Review) (*storygraph.Review, error) {
		if review == nil || review.ID != id || review.Queue != "running" {
			return nil, staleStoryTarget
		}
		for i := range review.Rows {
			row := &review.Rows[i]
			if row.Number == expected.Number && row.Includes(medium) && row.Destination == expected.Destination && row.Matches[medium].State == expected.Matches[medium].State && row.Matches[medium].RetryAt == expected.Matches[medium].RetryAt {
				if row.Matches == nil {
					row.Matches = map[string]storygraph.Match{}
				}
				row.Matches[medium] = match
				return review, nil
			}
		}
		return nil, staleStoryTarget
	})
	return err
}

func (s *StoryGraph) SetQueue(id, state string) (*storygraph.Review, error) {
	if state != "paused" && state != "running" {
		return nil, errors.New("estado de cola inválido")
	}
	return s.change(id, func(review *storygraph.Review) error {
		review.Queue = state
		if state == "running" {
			for i := range review.Rows {
				for medium, match := range review.Rows[i].Matches {
					if match.State == "waiting" {
						match.RetryAt = 0
						review.Rows[i].Matches[medium] = match
					}
				}
			}
		}
		return nil
	})
}

func (s *StoryGraph) Decide(id string, number int, medium string, target storygraph.Target) (*storygraph.Review, error) {
	if s.resolver == nil || (medium != "books" && medium != "light-novels") || target.Volume < 0 || target.Volume > 10000 || len(target.Title) > 1024 {
		return nil, errors.New("destino inválido")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	s.library.gate.RLock()
	epoch := s.library.dataEpoch
	s.library.gate.RUnlock()
	match := ready(target)
	switch target.Kind {
	case "discard":
		match = storygraph.Match{State: "discarded"}
	case "manual":
		if medium == "light-novels" && (strings.TrimSpace(target.Title) == "" || target.Volume < 1) {
			return nil, errors.New("indicá el nombre de la novela y el número de volumen")
		}
	case "local", "local-novel":
		s.library.gate.RLock()
		var err error
		if medium == "books" {
			if target.Kind != "local" {
				err = errors.New("destino inválido")
			} else {
				service, e := s.library.scoped(medium, false)
				err = e
				if err == nil {
					book, e := service.Get(ctx, target.ID)
					err = e
					target.Title = book.Title
				}
			}
		} else {
			n, e := s.resolver.localNovels.Get(ctx, target.ID)
			err = e
			target.Title = n.Title
			if target.Volume < 1 {
				err = errors.New("indicá el número de volumen")
			}
		}
		s.library.gate.RUnlock()
		if err != nil {
			return nil, err
		}
	case "hardcover", "ranobedb":
		if s.resolver.network.LocalOnly() {
			return nil, errors.New("Modo solo local activo")
		}
		if target.Kind == "hardcover" && medium == "books" {
			snapshot, err := s.resolver.books.Resolve(ctx, target.ID)
			if err != nil {
				return nil, err
			}
			target.Title = snapshot.Edition.Title
		} else if target.Kind == "ranobedb" && medium == "light-novels" && target.Volume > 0 {
			series, err := s.resolver.novels.Series(ctx, target.ID)
			if err != nil {
				return nil, err
			}
			pub, err := s.resolver.novels.Resolve(ctx, series, target.Volume, target.ReleaseID)
			if err != nil {
				return nil, err
			}
			if target.BookID != "" && target.BookID != pub.BookID {
				return nil, errors.New("cambió el volumen de catálogo; volvé a seleccionarlo")
			}
			target.BookID = pub.BookID
			target.Title = series.Title
			target.ReleaseID = pub.ReleaseID
		} else {
			return nil, errors.New("destino inválido")
		}
	default:
		return nil, errors.New("decisión inválida")
	}
	return s.change(id, func(review *storygraph.Review) error {
		if s.library.dataEpoch != epoch {
			return staleStoryTarget
		}
		for i := range review.Rows {
			row := &review.Rows[i]
			if row.Number == number && row.Includes(medium) {
				if row.Matches == nil {
					row.Matches = map[string]storygraph.Match{}
				}
				row.Matches[medium] = match
				return nil
			}
		}
		return staleStoryTarget
	})
}
