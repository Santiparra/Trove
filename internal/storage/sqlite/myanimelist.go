package sqlite

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"path/filepath"
	"time"

	"github.com/Santiparra/Trove/internal/manga"
	mal "github.com/Santiparra/Trove/internal/myanimelist"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/storygraph"
)

func readMAL(ctx context.Context, db storyGraphReader) (*mal.Review, error) {
	var raw string
	if err := db.QueryRowContext(ctx, "SELECT data_json FROM myanimelist_review WHERE id=1").Scan(&raw); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	var review mal.Review
	if err := json.Unmarshal([]byte(raw), &review); err != nil {
		return nil, err
	}
	return &review, review.Validate()
}

type malWriter interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

func writeMAL(ctx context.Context, db malWriter, r *mal.Review) error {
	if r == nil {
		_, err := db.ExecContext(ctx, "DELETE FROM myanimelist_review WHERE id=1")
		return err
	}
	if err := r.Validate(); err != nil {
		return err
	}
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, "INSERT INTO myanimelist_review(id,data_json) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json", string(raw))
	return err
}

func readMALReceipts(ctx context.Context, db storyGraphReader) ([]mal.Receipt, error) {
	rows, err := db.QueryContext(ctx, "SELECT medium,mal_id,local_id FROM myanimelist_receipts ORDER BY medium,mal_id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var receipts []mal.Receipt
	for rows.Next() {
		var r mal.Receipt
		if err := rows.Scan(&r.Medium, &r.MALID, &r.ID); err != nil {
			return nil, err
		}
		receipts = append(receipts, r)
	}
	return receipts, rows.Err()
}

func writeMALReceipt(ctx context.Context, db malWriter, r mal.Receipt) error {
	if !r.Valid() {
		return errors.New("invalid MyAnimeList receipt")
	}
	_, err := db.ExecContext(ctx, "INSERT INTO myanimelist_receipts(medium,mal_id,local_id) VALUES (?,?,?) ON CONFLICT(medium,mal_id) DO UPDATE SET local_id=excluded.local_id", r.Medium, r.MALID, r.ID)
	return err
}

func (s *Store) MALReview(ctx context.Context) (*mal.Review, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readMAL(ctx, s.db)
}

func (s *Store) ChangeMALReview(ctx context.Context, change func(*mal.Review) (*mal.Review, error)) (*mal.Review, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := readMAL(ctx, s.db)
	if err != nil {
		return nil, err
	}
	r, err = change(r)
	if err != nil {
		return nil, err
	}
	if err = writeMAL(ctx, s.db, r); err != nil {
		return nil, err
	}
	s.changed()
	return r, nil
}

func (s *Store) MALReceipt(ctx context.Context, medium, id string) (string, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var local string
	err := s.db.QueryRowContext(ctx, "SELECT local_id FROM myanimelist_receipts WHERE medium=? AND mal_id=?", medium, id).Scan(&local)
	if errors.Is(err, sql.ErrNoRows) {
		err = nil
	}
	return local, err
}

type malPlan struct {
	Impact   storygraph.Impact
	Manga    map[string]manga.Entry
	Novels   map[string]novels.Novel
	Receipts []mal.Receipt
}

func planMAL(ctx context.Context, db storyGraphReader, id, medium string) (malPlan, error) {
	r, err := readMAL(ctx, db)
	if err != nil {
		return malPlan{}, err
	}
	if r == nil || r.ID != id || r.Policy(medium) == "" {
		return malPlan{}, errors.New("invalid MyAnimeList review or destination")
	}
	policy := r.Policy(medium)
	p := malPlan{Impact: storygraph.Impact{Medium: medium, Policy: policy, Rows: []storygraph.RowImpact{}}, Manga: map[string]manga.Entry{}, Novels: map[string]novels.Novel{}}
	ms, ns := map[string]manga.Entry{}, map[string]novels.Novel{}
	var prior any
	if medium == mal.Manga {
		entries, err := readManga(ctx, db)
		if err != nil {
			return p, err
		}
		for _, e := range entries {
			ms[e.ID] = e
		}
		prior = ms
		if policy == "replace" {
			p.Impact.Removed = len(ms)
		}
	} else {
		entries, err := readNovels(ctx, db)
		if err != nil {
			return p, err
		}
		for _, e := range entries {
			ns[e.ID] = e
			if policy == "replace" {
				p.Impact.RemovedVolumes += len(e.Volumes)
			}
		}
		prior = ns
		if policy == "replace" {
			p.Impact.Removed = len(ns)
		}
	}
	receipts, err := readMALReceipts(ctx, db)
	if err != nil {
		return p, err
	}
	links := map[string]string{}
	for _, receipt := range receipts {
		if receipt.Medium == medium {
			links[receipt.MALID] = receipt.ID
		}
	}
	seen := map[string]bool{}
	seenCatalog := map[string]bool{}
	for _, row := range r.Rows {
		if row.Destination == "" {
			p.Impact.Undecided++
		}
		if !row.Includes(medium) {
			continue
		}
		m := row.Matches[medium]
		effect := storygraph.RowImpact{Number: row.Number, Title: row.Title, Action: "pending"}
		localID := ""
		catalogKey := ""
		switch m.State {
		case "discarded":
			effect.Action = "discarded"
		case "ready":
			t := m.Target
			source := row.Row
			key := links[row.MALID]
			if key == "" {
				key = source.LocalID(medium)
			}
			if t.Kind == "local" {
				key = t.ID
			}
			if t.Kind == "manual" && t.Title != "" {
				source.Title = t.Title
			}
			if t.Kind != "local" && t.Kind != "manual" && row.MangaCatalog == nil && row.NovelCatalog == nil {
				effect.Detail = "Unsupported import target"
				break
			}
			if t.Kind == "local" && ms[key].ID == "" && ns[key].ID == "" {
				effect.Detail = "The local target no longer exists"
				break
			}
			if medium == mal.Manga {
				if snap := row.MangaCatalog; snap != nil {
					catalogKey = snap.Provider + ":" + snap.ID
					var linked string
					for id, e := range ms {
						if e.Catalog != nil && e.Catalog.Provider == snap.Provider && e.Catalog.ID == snap.ID {
							if linked == "" || id < linked {
								linked = id
							}
						}
					}
					if linked != "" {
						key = linked
					}
					if c := ms[key].Catalog; c != nil && (c.Provider != snap.Provider || c.ID != snap.ID) && policy != "replace" {
						effect.Detail = "The existing manga has a different catalog link"
						break
					}
					if ms[key].ID == "" {
						source.Title = snap.Title
					}
				}
				e, impact := mal.PlanManga(source, policy, ms[key])
				if row.MangaCatalog != nil && (impact.Action == "added" || impact.Action == "updated" || (policy == "update" && impact.Action == "kept")) && e.Catalog == nil {
					e.Catalog = row.MangaCatalog
					if impact.Action == "kept" {
						impact.Action = "updated"
					}
					if ms[key].ID == "" || policy == "replace" {
						e.Authors, e.Artists = e.Catalog.Authors, e.Catalog.Artists
					}
				}
				effect = impact
				localID = e.ID
				if impact.Action == "added" || impact.Action == "updated" {
					if !seen[localID] && !seenCatalog[catalogKey] {
						p.Manga[localID] = e
					}
				}
			} else {
				if snap := row.NovelCatalog; snap != nil {
					catalogKey = "ranobedb:" + snap.ID
					var linked string
					for id, e := range ns {
						if e.Catalog != nil && e.Catalog.ID == snap.ID {
							if linked == "" || id < linked {
								linked = id
							}
						}
					}
					if linked != "" {
						key = linked
					}
					if c := ns[key].Catalog; c != nil && c.ID != snap.ID && policy != "replace" {
						effect.Detail = "The existing novel has a different catalog link"
						break
					}
					if ns[key].ID == "" {
						source.Title = snap.Title
					}
				}
				e, impact := mal.PlanNovel(source, policy, ns[key])
				if row.NovelCatalog != nil && (impact.Action == "added" || impact.Action == "updated" || (policy == "update" && impact.Action == "kept")) && e.Catalog == nil {
					e.Catalog = row.NovelCatalog
					if impact.Action == "kept" {
						impact.Action = "updated"
					}
					if ns[key].ID == "" || policy == "replace" {
						for _, a := range e.Catalog.Authors {
							e.Authors = append(e.Authors, a.Name)
						}
					}
				}
				effect = impact
				localID = e.ID
				if impact.Action == "added" || impact.Action == "updated" {
					if !seen[localID] && !seenCatalog[catalogKey] {
						p.Novels[localID] = e
					}
				}
			}
			if effect.Action != "pending" {
				if seen[localID] || seenCatalog[catalogKey] {
					effect.Action = "pending"
					effect.Detail = "Another row already uses this destination"
				} else {
					seen[localID] = true
					if catalogKey != "" {
						seenCatalog[catalogKey] = true
					}
					p.Receipts = append(p.Receipts, mal.Receipt{Medium: medium, MALID: row.MALID, ID: localID})
				}
			}
		default:
			effect.Detail = m.Detail
		}
		switch effect.Action {
		case "added":
			p.Impact.Added++
		case "updated":
			p.Impact.Updated++
		case "kept":
			p.Impact.Kept++
		case "discarded":
			p.Impact.Discarded++
		default:
			p.Impact.Pending++
		}
		p.Impact.Rows = append(p.Impact.Rows, effect)
	}
	p.Impact.Allowed = p.Impact.Added+p.Impact.Updated > 0
	for _, receipt := range p.Receipts {
		if links[receipt.MALID] != receipt.ID {
			p.Impact.Allowed = true
			break
		}
	}
	if policy == "replace" {
		p.Impact.Allowed = p.Impact.Pending == 0 && p.Impact.Undecided == 0 && len(p.Impact.Rows) > 0
		p.Impact.ClearsLibrary = len(p.Receipts) == 0 && p.Impact.Removed > 0
	}
	// Include the reviewed decisions and destination baseline, even where a
	// concurrent edit would leave the same counts or proposed field values.
	p.Impact.Token = storygraph.Digest([]any{id, r.Rows, prior, links, p})
	return p, nil
}

func (s *Store) MALApplication(ctx context.Context, id, medium, token string) (storygraph.Applied, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := planMAL(ctx, s.db, id, medium)
	out := storygraph.Applied{Impact: p.Impact}
	if err != nil || token == "" {
		return out, err
	}
	if !p.Impact.Allowed || p.Impact.Token != token {
		return out, errors.New("the import impact changed; review it again before applying")
	}
	replace := p.Impact.Policy == "replace"
	if replace {
		generation := rand.Text()
		out.BackupPath = filepath.Join(filepath.Dir(s.path), "before-myanimelist-"+generation+".sqlite")
		if err = nativeCopy(ctx, s.db, out.BackupPath, generation, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
			return out, err
		}
		if _, err = s.ReadNative(ctx, out.BackupPath); err != nil {
			return out, err
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	verified, err := planMAL(ctx, tx, id, medium)
	if err != nil {
		return out, err
	}
	if verified.Impact.Token != token {
		return out, errors.New("the library changed; review the import impact again")
	}
	if replace {
		stmt := "DELETE FROM novels"
		if medium == mal.Manga {
			stmt = "DELETE FROM manga"
		}
		if _, err = tx.ExecContext(ctx, stmt); err != nil {
			return out, err
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM myanimelist_receipts WHERE medium=?", medium); err != nil {
			return out, err
		}
		if medium == mal.Novels {
			if _, err = tx.ExecContext(ctx, "DELETE FROM storygraph_receipts WHERE medium=?", medium); err != nil {
				return out, err
			}
		}
	}
	for _, e := range p.Manga {
		var exists bool
		if err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM manga WHERE id=?)", e.ID).Scan(&exists); err != nil {
			return out, err
		}
		if err = writeManga(ctx, tx, e, !exists); err != nil {
			return out, err
		}
	}
	for _, e := range p.Novels {
		if err = writeNovel(ctx, tx, e); err != nil {
			return out, err
		}
	}
	for _, r := range p.Receipts {
		if err = writeMALReceipt(ctx, tx, r); err != nil {
			return out, err
		}
	}
	r, err := readMAL(ctx, tx)
	if err != nil {
		return out, err
	}
	r.Applied = true
	if err = writeMAL(ctx, tx, r); err != nil {
		return out, err
	}
	if err = tx.Commit(); err != nil {
		return out, err
	}
	s.changed()
	return out, nil
}
