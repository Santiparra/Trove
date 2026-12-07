package desktop

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/providers"
)

var errRefreshInterrupted = errors.New("cambió la biblioteca o el modo de red durante el refresco")

type MetadataRefreshStatus struct {
	Phase   string `json:"phase"`
	Total   int    `json:"total"`
	Updated int    `json:"updated"`
	Skipped int    `json:"skipped"`
	Paused  int    `json:"paused"`
	Failed  int    `json:"failed"`
	Pending int    `json:"pending"`
	Current string `json:"current"`
	Detail  string `json:"detail"`
}

type MetadataRefresh struct {
	library *Library
	catalog *Catalog
	novels  *Novels
	manhwa  *Manhwa
	manga   *Manga
	anime   *Anime
	network *providers.NetworkPolicy
	mu      sync.Mutex
	state   MetadataRefreshStatus
	ctx     context.Context
	cancel  context.CancelFunc
	wg      sync.WaitGroup
}

// IncludeAnimeMetadata registers Anime during application initialization.
func IncludeAnimeMetadata(r *MetadataRefresh, anime *Anime) { r.anime = anime }

func NewMetadataRefresh(library *Library, catalog *Catalog, novels *Novels, manhwa *Manhwa, network *providers.NetworkPolicy, manga ...*Manga) *MetadataRefresh {
	ctx, cancel := context.WithCancel(context.Background())
	r := &MetadataRefresh{library: library, catalog: catalog, novels: novels, manhwa: manhwa, network: network, ctx: ctx, cancel: cancel, state: MetadataRefreshStatus{Phase: "idle"}}
	if len(manga) > 0 {
		r.manga = manga[0]
	}
	return r
}

func StopMetadataRefresh(r *MetadataRefresh) {
	r.mu.Lock()
	r.cancel()
	r.mu.Unlock()
	r.wg.Wait()
}

func (r *MetadataRefresh) State() MetadataRefreshStatus {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.state
}

func (r *MetadataRefresh) Cancel() MetadataRefreshStatus {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.state.Phase == "running" {
		r.state.Phase = "cancelling"
	}
	return r.state
}

func (r *MetadataRefresh) Start(media []string) (MetadataRefreshStatus, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.state.Phase == "running" || r.state.Phase == "cancelling" {
		return r.state, errors.New("ya hay un refresco en curso")
	}
	if r.ctx.Err() != nil {
		return r.state, errors.New("Trove se está cerrando")
	}
	if r.network.LocalOnly() {
		return r.state, errors.New("desactivá el modo solo local para refrescar metadatos")
	}
	selected := map[string]bool{}
	for _, medium := range media {
		switch medium {
		case books.MediumBooks, "light-novels", "manhwa":
			selected[medium] = true
		case "manga":
			if r.manga == nil {
				return r.state, errors.New("medio no válido para refrescar")
			}
			selected[medium] = true
		case "anime":
			if r.anime == nil {
				return r.state, errors.New("medio no válido para refrescar")
			}
			selected[medium] = true
		default:
			return r.state, errors.New("medio no válido para refrescar")
		}
	}
	if len(selected) == 0 {
		return r.state, errors.New("seleccioná al menos un medio")
	}
	r.state = MetadataRefreshStatus{Phase: "running"}
	r.wg.Add(1)
	go r.run(selected)
	return r.state, nil
}

type refreshWork struct {
	title   string
	refresh func(context.Context) error
}

func (r *MetadataRefresh) collect(selected map[string]bool) ([]refreshWork, uint64, error) {
	r.library.gate.RLock()
	defer r.library.gate.RUnlock()
	epoch := r.library.dataEpoch
	if r.library.closing {
		return nil, epoch, errRefreshInterrupted
	}
	var work []refreshWork
	if selected[books.MediumBooks] {
		s, err := r.library.scoped(books.MediumBooks, false)
		if err != nil {
			return nil, epoch, err
		}
		items, err := s.List(r.ctx, "")
		if err != nil {
			return nil, epoch, err
		}
		for _, b := range items {
			item := refreshWork{title: b.Title}
			if b.Edition.Catalog != nil {
				item.refresh = func(ctx context.Context) error { _, err := r.catalog.refresh(ctx, b.ID, &epoch); return err }
			}
			work = append(work, item)
		}
	}
	if selected["light-novels"] {
		items, err := r.novels.service.List(r.ctx, "", "")
		if err != nil {
			return nil, epoch, err
		}
		for _, n := range items {
			item := refreshWork{title: n.Title}
			if n.Catalog != nil {
				item.refresh = func(ctx context.Context) error { return r.refreshNovel(ctx, n.ID, epoch) }
			}
			work = append(work, item)
		}
	}
	if selected["manhwa"] {
		items, err := r.manhwa.service.List(r.ctx)
		if err != nil {
			return nil, epoch, err
		}
		for _, m := range items {
			item := refreshWork{title: m.Title}
			if m.Catalog != nil {
				item.refresh = func(ctx context.Context) error {
					_, err := r.manhwa.loadCatalogContext(ctx, m.ID, "", true, &epoch)
					return err
				}
			}
			work = append(work, item)
		}
	}
	if selected["manga"] {
		items, err := r.manga.service.List(r.ctx)
		if err != nil {
			return nil, epoch, err
		}
		for _, item := range items {
			job := refreshWork{title: item.Title}
			if item.Catalog != nil {
				job.refresh = func(ctx context.Context) error { _, err := r.manga.refresh(ctx, item.ID, &epoch); return err }
			}
			work = append(work, job)
		}
	}
	if selected["anime"] {
		items, err := r.anime.store.ListAnime(r.ctx)
		if err != nil {
			return nil, epoch, err
		}
		for _, item := range items {
			job := refreshWork{title: item.Title}
			if item.Catalog != nil || item.MALID != "" {
				job.refresh = func(ctx context.Context) error { return r.anime.refreshCatalog(ctx, item.ID, epoch) }
			}
			work = append(work, job)
		}
	}
	return work, epoch, nil
}

func (r *MetadataRefresh) interrupted(epoch uint64) bool {
	r.library.gate.RLock()
	defer r.library.gate.RUnlock()
	return r.ctx.Err() != nil || r.library.closing || r.library.dataEpoch != epoch || r.network.LocalOnly()
}

func (r *MetadataRefresh) run(selected map[string]bool) {
	defer r.wg.Done()
	work, epoch, err := r.collect(selected)
	if err != nil {
		r.mu.Lock()
		r.state.Phase = "failed"
		r.state.Detail = err.Error()
		r.mu.Unlock()
		return
	}
	r.mu.Lock()
	r.state.Total = len(work)
	r.state.Pending = len(work)
	r.mu.Unlock()
	for _, job := range work {
		interrupted := r.interrupted(epoch)
		r.mu.Lock()
		if r.state.Phase == "cancelling" || interrupted {
			if interrupted {
				r.state.Detail = errRefreshInterrupted.Error()
			}
			if interrupted {
				r.state.Phase = "interrupted"
			} else {
				r.state.Phase = "cancelled"
			}
			r.mu.Unlock()
			return
		}
		r.state.Current = job.title
		r.mu.Unlock()
		if job.refresh != nil {
			err = job.refresh(r.ctx)
		}
		r.mu.Lock()
		switch {
		case job.refresh == nil:
			r.state.Skipped++
		case providers.CatalogPaused(err):
			r.state.Skipped++
			r.state.Paused++
		case err != nil:
			r.state.Failed++
			r.state.Detail = job.title + ": " + err.Error()
		default:
			r.state.Updated++
		}
		r.state.Current = ""
		r.state.Pending--
		r.mu.Unlock()
	}
	r.mu.Lock()
	r.state.Phase = "finished"
	r.mu.Unlock()
}

func (r *MetadataRefresh) refreshNovel(parent context.Context, id string, epoch uint64) error {
	n := r.novels
	n.library.gate.RLock()
	if n.library.closing || n.library.dataEpoch != epoch {
		n.library.gate.RUnlock()
		return errRefreshInterrupted
	}
	before, err := n.service.Get(parent, id)
	n.library.gate.RUnlock()
	if err != nil {
		return err
	}
	if before.Catalog == nil {
		return errors.New("novela sin vínculo de catálogo")
	}
	ctx, cancel := context.WithTimeout(parent, 45*time.Second)
	fresh, err := n.catalog.Series(ctx, before.Catalog.ID)
	cancel()
	if err != nil {
		return err
	}
	fresh.Language, fresh.Format = before.Catalog.Language, before.Catalog.Format
	if !novelcatalog.SameOrder(*before.Catalog, fresh) {
		return errors.New("cambió el orden de la serie; revisá el vínculo")
	}
	var publications []novelcatalog.Publication
	for _, v := range before.Volumes {
		if v.Catalog == nil {
			continue
		}
		if r.interrupted(epoch) {
			return errRefreshInterrupted
		}
		ctx, cancel := context.WithTimeout(parent, 45*time.Second)
		pub, err := n.catalog.RefreshLinkedVolume(ctx, fresh, v.Number, v.Catalog.ReleaseID)
		cancel()
		if err != nil {
			return err
		}
		publications = append(publications, pub)
	}
	_, err = n.mutate(func() (novels.Novel, error) {
		if n.library.dataEpoch != epoch || r.network.LocalOnly() || parent.Err() != nil {
			return novels.Novel{}, errRefreshInterrupted
		}
		return n.service.RefreshLinkedCatalog(parent, before, fresh, publications)
	})
	return err
}
