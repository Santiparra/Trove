package desktop

import (
	"context"
	"errors"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type storyApplication struct {
	id, token string
	epoch     uint64
	materials map[int]storygraph.Material
}

func (s *StoryGraph) InspectImpact(id, medium string) (storygraph.Impact, error) {
	return s.inspectImpact(id, medium, "")
}

// ContinueImpact carries completed lookups and failures forward for this run.
// An explicit InspectImpact retries failed lookups without dropping successes.
func (s *StoryGraph) ContinueImpact(id, medium, token string) (storygraph.Impact, error) {
	if token == "" {
		return storygraph.Impact{}, staleStoryTarget
	}
	return s.inspectImpact(id, medium, token)
}

func (s *StoryGraph) inspectImpact(id, medium, token string) (storygraph.Impact, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	s.library.gate.RLock()
	epoch := s.library.dataEpoch
	r, err := s.store.StoryGraphReview(ctx)
	if err != nil || r == nil || r.ID != id || s.library.closing {
		s.library.gate.RUnlock()
		if err != nil {
			return storygraph.Impact{}, err
		}
		return storygraph.Impact{}, staleStoryTarget
	}
	materials := map[int]storygraph.Material{}
	s.plansMu.Lock()
	prior := s.plans[medium]
	if token != "" && (prior.id != id || prior.epoch != epoch || prior.token != token) {
		s.plansMu.Unlock()
		s.library.gate.RUnlock()
		return storygraph.Impact{}, staleStoryTarget
	}
	if prior.id == id && prior.epoch == epoch {
		for row, v := range prior.materials {
			if v.Issue == "" || token != "" {
				materials[row] = v
			}
		}
	}
	s.plansMu.Unlock()
	initial, err := s.store.StoryGraphApplication(ctx, id, medium, "", materials)
	s.library.gate.RUnlock()
	if err != nil {
		return storygraph.Impact{}, err
	}
	needed := map[int]bool{}
	for _, row := range initial.Impact.Rows {
		if row.NeedsCatalog {
			needed[row.Number] = true
		}
	}
	var materialCtx context.Context
	materialCtx, stop := context.WithTimeout(ctx, 25*time.Second)
	defer stop()
	resolved := map[string]storygraph.Material{}
	seriesCache := map[string]novelcatalog.Series{}
	for _, v := range materials {
		resolved[v.Target] = v
		if v.Series != nil {
			seriesCache[v.Series.ID] = *v.Series
		}
	}
	for _, row := range r.Rows {
		if !needed[row.Number] {
			continue
		}
		t := row.Matches[medium].Target
		if t == nil {
			continue
		}
		key := storygraph.Digest(t)
		v, ok := resolved[key]
		if !ok {
			// A short tail of the shared budget must not turn unattempted rows into failures.
			deadline, _ := materialCtx.Deadline()
			if time.Until(deadline) < 10*time.Second {
				break
			}
			lookup, cancel := context.WithTimeout(materialCtx, 10*time.Second)
			v = s.applicationMaterial(lookup, *t, seriesCache)
			cancel()
			v.Target = key
			resolved[key] = v
		}
		materials[row.Number] = v
	}
	s.library.gate.RLock()
	defer s.library.gate.RUnlock()
	if s.library.closing || s.library.dataEpoch != epoch {
		return storygraph.Impact{}, staleStoryTarget
	}
	final, err := s.store.StoryGraphApplication(ctx, id, medium, "", materials)
	if err != nil {
		return storygraph.Impact{}, err
	}
	s.plansMu.Lock()
	if s.plans == nil {
		s.plans = map[string]storyApplication{}
	}
	s.plans[medium] = storyApplication{id, final.Impact.Token, epoch, materials}
	s.plansMu.Unlock()
	return final.Impact, nil
}

func (s *StoryGraph) Apply(id, medium, token string) (storygraph.Applied, error) {
	if !books.ValidMedium(medium) || token == "" {
		return storygraph.Applied{}, errors.New("revisá el impacto antes de aplicar")
	}
	s.library.gate.Lock()
	defer s.library.gate.Unlock()
	s.plansMu.Lock()
	p := s.plans[medium]
	s.plansMu.Unlock()
	if s.library.closing || p.id != id || p.token != token || p.epoch != s.library.dataEpoch {
		return storygraph.Applied{}, errors.New("revisá de nuevo el impacto antes de aplicar")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	result, err := s.store.StoryGraphApplication(ctx, id, medium, token, p.materials)
	if err == nil && result.Impact.Policy == "replace" {
		s.library.dataEpoch++
	}
	return result, err
}

func (s *StoryGraph) applicationMaterial(ctx context.Context, t storygraph.Target, cache map[string]novelcatalog.Series) storygraph.Material {
	if s.resolver == nil || s.resolver.network.LocalOnly() {
		return storygraph.Material{Issue: "Modo solo local: el catálogo está en espera."}
	}
	if ctx.Err() != nil {
		return storygraph.Material{Issue: "La consulta de catálogo agotó el tiempo de espera."}
	}
	switch t.Kind {
	case "hardcover":
		b, err := s.resolver.books.Resolve(ctx, t.ID)
		if err == nil && b.Edition.ID == t.ID {
			return storygraph.Material{Book: &b}
		}
	case "ranobedb":
		series, ok := cache[t.ID]
		if !ok {
			var err error
			series, err = s.resolver.novels.Series(ctx, t.ID)
			if err != nil {
				break
			}
			cache[t.ID] = series
		}
		pub, err := s.resolver.novels.Resolve(ctx, series, t.Volume, t.ReleaseID)
		if err == nil {
			if (t.BookID != "" && pub.BookID != t.BookID) || (t.ReleaseID != "" && pub.ReleaseID != t.ReleaseID) {
				return storygraph.Material{Issue: "El catálogo cambió; volvé a seleccionar el volumen."}
			}
			return storygraph.Material{Series: &series, Publication: &pub}
		}
	}
	return storygraph.Material{Issue: "No se pudo cargar el destino del catálogo. Volvé a revisar el impacto."}
}
