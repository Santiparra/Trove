package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/Santiparra/Trove/internal/manhwa"
)

func scanManhwa(row scanner) (manhwa.Entry, error) {
	var id, raw string
	var entry manhwa.Entry
	if err := row.Scan(&id, &raw); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			err = manhwa.ErrNotFound
		}
		return entry, err
	}
	if err := json.Unmarshal([]byte(raw), &entry); err != nil {
		return entry, err
	}
	if id != entry.ID {
		return entry, errors.New("identidad de manhwa inconsistente")
	}
	return entry, nil
}
func readManhwa(ctx context.Context, db *sql.DB) ([]manhwa.Entry, error) {
	rows, err := db.QueryContext(ctx, "SELECT id,data_json FROM manhwa ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []manhwa.Entry{}
	for rows.Next() {
		item, err := scanManhwa(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
func (s *Store) ListManhwa(ctx context.Context) ([]manhwa.Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readManhwa(ctx, s.db)
}
func (s *Store) GetManhwa(ctx context.Context, id string) (manhwa.Entry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return scanManhwa(s.db.QueryRowContext(ctx, "SELECT id,data_json FROM manhwa WHERE id=?", id))
}
func writeManhwa(ctx context.Context, db interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}, item manhwa.Entry, create bool) error {
	raw, err := json.Marshal(item)
	if err != nil {
		return err
	}
	query := "UPDATE manhwa SET data_json=? WHERE id=?"
	if create {
		query = "INSERT INTO manhwa(data_json,id) VALUES(?,?)"
	}
	result, err := db.ExecContext(ctx, query, string(raw), item.ID)
	return requireManhwa(result, err)
}
func requireManhwa(result sql.Result, err error) error {
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count != 1 {
		return manhwa.ErrNotFound
	}
	return nil
}
func (s *Store) SaveManhwa(ctx context.Context, item manhwa.Entry, create bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := writeManhwa(ctx, s.db, item, create); err != nil {
		return err
	}
	s.changed()
	return nil
}
func (s *Store) DeleteManhwa(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := requireManhwa(s.db.ExecContext(ctx, "DELETE FROM manhwa WHERE id=?", id)); err != nil {
		return err
	}
	s.changed()
	return nil
}
