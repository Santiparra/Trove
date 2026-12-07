package sqlite

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"path/filepath"
	"time"

	"github.com/Santiparra/Trove/internal/anime"
)

func readAnime(ctx context.Context, db storyGraphReader) ([]anime.Entry, error) {
	rows, err := db.QueryContext(ctx, "SELECT id, mal_id, data_json FROM anime ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := []anime.Entry{}
	for rows.Next() {
		var id, raw string
		var malID sql.NullString
		var e anime.Entry
		if err := rows.Scan(&id, &malID, &raw); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(raw), &e); err != nil {
			return nil, err
		}
		if e.ID != id || e.MALID != malID.String {
			return nil, errors.New("inconsistent anime identity")
		}
		if err := e.Validate(); err != nil {
			return nil, err
		}
		entries = append(entries, e)
	}
	return entries, rows.Err()
}

// ReplaceAnimeImport writes the reviewed final set atomically. Rebuilds retain
// a recoverable copy of the whole profile first.
func (s *Store) ReplaceAnimeImport(ctx context.Context, entries []anime.Entry, rebuild bool) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var path string
	if rebuild {
		id := rand.Text()
		path = filepath.Join(filepath.Dir(s.path), "before-anime-import-"+id+".sqlite")
		if err := nativeCopy(ctx, s.db, path, id, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
			return "", err
		}
		if _, err := s.ReadNative(ctx, path); err != nil {
			return "", err
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, "DELETE FROM anime"); err != nil {
		return "", err
	}
	for _, e := range entries {
		if _, err = writeAnime(ctx, tx, e, false); err != nil {
			return "", err
		}
	}
	if err = tx.Commit(); err != nil {
		return "", err
	}
	s.changed()
	return path, nil
}

func (s *Store) ListAnime(ctx context.Context) ([]anime.Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readAnime(ctx, s.db)
}

// SaveAnime updates by local identity; watch data and catalog identity are
// persisted together. Creation never replaces an existing title or MAL ID.
func (s *Store) SaveAnime(ctx context.Context, e anime.Entry, create bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := e.Validate(); err != nil {
		return err
	}
	if create {
		if _, err := writeAnime(ctx, s.db, e, false); err != nil {
			return err
		}
	} else {
		raw, err := json.Marshal(e)
		if err != nil {
			return err
		}
		res, err := s.db.ExecContext(ctx, "UPDATE anime SET mal_id=NULLIF(?, ''),data_json=? WHERE id=?", e.MALID, string(raw), e.ID)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n != 1 {
			return errors.New("anime entry no longer exists")
		}
	}
	s.changed()
	return nil
}

func writeAnime(ctx context.Context, db malWriter, e anime.Entry, insertOnly bool) (sql.Result, error) {
	if err := e.Validate(); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(e)
	if err != nil {
		return nil, err
	}
	stmt := "INSERT INTO anime(id, mal_id, data_json) VALUES(?, NULLIF(?, ''), ?)"
	if insertOnly {
		stmt += " ON CONFLICT(mal_id) DO NOTHING"
	}
	return db.ExecContext(ctx, stmt, e.ID, e.MALID, string(raw))
}

// AddAnimeBatch atomically adds imported entries, keeping existing MAL matches
// intact. A local entry ID collision unrelated to MAL still fails the batch.
func (s *Store) AddAnimeBatch(ctx context.Context, entries []anime.Entry) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var added int
	for _, e := range entries {
		if e.MALID == "" {
			return 0, errors.New("an anime import requires a MyAnimeList ID")
		}
		res, err := writeAnime(ctx, tx, e, true)
		if err != nil {
			return 0, err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return 0, err
		}
		added += int(n)
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if added > 0 {
		s.changed()
	}
	return added, nil
}
