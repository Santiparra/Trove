package sqlite

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"github.com/Santiparra/Trove/internal/storygraph"
)

func readStoryGraph(ctx context.Context, db *sql.DB) (*storygraph.Review, error) {
	var raw string
	if err := db.QueryRowContext(ctx, "SELECT data_json FROM storygraph_review WHERE id=1").Scan(&raw); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	var review storygraph.Review
	if err := json.Unmarshal([]byte(raw), &review); err != nil {
		return nil, err
	}
	return &review, review.Validate()
}

func writeStoryGraph(ctx context.Context, db interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}, review *storygraph.Review) error {
	if review == nil {
		_, err := db.ExecContext(ctx, "DELETE FROM storygraph_review WHERE id=1")
		return err
	}
	if err := review.Validate(); err != nil {
		return err
	}
	raw, err := json.Marshal(review)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, "INSERT INTO storygraph_review(id,data_json) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json", string(raw))
	return err
}

func (s *Store) StoryGraphReview(ctx context.Context) (*storygraph.Review, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readStoryGraph(ctx, s.db)
}

func (s *Store) ChangeStoryGraphReview(ctx context.Context, change func(*storygraph.Review) (*storygraph.Review, error)) (*storygraph.Review, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	review, err := readStoryGraph(ctx, s.db)
	if err != nil {
		return nil, err
	}
	review, err = change(review)
	if err != nil {
		return nil, err
	}
	if err = writeStoryGraph(ctx, s.db, review); err != nil {
		return nil, err
	}
	s.changed()
	return review, nil
}
