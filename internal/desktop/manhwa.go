package desktop

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/Santiparra/Trove/internal/manhwa"
	"github.com/Santiparra/Trove/internal/providers"
)

type Manhwa struct {
	service *manhwa.Service
	library *Library
	catalog ManhwaCatalog
	network *providers.NetworkPolicy
	checks  sync.Mutex
}

type ManhwaCatalog interface {
	Search(context.Context, string) ([]manhwa.Candidate, error)
	Detail(context.Context, string) (manhwa.Snapshot, error)
	Groups(context.Context, string) ([]manhwa.Source, error)
	Latest(context.Context, string, string) (*int, error)
}

type manhwaCatalogExtras interface {
	Ratings(context.Context, string) ([]manhwa.RatingBucket, error)
	DexAvailability(context.Context, string, string) (*int, error)
}

func (m *Manhwa) CatalogRatings(id string) ([]manhwa.RatingBucket, error) {
	if m.network.LocalOnly() {
		return nil, errors.New("Modo solo local activo")
	}
	extra, ok := m.catalog.(manhwaCatalogExtras)
	if !ok {
		return nil, errors.New("desglose no disponible")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 13*time.Second)
	defer cancel()
	return extra.Ratings(ctx, id)
}

func (m *Manhwa) MangaDexAvailability(id, language string) (*int, error) {
	if m.network.LocalOnly() {
		return nil, errors.New("Modo solo local activo")
	}
	extra, ok := m.catalog.(manhwaCatalogExtras)
	if !ok {
		return nil, errors.New("MangaDex no disponible")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 13*time.Second)
	defer cancel()
	return extra.DexAvailability(ctx, id, language)
}

type manhwaSecondary interface {
	Supplement(context.Context, *manhwa.Snapshot, *manhwa.Snapshot) error
	RecoverDetail(context.Context, manhwa.Snapshot) (manhwa.Snapshot, error)
}

func NewManhwa(service *manhwa.Service, library *Library, catalog ManhwaCatalog, network *providers.NetworkPolicy) *Manhwa {
	return &Manhwa{service: service, library: library, catalog: catalog, network: network}
}

func (m *Manhwa) SearchCatalog(query string) ([]manhwa.Candidate, error) {
	return m.catalog.Search(context.Background(), query)
}

func (m *Manhwa) PreviewCatalog(id string) (manhwa.Snapshot, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	snapshot, err := m.catalog.Detail(ctx, id)
	if err != nil {
		return snapshot, err
	}
	snapshot.Groups, _ = m.catalog.Groups(ctx, id)
	if secondary, ok := m.catalog.(manhwaSecondary); ok {
		_ = secondary.Supplement(ctx, &snapshot, nil)
	}
	return snapshot, nil
}

func (m *Manhwa) LinkCatalog(id, providerID string) (manhwa.Entry, error) {
	return m.loadCatalog(id, providerID, false)
}

func (m *Manhwa) RefreshCatalog(id string) (manhwa.Entry, error) {
	return m.loadCatalog(id, "", true)
}

func (m *Manhwa) loadCatalog(id, providerID string, refresh bool) (manhwa.Entry, error) {
	return m.loadCatalogContext(context.Background(), id, providerID, refresh, nil)
}

func (m *Manhwa) loadCatalogContext(parent context.Context, id, providerID string, refresh bool, expectedEpoch *uint64) (manhwa.Entry, error) {
	ctx, cancel := context.WithTimeout(parent, 30*time.Second)
	defer cancel()
	m.library.gate.RLock()
	epoch := m.library.dataEpoch
	var expected manhwa.Entry
	var err error
	if expectedEpoch != nil && (epoch != *expectedEpoch || m.library.closing) {
		err = errRefreshInterrupted
	} else if id != "" || refresh {
		expected, err = m.service.Get(ctx, id)
	}
	m.library.gate.RUnlock()
	if err != nil {
		return manhwa.Entry{}, err
	}
	if refresh {
		if expected.Catalog == nil {
			return manhwa.Entry{}, errors.New("esta obra no está vinculada")
		}
		providerID = expected.Catalog.ID
	}
	snapshot, err := m.catalog.Detail(ctx, providerID)
	recovered := false
	if err != nil {
		secondary, ok := m.catalog.(manhwaSecondary)
		if !ok || !refresh || expected.Catalog == nil || m.network.LocalOnly() {
			return manhwa.Entry{}, err
		}
		fallback, failure := secondary.RecoverDetail(ctx, *expected.Catalog)
		if failure != nil {
			return manhwa.Entry{}, err
		}
		snapshot = fallback
		recovered = true
	}
	if !recovered {
		snapshot.Groups, err = m.catalog.Groups(ctx, providerID)
		if err != nil && expected.Catalog != nil && expected.Catalog.ID == providerID {
			snapshot.Groups = expected.Catalog.Groups
		}
		if secondary, ok := m.catalog.(manhwaSecondary); ok {
			if expected.Catalog != nil && expected.Catalog.ID == providerID {
				snapshot.MangaDexID = expected.Catalog.MangaDexID
			}
			_ = secondary.Supplement(ctx, &snapshot, expected.Catalog)
		}
	}
	return m.mutate(func(_ context.Context) (manhwa.Entry, error) {
		if err := ctx.Err(); err != nil {
			return manhwa.Entry{}, err
		}
		if m.library.dataEpoch != epoch || m.network.LocalOnly() {
			return manhwa.Entry{}, errors.New("cambió la biblioteca o el modo de red; repetí la consulta")
		}
		if id == "" {
			return m.service.Link(ctx, manhwa.Entry{}, snapshot)
		}
		entry, err := m.service.Get(ctx, id)
		if err != nil {
			return manhwa.Entry{}, err
		}
		if !sameManhwaLink(entry, expected) {
			return manhwa.Entry{}, errors.New("cambió el vínculo de esta obra; repetí la consulta")
		}
		return m.service.Link(ctx, entry, snapshot)
	})
}

func sameManhwaLink(a, b manhwa.Entry) bool {
	if a.Catalog == nil || b.Catalog == nil {
		return a.Catalog == nil && b.Catalog == nil
	}
	return a.Catalog.ID == b.Catalog.ID && a.Catalog.FetchedAt == b.Catalog.FetchedAt
}

func (m *Manhwa) FollowGroup(id, group string) (manhwa.Entry, error) {
	return m.mutate(func(ctx context.Context) (manhwa.Entry, error) { return m.service.FollowGroup(ctx, id, group) })
}

func (m *Manhwa) CheckReleases() error {
	if m.network.LocalOnly() || !m.checks.TryLock() {
		return nil
	}
	defer m.checks.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	m.library.gate.RLock()
	epoch := m.library.dataEpoch
	items, err := m.service.List(ctx)
	m.library.gate.RUnlock()
	if err != nil {
		return err
	}
	var failures []error
	for _, entry := range items {
		if !releaseDue(entry, time.Now()) {
			continue
		}
		m.library.gate.RLock()
		stopped := m.library.closing || m.library.dataEpoch != epoch || m.network.LocalOnly()
		m.library.gate.RUnlock()
		if stopped {
			break
		}
		if err := ctx.Err(); err != nil {
			return errors.Join(append(failures, err)...)
		}
		chapter, err := m.catalog.Latest(ctx, entry.Catalog.ID, entry.TranslationGroupID)
		if err != nil {
			if m.network.LocalOnly() {
				break
			}
			if providers.CatalogPaused(err) || ctx.Err() != nil {
				return errors.Join(append(failures, err)...)
			}
			failures = append(failures, fmt.Errorf("%s: %w", entry.Title, err))
			continue
		}
		_, err = m.mutate(func(ctx context.Context) (manhwa.Entry, error) {
			if m.library.dataEpoch != epoch || m.network.LocalOnly() {
				return manhwa.Entry{}, nil
			}
			err := m.service.RecordCheck(ctx, entry, manhwa.ReleaseCheck{Chapter: chapter, CheckedAt: time.Now().UTC().Format(time.RFC3339Nano)})
			if errors.Is(err, manhwa.ErrNotFound) {
				err = nil
			}
			return manhwa.Entry{}, err
		})
		if err != nil {
			return errors.Join(append(failures, err)...)
		}
	}
	return errors.Join(failures...)
}

func releaseDue(entry manhwa.Entry, now time.Time) bool {
	if entry.Status != "caught-up" || entry.Catalog == nil || entry.TranslationGroupID == "" || !strings.EqualFold(entry.TranslationLanguage, "en") {
		return false
	}
	if entry.ReleaseCheck == nil {
		return true
	}
	checked, err := time.Parse(time.RFC3339Nano, entry.ReleaseCheck.CheckedAt)
	return err != nil || now.Sub(checked) >= 6*time.Hour
}
func (m *Manhwa) List() ([]manhwa.Entry, error) {
	m.library.gate.RLock()
	defer m.library.gate.RUnlock()
	return m.service.List(context.Background())
}
func (m *Manhwa) Save(entry manhwa.Entry) (manhwa.Entry, error) {
	return m.mutate(func(ctx context.Context) (manhwa.Entry, error) { return m.service.Save(ctx, entry) })
}
func (m *Manhwa) SetChapter(id string, chapter int) (manhwa.Entry, error) {
	return m.mutate(func(ctx context.Context) (manhwa.Entry, error) { return m.service.SetChapter(ctx, id, chapter) })
}
func (m *Manhwa) SetStatus(id, status string) (manhwa.Entry, error) {
	return m.mutate(func(ctx context.Context) (manhwa.Entry, error) { return m.service.SetStatus(ctx, id, status) })
}
func (m *Manhwa) Delete(id string) error {
	_, err := m.mutate(func(ctx context.Context) (manhwa.Entry, error) { return manhwa.Entry{}, m.service.Delete(ctx, id) })
	return err
}
func (m *Manhwa) mutate(action func(context.Context) (manhwa.Entry, error)) (manhwa.Entry, error) {
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	if m.library.closing {
		return manhwa.Entry{}, errors.New("Trove se está cerrando")
	}
	return action(context.Background())
}
