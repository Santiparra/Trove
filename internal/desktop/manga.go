package desktop

import (
	"context"
	"crypto/rand"
	"errors"
	"time"

	"github.com/Santiparra/Trove/internal/manga"
)

type Manga struct {
	service *manga.Service
	library *Library
	remote  MangaCatalog
	network interface{ LocalOnly() bool }
	preview mangaPreview
}

type MangaCatalog interface {
	Search(context.Context, string) ([]manga.Candidate, error)
	Detail(context.Context, manga.Candidate) (manga.Snapshot, error)
}

type mangaPreview struct {
	token    string
	epoch    uint64
	expires  time.Time
	snapshot manga.Snapshot
}

type MangaCatalogPreview struct {
	Token    string         `json:"token"`
	Snapshot manga.Snapshot `json:"snapshot"`
}

func NewManga(service *manga.Service, library *Library) *Manga {
	return &Manga{service: service, library: library}
}

func NewMangaWithCatalog(service *manga.Service, library *Library, source MangaCatalog, network interface{ LocalOnly() bool }) *Manga {
	return &Manga{service: service, library: library, remote: source, network: network}
}

func (m *Manga) catalogAvailable() bool {
	return m.remote != nil && (m.network == nil || !m.network.LocalOnly())
}

func (m *Manga) SearchCatalog(query string) ([]manga.Candidate, error) {
	if !m.catalogAvailable() {
		return nil, errors.New("Manga catalog unavailable in local-only mode")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	return m.remote.Search(ctx, query)
}

func (m *Manga) PreviewCatalog(candidate manga.Candidate) (MangaCatalogPreview, error) {
	if !m.catalogAvailable() {
		return MangaCatalogPreview{}, errors.New("Manga catalog unavailable in local-only mode")
	}
	m.library.gate.RLock()
	epoch := m.library.dataEpoch
	m.library.gate.RUnlock()
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	s, err := m.remote.Detail(ctx, candidate)
	if err != nil {
		return MangaCatalogPreview{}, err
	}
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	if m.library.closing || m.library.dataEpoch != epoch || !m.catalogAvailable() {
		return MangaCatalogPreview{}, errRefreshInterrupted
	}
	token := rand.Text()
	m.preview = mangaPreview{token, epoch, time.Now().Add(5 * time.Minute), s}
	return MangaCatalogPreview{Token: token, Snapshot: s}, nil
}

func (m *Manga) ConfirmCatalog(token, id string) (manga.Entry, error) {
	return m.mutate(func(ctx context.Context) (manga.Entry, error) {
		p := m.preview
		if token == "" || p.token != token || p.epoch != m.library.dataEpoch || time.Now().After(p.expires) || !m.catalogAvailable() {
			return manga.Entry{}, errors.New("Manga catalog preview expired; open it again")
		}
		e, err := m.service.Link(ctx, id, p.snapshot)
		if err == nil {
			m.preview = mangaPreview{}
		}
		return e, err
	})
}

func (m *Manga) RefreshCatalog(id string) (manga.Entry, error) {
	return m.refresh(context.Background(), id, nil)
}

func (m *Manga) refresh(parent context.Context, id string, expected *uint64) (manga.Entry, error) {
	ctx, cancel := context.WithTimeout(parent, 25*time.Second)
	defer cancel()
	m.library.gate.RLock()
	epoch := m.library.dataEpoch
	if m.library.closing || (expected != nil && *expected != epoch) || !m.catalogAvailable() {
		m.library.gate.RUnlock()
		return manga.Entry{}, errRefreshInterrupted
	}
	before, err := m.service.Get(ctx, id)
	m.library.gate.RUnlock()
	if err != nil {
		return manga.Entry{}, err
	}
	if before.Catalog == nil {
		return manga.Entry{}, errors.New("This manga has no catalog link")
	}
	snapshot, err := m.remote.Detail(ctx, before.Catalog.Candidate)
	if err != nil {
		return manga.Entry{}, err
	}
	return m.mutate(func(_ context.Context) (manga.Entry, error) {
		if m.library.dataEpoch != epoch || !m.catalogAvailable() {
			return manga.Entry{}, errRefreshInterrupted
		}
		current, err := m.service.Get(ctx, id)
		if err != nil {
			return manga.Entry{}, err
		}
		if current.Catalog == nil || current.Catalog.Provider != before.Catalog.Provider || current.Catalog.ID != before.Catalog.ID {
			return manga.Entry{}, errors.New("The manga catalog link changed during refresh")
		}
		return m.service.Link(ctx, id, snapshot)
	})
}

func (m *Manga) List() ([]manga.Entry, error) {
	m.library.gate.RLock()
	defer m.library.gate.RUnlock()
	return m.service.List(context.Background())
}

func (m *Manga) Get(id string) (manga.Entry, error) {
	m.library.gate.RLock()
	defer m.library.gate.RUnlock()
	return m.service.Get(context.Background(), id)
}

func (m *Manga) Save(entry manga.Entry) (manga.Entry, error) {
	return m.mutate(func(ctx context.Context) (manga.Entry, error) { return m.service.Save(ctx, entry) })
}

func (m *Manga) SetProgress(id string, chapter int, volumes *int) (manga.Entry, error) {
	return m.mutate(func(ctx context.Context) (manga.Entry, error) {
		return m.service.SetProgress(ctx, id, chapter, volumes)
	})
}

func (m *Manga) SetStatus(id, status string) (manga.Entry, error) {
	return m.mutate(func(ctx context.Context) (manga.Entry, error) { return m.service.SetStatus(ctx, id, status) })
}

func (m *Manga) Delete(id string) error {
	_, err := m.mutate(func(ctx context.Context) (manga.Entry, error) { return manga.Entry{}, m.service.Delete(ctx, id) })
	return err
}

func (m *Manga) mutate(action func(context.Context) (manga.Entry, error)) (manga.Entry, error) {
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	if m.library.closing {
		return manga.Entry{}, errors.New("Trove is closing")
	}
	return action(context.Background())
}
