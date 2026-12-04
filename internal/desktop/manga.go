package desktop

import (
	"context"
	"errors"

	"github.com/Santiparra/Trove/internal/manga"
)

type Manga struct {
	service *manga.Service
	library *Library
}

func NewManga(service *manga.Service, library *Library) *Manga {
	return &Manga{service: service, library: library}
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
