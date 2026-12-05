package desktop

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/Santiparra/Trove/internal/manga"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type malStore interface {
	MALReview(context.Context) (*mal.Review, error)
	ChangeMALReview(context.Context, func(*mal.Review) (*mal.Review, error)) (*mal.Review, error)
	MALReceipt(context.Context, string, string) (string, error)
	MALApplication(context.Context, string, string, string) (storygraph.Applied, error)
	ListManga(context.Context) ([]manga.Entry, error)
	ListNovels(context.Context, string) ([]novels.Novel, error)
	GetManga(context.Context, string) (manga.Entry, error)
	GetNovel(context.Context, string) (novels.Novel, error)
}

type MyAnimeList struct {
	store        malStore
	library      *Library
	pick         func() (string, error)
	processing   atomic.Pointer[storyJob]
	mangaCatalog MangaCatalog
	novelCatalog *novelcatalog.Service
	network      interface{ LocalOnly() bool }
}

func NewMyAnimeList(store malStore, library *Library, pick func() (string, error), mangas MangaCatalog, novels *novelcatalog.Service, network interface{ LocalOnly() bool }) *MyAnimeList {
	return &MyAnimeList{store: store, library: library, pick: pick, mangaCatalog: mangas, novelCatalog: novels, network: network}
}

var errMALStale = errors.New("the import review changed; open it again")

func (m *MyAnimeList) Current() (*mal.Review, error) {
	m.library.gate.RLock()
	defer m.library.gate.RUnlock()
	r, err := m.store.MALReview(context.Background())
	if job := m.processing.Load(); r != nil && r.Queue == "running" && job != nil && job.id == r.ID && job.epoch == m.library.dataEpoch {
		if row := r.Rows[job.target.Number-1]; row.Includes(job.target.Medium) && (row.Matches[job.target.Medium].State == "" || row.Matches[job.target.Medium].State == "waiting") {
			r.Processing = &job.target
		}
	}
	return r, err
}

func (m *MyAnimeList) OpenExport(expected string) (*mal.Review, error) {
	if m.pick == nil {
		return nil, errors.New("file picker unavailable")
	}
	m.library.gate.RLock()
	epoch := m.library.dataEpoch
	m.library.gate.RUnlock()
	path, err := m.pick()
	if err != nil || path == "" {
		return nil, err
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	rows, err := mal.Parse(f)
	if err != nil {
		return nil, err
	}
	r := &mal.Review{ID: rand.Text(), FileName: filepath.Base(path), MangaPolicy: "add", NovelsPolicy: "add", Rows: make([]mal.ReviewRow, len(rows))}
	for i, row := range rows {
		r.Rows[i].Row = row
	}
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	if m.library.closing || m.library.dataEpoch != epoch {
		return nil, errMALStale
	}
	return m.store.ChangeMALReview(context.Background(), func(old *mal.Review) (*mal.Review, error) {
		if (old == nil && expected != "") || (old != nil && old.ID != expected) {
			return nil, errMALStale
		}
		m.cancelJob(expected)
		return r, nil
	})
}

func (m *MyAnimeList) edit(id string, change func(*mal.Review) (*mal.Review, error)) (*mal.Review, error) {
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	if m.library.closing {
		return nil, errMALStale
	}
	return m.store.ChangeMALReview(context.Background(), func(r *mal.Review) (*mal.Review, error) {
		if r == nil || r.ID != id {
			return nil, errMALStale
		}
		return change(r)
	})
}

func (m *MyAnimeList) cancelJob(id string) {
	if job := m.processing.Load(); job != nil && job.id == id {
		job.cancel()
	}
}

func (m *MyAnimeList) CloseReview(id string) error {
	_, err := m.edit(id, func(*mal.Review) (*mal.Review, error) { m.cancelJob(id); return nil, nil })
	return err
}

func (m *MyAnimeList) SetDestinations(id, destination string, numbers []int) (*mal.Review, error) {
	if len(numbers) == 0 || len(numbers) > storygraph.MaxRows {
		return nil, errors.New("invalid row selection")
	}
	return m.edit(id, func(r *mal.Review) (*mal.Review, error) {
		if job := m.processing.Load(); job != nil && job.id == id {
			for _, number := range numbers {
				if job.target.Number == number {
					job.cancel()
					break
				}
			}
		}
		for _, number := range numbers {
			if number < 1 || number > len(r.Rows) {
				return nil, errMALStale
			}
			row := &r.Rows[number-1]
			row.Destination = destination
			if !row.Includes(mal.Manga) {
				row.MangaCatalog = nil
			}
			if !row.Includes(mal.Novels) {
				row.NovelCatalog = nil
			}
			for medium := range row.Matches {
				if !row.Includes(medium) {
					delete(row.Matches, medium)
				}
			}
		}
		return r, nil
	})
}

func (m *MyAnimeList) SetPolicies(id, mangaPolicy, novelsPolicy string) (*mal.Review, error) {
	return m.edit(id, func(r *mal.Review) (*mal.Review, error) {
		r.MangaPolicy, r.NovelsPolicy = mangaPolicy, novelsPolicy
		return r, nil
	})
}

func (m *MyAnimeList) SetQueue(id, state string) (*mal.Review, error) {
	// Temporary regression-testing action for the test profile.
	if state == "retry-all" {
		if m.library.info.Profile != "test" {
			return nil, errors.New("requeueing all matches requires the test profile")
		}
		return m.edit(id, func(r *mal.Review) (*mal.Review, error) {
			m.cancelJob(id)
			for i := range r.Rows {
				row := &r.Rows[i]
				row.Matches, row.MangaCatalog, row.NovelCatalog = nil, nil, nil
			}
			r.Queue = "running"
			return r, nil
		})
	}
	if state != "paused" && state != "running" && state != "retry" {
		return nil, errors.New("invalid queue state")
	}
	return m.edit(id, func(r *mal.Review) (*mal.Review, error) {
		r.Queue = state
		if state == "retry" {
			r.Queue = "running"
			m.cancelJob(id)
		}
		if state == "paused" {
			m.cancelJob(id)
		} else {
			for i := range r.Rows {
				for medium, match := range r.Rows[i].Matches {
					if match.State == "waiting" || (state == "retry" && match.State == "review") {
						delete(r.Rows[i].Matches, medium)
					}
				}
			}
		}
		return r, nil
	})
}

func (m *MyAnimeList) Decide(id string, number int, medium string, target storygraph.Target) (*mal.Review, error) {
	m.library.gate.RLock()
	epoch := m.library.dataEpoch
	m.library.gate.RUnlock()
	var ms *manga.Snapshot
	var ns *novelcatalog.Series
	var expectedMatch string
	if remoteMALTarget(medium, target) {
		r, err := m.store.MALReview(context.Background())
		if err != nil {
			return nil, err
		}
		if r == nil || r.ID != id {
			return nil, errMALStale
		}
		row, err := malRow(r, number, medium)
		if err != nil {
			return nil, err
		}
		expectedMatch = storygraph.Digest([]any{row.Destination, row.Matches[medium]})
		ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
		defer cancel()
		ms, ns, err = m.loadTarget(ctx, medium, target)
		if err != nil {
			return nil, err
		}
	}
	return m.edit(id, func(r *mal.Review) (*mal.Review, error) {
		if m.library.dataEpoch != epoch {
			return nil, errMALStale
		}
		row, err := malRow(r, number, medium)
		if err != nil {
			return nil, err
		}
		if expectedMatch != "" && expectedMatch != storygraph.Digest([]any{row.Destination, row.Matches[medium]}) {
			return nil, errMALStale
		}
		var result storygraph.Match
		switch target.Kind {
		case "discard":
			result.State = "discarded"
		case "manual":
			target.Title = strings.TrimSpace(target.Title)
			if target.Title == "" {
				target.Title = row.Title
			}
			if len(target.Title) > 1024 {
				return nil, errors.New("invalid target title")
			}
			result = ready(target)
		case "local":
			if target.ID == "" || len(target.ID) > 128 {
				return nil, errors.New("invalid local target")
			}
			result = ready(target)
		default:
			if ms == nil && ns == nil {
				return nil, errors.New("invalid target")
			}
			result = ready(target)
		}
		if medium == mal.Manga {
			row.MangaCatalog = ms
		} else {
			row.NovelCatalog = ns
		}
		setMALMatch(row, medium, result)
		return r, nil
	})
}

func remoteMALTarget(medium string, t storygraph.Target) bool {
	return (medium == mal.Manga && (manga.Candidate{Provider: t.Kind, ID: t.ID, Title: t.Title}).Valid()) ||
		(medium == mal.Novels && t.Kind == "ranobedb-series" && novelcatalog.ValidID(t.ID))
}

func (m *MyAnimeList) loadTarget(ctx context.Context, medium string, t storygraph.Target) (*manga.Snapshot, *novelcatalog.Series, error) {
	if !remoteMALTarget(medium, t) || (m.network != nil && m.network.LocalOnly()) {
		return nil, nil, errors.New("catalog target unavailable")
	}
	if medium == mal.Manga && m.mangaCatalog != nil {
		s, err := m.mangaCatalog.Detail(ctx, manga.Candidate{Provider: t.Kind, ID: t.ID, Title: t.Title})
		if err != nil {
			return nil, nil, err
		}
		if s.ID != t.ID || s.Provider != t.Kind {
			return nil, nil, errors.New("catalog target changed")
		}
		return &s, nil, s.Validate()
	}
	if medium == mal.Novels && m.novelCatalog != nil {
		s, err := m.novelCatalog.Series(ctx, t.ID)
		if err != nil {
			return nil, nil, err
		}
		if s.ID != t.ID {
			return nil, nil, errors.New("catalog target changed")
		}
		return nil, &s, s.Validate()
	}
	return nil, nil, errors.New("catalog unavailable")
}

func (m *MyAnimeList) FindTargets(medium, query string, remote bool) ([]storygraph.Target, error) {
	if !remote {
		return m.FindLocalTargets(medium, query)
	}
	if m.network != nil && m.network.LocalOnly() {
		return nil, errors.New("catalog unavailable in local-only mode")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	targets := []storygraph.Target{}
	switch {
	case medium == mal.Manga && m.mangaCatalog != nil:
		items, err := m.mangaCatalog.Search(ctx, query)
		if err != nil {
			return nil, err
		}
		for _, c := range items {
			if c.Valid() {
				targets = append(targets, storygraph.Target{Kind: c.Provider, ID: c.ID, Title: c.Title})
			}
		}
	case medium == mal.Novels && m.novelCatalog != nil:
		items, err := m.novelCatalog.Search(ctx, query, "", 1)
		if err != nil {
			return nil, err
		}
		for _, c := range items.Items {
			targets = append(targets, storygraph.Target{Kind: "ranobedb-series", ID: c.ID, Title: c.Title})
		}
	default:
		return nil, errors.New("catalog unavailable")
	}
	if len(targets) > 30 {
		targets = targets[:30]
	}
	return targets, nil
}

func (m *MyAnimeList) PreviewTarget(medium string, target storygraph.Target) (StoryTargetDetails, error) {
	d := StoryTargetDetails{Target: target}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	if target.Kind == "local" {
		if medium == mal.Manga {
			e, err := m.store.GetManga(ctx, target.ID)
			if err != nil {
				return d, err
			}
			d.Target.Title, d.Authors = e.Title, e.Authors
			if e.Catalog != nil {
				d.CoverURL = e.Catalog.CoverURL
			}
			return d, nil
		}
		if medium == mal.Novels {
			e, err := m.store.GetNovel(ctx, target.ID)
			if err != nil {
				return d, err
			}
			d.Target.Title, d.Authors = e.Title, e.Authors
			if e.Catalog != nil {
				d.CoverURL = e.Catalog.CoverURL
			}
			return d, nil
		}
	}
	ms, ns, err := m.loadTarget(ctx, medium, target)
	if err != nil {
		return d, err
	}
	if ms != nil {
		d.Target.Title, d.Authors, d.CoverURL = ms.Title, ms.Authors, ms.CoverURL
	}
	if ns != nil {
		d.Target.Title, d.CoverURL = ns.Title, ns.CoverURL
		for _, a := range ns.Authors {
			d.Authors = append(d.Authors, a.Name)
		}
	}
	return d, nil
}

func (m *MyAnimeList) DecideManualBatch(id, medium string, choices []StoryManualChoice) (*mal.Review, error) {
	if len(choices) == 0 || len(choices) > storygraph.MaxRows {
		return nil, errors.New("invalid row selection")
	}
	return m.edit(id, func(r *mal.Review) (*mal.Review, error) {
		for _, choice := range choices {
			row, err := malRow(r, choice.Number, medium)
			if err != nil {
				return nil, err
			}
			state := row.Matches[medium].State
			if state == "ready" || state == "discarded" {
				continue
			}
			title := strings.TrimSpace(choice.Title)
			if title == "" {
				title = row.Title
			}
			if len(title) > 1024 {
				return nil, errors.New("invalid target title")
			}
			setMALMatch(row, medium, ready(storygraph.Target{Kind: "manual", Title: title}))
		}
		return r, nil
	})
}

func malRow(r *mal.Review, number int, medium string) (*mal.ReviewRow, error) {
	if number < 1 || number > len(r.Rows) || r.Policy(medium) == "" || !r.Rows[number-1].Includes(medium) {
		return nil, errMALStale
	}
	return &r.Rows[number-1], nil
}

func setMALMatch(row *mal.ReviewRow, medium string, match storygraph.Match) {
	if row.Matches == nil {
		row.Matches = map[string]storygraph.Match{}
	}
	row.Matches[medium] = match
}

func (m *MyAnimeList) FindLocalTargets(medium, query string) ([]storygraph.Target, error) {
	m.library.gate.RLock()
	defer m.library.gate.RUnlock()
	return m.localTargets(context.Background(), medium, query)
}

func (m *MyAnimeList) localTargets(ctx context.Context, medium, query string) ([]storygraph.Target, error) {
	needle := storygraph.Fold(query)
	results := []storygraph.Target{}
	add := func(id, title string) {
		if len(results) < 30 && strings.Contains(storygraph.Fold(title), needle) {
			results = append(results, storygraph.Target{Kind: "local", ID: id, Title: title})
		}
	}
	switch medium {
	case mal.Manga:
		rows, err := m.store.ListManga(ctx)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			add(row.ID, row.Title)
		}
	case mal.Novels:
		rows, err := m.store.ListNovels(ctx, query)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			add(row.ID, row.Title)
		}
	default:
		return nil, errors.New("invalid import destination")
	}
	return results, nil
}

func (m *MyAnimeList) InspectImpact(id, medium string) (storygraph.Impact, error) {
	m.library.gate.RLock()
	defer m.library.gate.RUnlock()
	if m.library.closing {
		return storygraph.Impact{}, errMALStale
	}
	result, err := m.store.MALApplication(context.Background(), id, medium, "")
	if err == nil {
		result.Impact.Token = strconv.FormatUint(m.library.dataEpoch, 10) + ":" + result.Impact.Token
	}
	return result.Impact, err
}

func (m *MyAnimeList) Apply(id, medium, token string) (storygraph.Applied, error) {
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	epoch, token, ok := strings.Cut(token, ":")
	if m.library.closing || !ok || epoch != strconv.FormatUint(m.library.dataEpoch, 10) || token == "" {
		return storygraph.Applied{}, errMALStale
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	result, err := m.store.MALApplication(ctx, id, medium, token)
	if err == nil && result.Impact.Policy == "replace" {
		m.library.dataEpoch++
	}
	return result, err
}

// StartMyAnimeListWorker resumes a persisted running queue.
func StartMyAnimeListWorker(ctx context.Context, m *MyAnimeList) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		timer := time.NewTicker(time.Second)
		defer timer.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-timer.C:
				m.processNext(ctx)
			}
		}
	}()
	return done
}

func (m *MyAnimeList) processNext(ctx context.Context) {
	m.library.gate.RLock()
	r, err := m.store.MALReview(ctx)
	if err != nil || r == nil || r.Queue != "running" || m.library.closing {
		m.library.gate.RUnlock()
		return
	}
	var row mal.ReviewRow
	medium := ""
	for _, candidate := range r.Rows {
		for _, dest := range []string{mal.Manga, mal.Novels} {
			state := candidate.Matches[dest]
			if candidate.Includes(dest) && (state.State == "" || (state.State == "waiting" && state.RetryAt <= time.Now().Unix())) {
				row, medium = candidate, dest
				break
			}
		}
		if medium != "" {
			break
		}
	}
	if medium == "" {
		m.library.gate.RUnlock()
		return
	}
	request, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	job := &storyJob{id: r.ID, epoch: m.library.dataEpoch, target: storygraph.Processing{Number: row.Number, Medium: medium}, cancel: cancel}
	m.processing.Store(job)
	m.library.gate.RUnlock()
	defer m.processing.CompareAndSwap(job, nil)
	match, ms, ns := m.resolve(request, row, medium)
	m.library.gate.Lock()
	defer m.library.gate.Unlock()
	if request.Err() != nil || m.library.closing || m.library.dataEpoch != job.epoch {
		return
	}
	_, _ = m.store.ChangeMALReview(ctx, func(current *mal.Review) (*mal.Review, error) {
		if current == nil || current.ID != job.id || current.Queue != "running" {
			return nil, errMALStale
		}
		next, err := malRow(current, row.Number, medium)
		if err != nil || next.Destination != row.Destination || storygraph.Digest(next.Matches[medium]) != storygraph.Digest(row.Matches[medium]) {
			return nil, errMALStale
		}
		setMALMatch(next, medium, match)
		if medium == mal.Manga {
			next.MangaCatalog = ms
		} else {
			next.NovelCatalog = ns
		}
		return current, nil
	})
}

func (m *MyAnimeList) resolve(ctx context.Context, row mal.ReviewRow, medium string) (storygraph.Match, *manga.Snapshot, *novelcatalog.Series) {
	id, err := m.store.MALReceipt(ctx, medium, row.MALID)
	if err != nil {
		return waitCatalog("Could not check prior imports"), nil, nil
	}
	if id != "" {
		switch medium {
		case mal.Manga:
			if store, ok := m.store.(interface {
				GetManga(context.Context, string) (manga.Entry, error)
			}); ok {
				if e, err := store.GetManga(ctx, id); err == nil {
					return ready(storygraph.Target{Kind: "local", ID: id, Title: e.Title}), nil, nil
				}
			}
		case mal.Novels:
			if store, ok := m.store.(interface {
				GetNovel(context.Context, string) (novels.Novel, error)
			}); ok {
				if e, err := store.GetNovel(ctx, id); err == nil {
					return ready(storygraph.Target{Kind: "local", ID: id, Title: e.Title}), nil, nil
				}
			}
		}
	}
	targets, err := m.localTargets(ctx, medium, row.Title)
	if err != nil {
		return waitCatalog("Could not search the local library"), nil, nil
	}
	return m.rankCatalogMatches(ctx, row.Title, medium, targets, row.MALID)
}
