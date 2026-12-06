package desktop

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/anime"
	"github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type animeStore interface {
	ListAnime(context.Context) ([]anime.Entry, error)
	SaveAnime(context.Context, anime.Entry, bool) error
	AddAnimeBatch(context.Context, []anime.Entry) (int, error)
}

type animeCatalog interface {
	Search(context.Context, string) ([]anime.CatalogEntry, error)
	Detail(context.Context, string, string) (anime.CatalogEntry, error)
	Resolve(context.Context, string) (anime.CatalogEntry, error)
	ResolveBatch(context.Context, []string) (map[string]anime.CatalogEntry, error)
}

// MatchImportBatch keeps successful links even when the secondary provider
// fails. The caller can stop between batches without losing its review.
func (a *Anime) MatchImportBatch(token string, ids []string) (AnimeImportPreview, error) {
	if len(ids) == 0 || len(ids) > 12 {
		return AnimeImportPreview{}, errors.New("invalid anime import batch size")
	}
	p, err := a.ReviewImport()
	if err != nil {
		return p, err
	}
	if token == "" || p.Token != token {
		return p, errors.New("review the import again")
	}
	available := map[string]string{}
	for _, row := range p.Rows {
		if row.Catalog == nil {
			available[row.ID] = row.MALID
		}
	}
	for _, id := range p.Kept {
		delete(available, id)
	}
	malIDs := make([]string, 0, len(ids))
	seen := map[string]bool{}
	for _, id := range ids {
		if available[id] == "" || seen[id] {
			return p, errors.New("invalid pending anime row")
		}
		seen[id] = true
		malIDs = append(malIDs, available[id])
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	matches, err := a.catalog.ResolveBatch(ctx, malIDs)
	if len(matches) == 0 && err != nil {
		return p, err
	}
	a.library.gate.Lock()
	defer a.library.gate.Unlock()
	p, err = a.preview()
	if err != nil {
		return p, err
	}
	if a.library.closing || p.Token != token {
		return p, errors.New("review the import again")
	}
	next := append([]anime.Entry(nil), a.draft...)
	used := map[[2]string]bool{}
	for _, row := range next {
		if row.Catalog != nil {
			used[[2]string{row.Catalog.Provider, row.Catalog.ID}] = true
		}
	}
	counts := map[[2]string]int{}
	for _, match := range matches {
		counts[[2]string{match.Provider, match.ID}]++
	}
	for i, row := range next {
		match, ok := matches[row.MALID]
		key := [2]string{match.Provider, match.ID}
		if seen[row.ID] && ok && !used[key] && counts[key] == 1 && match.MALID == row.MALID && match.Valid() {
			next[i].Catalog = &match
		}
	}
	a.draft = next
	return a.preview()
}

type Anime struct {
	store      animeStore
	library    *Library
	catalog    animeCatalog
	pick       func() (string, error)
	draft      []anime.Entry
	file       string
	draftEpoch uint64
}

type AnimeImportPreview struct {
	File  string        `json:"file"`
	Rows  []anime.Entry `json:"rows"`
	Kept  []string      `json:"kept"`
	Token string        `json:"token"`
}

func NewAnime(store animeStore, library *Library, catalog animeCatalog, pick func() (string, error)) *Anime {
	return &Anime{store: store, library: library, catalog: catalog, pick: pick}
}

func (a *Anime) List() ([]anime.Entry, error) {
	a.library.gate.RLock()
	defer a.library.gate.RUnlock()
	return a.store.ListAnime(context.Background())
}

func (a *Anime) Save(e anime.Entry) error {
	a.library.gate.Lock()
	defer a.library.gate.Unlock()
	if a.library.closing {
		return errors.New("library is closing")
	}
	create := e.ID == ""
	e.Title = strings.TrimSpace(e.Title)
	if create {
		e.ID = rand.Text()
		e.MALID = ""
		e.Catalog = nil
	} else {
		old, err := a.find(e.ID)
		if err != nil {
			return err
		}
		e.MALID, e.Catalog = old.MALID, old.Catalog
	}
	return a.store.SaveAnime(context.Background(), e, create)
}

func (a *Anime) find(id string) (anime.Entry, error) {
	items, err := a.store.ListAnime(context.Background())
	if err != nil {
		return anime.Entry{}, err
	}
	for _, e := range items {
		if e.ID == id {
			return e, nil
		}
	}
	return anime.Entry{}, errors.New("anime entry no longer exists")
}

func (a *Anime) Search(query string) ([]anime.CatalogEntry, error) {
	query = strings.TrimSpace(query)
	if query == "" || len(query) > 512 {
		return nil, errors.New("invalid catalog search")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	return a.catalog.Search(ctx, query)
}

// LinkCatalog fetches trusted metadata rather than accepting a snapshot from the UI.
// An empty provider resolves the saved MAL ID; an empty local ID adds a catalog entry.
func (a *Anime) LinkCatalog(localID, provider, id string) error {
	a.library.gate.RLock()
	epoch := a.library.dataEpoch
	var old anime.Entry
	var err error
	if localID != "" {
		old, err = a.find(localID)
	}
	a.library.gate.RUnlock()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	var match anime.CatalogEntry
	if provider == "" {
		match, err = a.catalog.Resolve(ctx, old.MALID)
	} else {
		match, err = a.catalog.Detail(ctx, provider, id)
	}
	if err != nil {
		return err
	}
	a.library.gate.Lock()
	defer a.library.gate.Unlock()
	if a.library.closing || epoch != a.library.dataEpoch {
		return errors.New("library changed; try again")
	}
	create := localID == ""
	if create {
		old = anime.Entry{ID: rand.Text(), Title: match.Title, Format: match.Format, Status: "to-watch"}
	} else {
		old, err = a.find(localID)
		if err != nil {
			return err
		}
	}
	if old.MALID != "" && old.MALID != match.MALID {
		return errors.New("catalog entry does not match the saved MyAnimeList ID")
	}
	items, err := a.store.ListAnime(ctx)
	if err != nil {
		return err
	}
	for _, e := range items {
		if e.ID != old.ID && e.Catalog != nil && e.Catalog.Provider == match.Provider && e.Catalog.ID == match.ID {
			return errors.New("anime catalog entry is already linked")
		}
	}
	old.MALID, old.Catalog = match.MALID, &match
	return a.store.SaveAnime(ctx, old, create)
}

func (a *Anime) OpenImport() (AnimeImportPreview, error) {
	a.library.gate.RLock()
	epoch := a.library.dataEpoch
	a.library.gate.RUnlock()
	path, err := a.pick()
	if err != nil || path == "" {
		return AnimeImportPreview{}, err
	}
	f, err := os.Open(path)
	if err != nil {
		return AnimeImportPreview{}, err
	}
	defer f.Close()
	rows, err := myanimelist.ParseAnime(f)
	if err != nil {
		return AnimeImportPreview{}, err
	}
	entries := make([]anime.Entry, len(rows))
	for i, r := range rows {
		entries[i] = r.LocalEntry()
		if err := entries[i].Validate(); err != nil {
			return AnimeImportPreview{}, err
		}
	}
	a.library.gate.Lock()
	defer a.library.gate.Unlock()
	if a.library.closing || epoch != a.library.dataEpoch {
		return AnimeImportPreview{}, errors.New("library changed; try again")
	}
	a.draft, a.file, a.draftEpoch = entries, filepath.Base(path), epoch
	return a.preview()
}

func (a *Anime) ReviewImport() (AnimeImportPreview, error) {
	a.library.gate.RLock()
	defer a.library.gate.RUnlock()
	return a.preview()
}

func (a *Anime) preview() (AnimeImportPreview, error) {
	if a.draft == nil || a.draftEpoch != a.library.dataEpoch {
		return AnimeImportPreview{}, nil
	}
	items, err := a.store.ListAnime(context.Background())
	if err != nil {
		return AnimeImportPreview{}, err
	}
	ids := map[string]bool{}
	for _, e := range items {
		if e.MALID != "" {
			ids[e.MALID] = true
		}
	}
	kept := []string{}
	for _, e := range a.draft {
		if ids[e.MALID] {
			kept = append(kept, e.ID)
		}
	}
	return AnimeImportPreview{File: a.file, Rows: a.draft, Kept: kept, Token: storygraph.Digest([]any{a.draftEpoch, a.draft, kept})}, nil
}

// MatchImportRow keeps catalog calls bounded and makes unresolved entries
// eligible for local batch import regardless of catalog health.
func (a *Anime) MatchImportRow(token, id string) (AnimeImportPreview, error) {
	a.library.gate.RLock()
	p, err := a.preview()
	a.library.gate.RUnlock()
	if err != nil {
		return p, err
	}
	if p.Token == "" || p.Token != token {
		return p, errors.New("review the import again")
	}
	var malID string
	for _, e := range p.Rows {
		if e.ID == id {
			malID = e.MALID
			break
		}
	}
	if malID == "" {
		return p, errors.New("anime row not found")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	match, err := a.catalog.Resolve(ctx, malID)
	if err != nil {
		return AnimeImportPreview{}, err
	}
	if match.MALID != malID || !match.Valid() {
		return AnimeImportPreview{}, errors.New("catalog identity could not be verified")
	}
	a.library.gate.Lock()
	defer a.library.gate.Unlock()
	p, err = a.preview()
	if err != nil {
		return p, err
	}
	if a.library.closing || p.Token != token {
		return p, errors.New("review the import again")
	}
	next := append([]anime.Entry(nil), a.draft...)
	for i := range next {
		if next[i].ID == id {
			next[i].Catalog = &match
			break
		}
	}
	a.draft = next
	return a.preview()
}

func (a *Anime) ApplyImport(token string) (int, error) {
	a.library.gate.Lock()
	defer a.library.gate.Unlock()
	if a.library.closing {
		return 0, errors.New("library is closing")
	}
	p, err := a.preview()
	if err != nil {
		return 0, err
	}
	if token == "" || p.Token != token {
		return 0, errors.New("review the updated import impact before applying")
	}
	n, err := a.store.AddAnimeBatch(context.Background(), p.Rows)
	if err == nil {
		a.draft = nil
	}
	return n, err
}
