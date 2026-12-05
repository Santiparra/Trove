package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/Santiparra/Trove/internal/manga"
)

func scanManga(row scanner) (manga.Entry, error) {
	var e manga.Entry
	var id, raw string
	if err := row.Scan(&id, &raw); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			err = manga.ErrNotFound
		}
		return e, err
	}
	if err := json.Unmarshal([]byte(raw), &e); err != nil {
		return e, err
	}
	if e.ID != id {
		return e, errors.New("inconsistent manga entry identity")
	}
	return e, e.Validate()
}

func readManga(ctx context.Context, db storyGraphReader) ([]manga.Entry, error) {
	rows, err := db.QueryContext(ctx, "SELECT id,data_json FROM manga ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []manga.Entry{}
	for rows.Next() {
		e, err := scanManga(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, e)
	}
	return items, rows.Err()
}

func (s *Store) ListManga(ctx context.Context) ([]manga.Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readManga(ctx, s.db)
}

func (s *Store) GetManga(ctx context.Context, id string) (manga.Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return scanManga(s.db.QueryRowContext(ctx, "SELECT id,data_json FROM manga WHERE id=?", id))
}

func writeManga(ctx context.Context, db interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}, e manga.Entry, create bool) error {
	if err := e.Validate(); err != nil {
		return err
	}
	raw, err := json.Marshal(e)
	if err != nil {
		return err
	}
	query := "UPDATE manga SET data_json=? WHERE id=?"
	if create {
		query = "INSERT INTO manga(data_json,id) VALUES(?,?)"
	}
	return requireManga(db.ExecContext(ctx, query, string(raw), e.ID))
}

func requireManga(result sql.Result, err error) error {
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err == nil && count != 1 {
		return manga.ErrNotFound
	}
	return err
}

func (s *Store) SaveManga(ctx context.Context, e manga.Entry, create bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := writeManga(ctx, s.db, e, create); err != nil {
		return err
	}
	s.changed()
	return nil
}

func (s *Store) DeleteManga(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := requireManga(s.db.ExecContext(ctx, "DELETE FROM manga WHERE id=?", id)); err != nil {
		return err
	}
	s.changed()
	return nil
}
