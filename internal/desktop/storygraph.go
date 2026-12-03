package desktop

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"

	"github.com/Santiparra/Trove/internal/storygraph"
)

type storyGraphStore interface {
	StoryGraphReview(context.Context) (*storygraph.Review, error)
	ChangeStoryGraphReview(context.Context, func(*storygraph.Review) (*storygraph.Review, error)) (*storygraph.Review, error)
	StoryGraphApplication(context.Context, string, string, string, map[int]storygraph.Material) (storygraph.Applied, error)
}

type StoryGraph struct {
	processing atomic.Pointer[storyJob]
	plansMu    sync.Mutex
	plans      map[string]storyApplication
	resolver   *storyResolver
	store      storyGraphStore
	library    *Library
	pick       func() (string, error)
}

type storyJob struct {
	id     string
	epoch  uint64
	target storygraph.Processing
	cancel context.CancelFunc
}

func NewStoryGraph(store storyGraphStore, library *Library, pick func() (string, error)) *StoryGraph {
	return &StoryGraph{store: store, library: library, pick: pick}
}

func (s *StoryGraph) Current() (*storygraph.Review, error) {
	s.library.gate.RLock()
	defer s.library.gate.RUnlock()
	review, err := s.store.StoryGraphReview(context.Background())
	if review != nil && review.Queue == "running" {
		if job := s.processing.Load(); job != nil && job.id == review.ID && job.epoch == s.library.dataEpoch {
			for _, row := range review.Rows {
				if row.Number == job.target.Number && row.Includes(job.target.Medium) {
					state := row.Matches[job.target.Medium].State
					if state == "" || state == "waiting" {
						review.Processing = &job.target
					}
					break
				}
			}
		}
	}
	return review, err
}

// CloseReview discards the draft only; library writes and import receipts are retained.
func (s *StoryGraph) CloseReview(id string) error {
	s.library.gate.Lock()
	defer s.library.gate.Unlock()
	if s.library.closing {
		return errors.New("Trove se está cerrando")
	}
	_, err := s.store.ChangeStoryGraphReview(context.Background(), func(review *storygraph.Review) (*storygraph.Review, error) {
		if review == nil || review.ID != id {
			return nil, staleStoryTarget
		}
		return nil, nil
	})
	if err == nil {
		if job := s.processing.Load(); job != nil && job.id == id {
			job.cancel()
		}
		s.plansMu.Lock()
		clear(s.plans)
		s.plansMu.Unlock()
	}
	return err
}

// OpenCSV replaces only the review the caller explicitly selected for replacement.
func (s *StoryGraph) OpenCSV(expectedID string) (*storygraph.Review, error) {
	s.library.gate.RLock()
	epoch := s.library.dataEpoch
	s.library.gate.RUnlock()
	path, err := s.pick()
	if err != nil || path == "" {
		return nil, err
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, errors.New("no se pudo abrir el CSV seleccionado")
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return nil, errors.New("elegí un archivo CSV regular")
	}
	review, err := storygraph.Parse(file, filepath.Base(path))
	if err != nil {
		return nil, err
	}
	s.library.gate.Lock()
	defer s.library.gate.Unlock()
	if s.library.closing || epoch != s.library.dataEpoch {
		return nil, errors.New("la biblioteca cambió mientras se abría el archivo")
	}
	return s.store.ChangeStoryGraphReview(context.Background(), func(current *storygraph.Review) (*storygraph.Review, error) {
		if (current == nil && expectedID != "") || (current != nil && current.ID != expectedID) {
			return nil, errors.New("la revisión cambió; volvé a abrir la pantalla")
		}
		return &review, nil
	})
}

func (s *StoryGraph) SetDestinations(id, destination string, numbers []int) (*storygraph.Review, error) {
	if !storygraph.ValidDestination(destination) || len(numbers) == 0 || len(numbers) > storygraph.MaxRows {
		return nil, errors.New("selección de destinos inválida")
	}
	return s.change(id, func(review *storygraph.Review) error {
		wanted := make(map[int]bool, len(numbers))
		for _, number := range numbers {
			wanted[number] = true
		}
		for i := range review.Rows {
			row := &review.Rows[i]
			if wanted[row.Number] {
				row.Destination = destination
				for medium := range row.Matches {
					if !row.Includes(medium) {
						delete(row.Matches, medium)
					}
				}
				delete(wanted, row.Number)
			}
		}
		if len(wanted) != 0 {
			return errors.New("hay filas que no pertenecen a esta revisión")
		}
		return nil
	})
}

func (s *StoryGraph) SetPolicies(id, books, novels string) (*storygraph.Review, error) {
	if !storygraph.ValidPolicy(books) || !storygraph.ValidPolicy(novels) {
		return nil, errors.New("política de importación inválida")
	}
	return s.change(id, func(review *storygraph.Review) error {
		review.BooksPolicy = books
		review.NovelsPolicy = novels
		return nil
	})
}

func (s *StoryGraph) change(id string, update func(*storygraph.Review) error) (*storygraph.Review, error) {
	s.library.gate.Lock()
	defer s.library.gate.Unlock()
	if s.library.closing {
		return nil, errors.New("Trove se está cerrando")
	}
	return s.store.ChangeStoryGraphReview(context.Background(), func(review *storygraph.Review) (*storygraph.Review, error) {
		if review == nil || review.ID != id {
			return nil, errors.New("la revisión cambió; volvé a abrir la pantalla")
		}
		return review, update(review)
	})
}
