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

type storyResolver struct {
	books       *catalog.Service
	novels      *novelcatalog.Service
	localNovels *novels.Service
	network     *providers.NetworkPolicy
}

func ready(t storygraph.Target) storygraph.Match { return storygraph.Match{State: "ready", Target: &t} }
func needsReview(detail string, choices ...storygraph.Target) storygraph.Match {
	return storygraph.Match{State: "review", Detail: detail, Choices: choices}
}
func waitCatalog(detail string) storygraph.Match {
	return storygraph.Match{State: "waiting", Detail: detail, RetryAt: time.Now().Add(time.Minute).Unix()}
}

// Local identity is resolved first; text search is for suggestions, never automatic linkage.
func (s *StoryGraph) localTargets(ctx context.Context, medium, query string, exact bool) ([]storygraph.Target, error) {
	s.library.gate.RLock()
	defer s.library.gate.RUnlock()
	targets := []storygraph.Target{}
	if medium == "books" {
		service, err := s.library.scoped(medium, false)
		if err != nil {
			return nil, err
		}
		items, err := service.List(ctx, query)
		if err != nil {
			return nil, err
		}
		for _, b := range items {
			if exact && catalog.ISBN13(b.Edition.Identifier) != query && catalog.PreferredISBN(b.Edition.Identifiers) != query {
				continue
			}
			targets = append(targets, storygraph.Target{Kind: "local", ID: b.ID, Title: b.Title})
			if len(targets) >= 25 {
				break
			}
		}
	} else {
		items, err := s.resolver.localNovels.List(ctx, query, "")
		if err != nil {
			return nil, err
		}
		for _, n := range items {
			if !exact {
				targets = append(targets, storygraph.Target{Kind: "local-novel", ID: n.ID, Title: n.Title})
				if len(targets) >= 25 {
					break
				}
				continue
			}
			for _, v := range n.Volumes {
				if catalog.ISBN13(v.Edition.Identifier) == query || catalog.PreferredISBN(v.Edition.Identifiers) == query || (v.Catalog != nil && v.Catalog.ISBN == query) {
					targets = append(targets, storygraph.Target{Kind: "local", ID: n.ID, Title: n.Title, Volume: v.Number})
				}
				if len(targets) >= 25 {
					return targets, nil
				}
			}
		}
	}
	return targets, nil
}

func (r *storyResolver) catalogISBN(ctx context.Context, medium, isbn string) storygraph.Match {
	if medium == "books" {
		results, err := r.books.SearchISBNEditions(ctx, isbn)
		if err == nil {
			ids := map[string]bool{}
			for _, item := range results {
				if item.MatchedEditionID != "" {
					ids[item.MatchedEditionID] = true
				}
			}
			if len(ids) > 1 {
				return needsReview("Hardcover devolvió varias ediciones para ese ISBN.")
			}
			for id := range ids {
				snapshot, e := r.books.Resolve(ctx, id)
				if e != nil {
					err = e
					break
				}
				if catalog.PreferredISBN(snapshot.Identifiers) == isbn {
					return ready(storygraph.Target{Kind: "hardcover", ID: id, Title: snapshot.Edition.Title})
				}
				return needsReview("La edición encontrada no confirma el ISBN del CSV.")
			}
		}
		extra, e := r.books.ISBNEvidence(ctx, isbn)
		if extra.EditionID != "" {
			return needsReview("Open Library reconoce el ISBN, pero falta confirmar la edición de Hardcover.", storygraph.Target{Kind: "evidence", ID: extra.EditionID, Title: "Open Library · " + isbn})
		}
		if (err != nil && !providers.CatalogMissing(err)) || (e != nil && !providers.CatalogMissing(e)) {
			return waitCatalog("No se pudo confirmar el ISBN. Se reintentará la consulta.")
		}
		return needsReview("No se encontró una edición fiable por ISBN.")
	}
	results, err := r.novels.Search(ctx, isbn, "", 1)
	if err != nil {
		return waitCatalog("RanobeDB no está disponible para esta consulta.")
	}
	if len(results.Items) != 1 {
		return needsReview("No se pudo identificar una única novela y volumen por ISBN.")
	}
	item := results.Items[0]
	if item.MatchedBookID == "" || item.MatchedReleaseID == "" {
		return needsReview("El resultado no confirma una publicación concreta.")
	}
	series, err := r.novels.Series(ctx, item.ID)
	if err != nil {
		return waitCatalog("No se pudo comprobar la serie en RanobeDB.")
	}
	for _, v := range series.Books {
		if v.ID == item.MatchedBookID {
			pub, err := r.novels.Resolve(ctx, series, v.Number, item.MatchedReleaseID)
			if err != nil {
				return waitCatalog("No se pudo verificar la publicación de RanobeDB.")
			}
			if pub.ISBN == isbn {
				return ready(storygraph.Target{Kind: "ranobedb", ID: series.ID, Volume: v.Number, BookID: pub.BookID, ReleaseID: pub.ReleaseID, Title: series.Title})
			}
		}
	}
	return needsReview("RanobeDB no confirmó el ISBN y volumen de la fila.")
}

func (s *StoryGraph) FindTargets(medium, query string, remote bool) ([]storygraph.Target, error) {
	query = strings.TrimSpace(query)
	if (medium != "books" && medium != "light-novels") || len(query) < 2 || len(query) > 300 || s.resolver == nil {
		return nil, errors.New("búsqueda inválida")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if !remote {
		return s.localTargets(ctx, medium, query, false)
	}
	if s.resolver.network.LocalOnly() {
		return nil, errors.New("Modo solo local activo")
	}
	targets := []storygraph.Target{}
	if medium == "books" {
		hits, err := s.resolver.books.Search(ctx, query)
		if err != nil {
			return nil, err
		}
		for _, hit := range hits.Works {
			targets = append(targets, storygraph.Target{Kind: "hardcover-work", ID: hit.ID, Title: hit.Title})
			if len(targets) >= 15 {
				break
			}
		}
	} else {
		hits, err := s.resolver.novels.Search(ctx, query, "", 1)
		if err != nil {
			return nil, err
		}
		for _, hit := range hits.Items {
			targets = append(targets, storygraph.Target{Kind: "ranobedb-series", ID: hit.ID, Title: hit.Title})
		}
	}
	return targets, nil
}

func (s *StoryGraph) TargetEditions(kind, id string) ([]storygraph.Target, error) {
	if s.resolver == nil {
		return nil, errors.New("catálogo de importación no disponible")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	targets := []storygraph.Target{}
	if (kind == "hardcover-work" || kind == "ranobedb-series") && s.resolver.network.LocalOnly() {
		return nil, errors.New("Modo solo local activo")
	}
	switch kind {
	case "hardcover-work":
		items, err := s.resolver.books.Editions(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, e := range items {
			targets = append(targets, storygraph.Target{Kind: "hardcover", ID: e.ID, Title: strings.TrimSpace(e.Title + " · " + e.Language + " · " + e.Format + " · " + catalog.PreferredISBN(e.Declared))})
		}
	case "ranobedb-series":
		series, err := s.resolver.novels.Series(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, v := range series.Books {
			targets = append(targets, storygraph.Target{Kind: "ranobedb", ID: id, Volume: v.Number, BookID: v.ID, Title: fmt.Sprintf("%s · %s", series.Title, v.Title)})
		}
	case "local-novel":
		s.library.gate.RLock()
		defer s.library.gate.RUnlock()
		n, err := s.resolver.localNovels.Get(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, v := range n.Volumes {
			targets = append(targets, storygraph.Target{Kind: "local", ID: id, Volume: v.Number, Title: fmt.Sprintf("%s · Vol. %d", n.Title, v.Number)})
		}
	default:
		return nil, errors.New("tipo de destino inválido")
	}
	return targets, nil
}
