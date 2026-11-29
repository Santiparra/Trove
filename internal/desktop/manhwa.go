package desktop

import (
	"context"
	"errors"

	"github.com/Santiparra/Trove/internal/manhwa"
)

type Manhwa struct {
	service *manhwa.Service
	library *Library
}

func NewManhwa(service *manhwa.Service, library *Library) *Manhwa {
	return &Manhwa{service: service, library: library}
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
