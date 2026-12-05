package novels

import (
	"context"
	"crypto/rand"
	"errors"

	"github.com/Santiparra/Trove/internal/books"
)

// RecoverCompleted restores an unknown counter from consecutive completed volumes.
func (n *Novel) RecoverCompleted() {
	if n.Completed == nil && len(n.Readings) == 0 && n.ActiveVolumeID == "" {
		n.advanceCompleted()
	}
}

// UpdateImportedProgress extends a saved counter only when this import adds
// completion evidence for the next volume in the sequence.
func (n *Novel) UpdateImportedProgress(previous Novel) {
	before := n.Completed
	defer func() {
		if n.Status == "reading" && n.NextNumber() == 0 {
			n.Completed = before
		}
	}()
	if n.Completed == nil {
		n.RecoverCompleted()
		return
	}
	if n.ActiveRunID != "" || n.ActiveVolumeID != "" {
		return
	}
	next := *n.Completed + 1
	for _, v := range previous.Volumes {
		if v.Number == next && v.HasCompleted() {
			return
		}
	}
	n.advanceCompleted()
}

func (n *Novel) advanceCompleted() {
	if n.ActiveRunID != "" {
		return
	}
	completed := map[int]bool{}
	for _, v := range n.Volumes {
		completed[v.Number] = v.HasCompleted()
	}
	count := 0
	if n.Completed != nil {
		count = *n.Completed
	}
	old := count
	for completed[count+1] && (n.Total == nil || count < *n.Total) {
		count++
	}
	if count > old {
		n.Completed = &count
	}
}

func (n *Novel) fillEarlier(number int) {
	indices := make(map[int]int, len(n.Volumes))
	for i, v := range n.Volumes {
		indices[v.Number] = i
	}
	for i := 1; i < number; i++ {
		index, exists := indices[i]
		if !exists {
			n.Volumes = append(n.Volumes, newVolume(i))
			index = len(n.Volumes) - 1
		}
		v := &n.Volumes[index]
		if v.HasCompleted() {
			continue
		}
		if v.Cycle.HasReading() {
			v.History = append(v.History, books.Cycle{ID: rand.Text(), Status: "read", Edition: v.Edition.ReadingEdition()})
		} else {
			v.Cycle.Status = "read"
		}
	}
	n.advanceCompleted()
}

func (n *Novel) trackVolume(number int, finish, fill bool, today string) error {
	if err := n.validateVolumeAction(number); err != nil {
		return err
	}
	if fill {
		n.fillEarlier(number)
	}
	if n.Completed == nil {
		zero := 0
		n.Completed = &zero
	}
	if number <= *n.Completed {
		return errors.New("This volume is already completed")
	}
	v := volumeAt(n, number)
	if v.HasCompleted() {
		return errors.New("This volume is already completed")
	}
	status := "reading"
	if finish {
		status = "read"
	}
	cycle, err := v.Cycle.Transition(status, today, false, false)
	if err != nil {
		return err
	}
	v.Cycle = cycle
	if finish {
		n.advanceCompleted()
		if n.Total != nil && *n.Completed == *n.Total {
			n.Status = "read"
		} else if n.Status == "reading" {
			n.Status = "up-next"
		}
		return nil
	}
	if number != n.NextNumber() {
		n.ActiveVolumeID, n.PreviousStatus = v.ID, n.Status
	}
	n.Status = "reading"
	return nil
}

func (n Novel) validateVolumeAction(number int) error {
	if number < 1 || number > MaxVolumes || (n.Total != nil && number > *n.Total) {
		return errors.New("Volume number is out of range")
	}
	if n.ActiveRunID != "" || n.ActiveVolumeID != "" || n.Status == "read" {
		return errors.New("Adjust this volume outside an active reread or completed series")
	}
	return nil
}

func (s *Service) TrackVolume(ctx context.Context, id string, number int, finish, fill bool) (Novel, error) {
	n, err := s.Get(ctx, id)
	if err != nil {
		return Novel{}, err
	}
	if n.Status == "reading" && n.NextNumber() != number {
		return Novel{}, errors.New("Finish or pause the active volume before selecting a different one")
	}
	if err = n.trackVolume(number, finish, fill, s.today()); err != nil {
		return Novel{}, err
	}
	return s.persist(ctx, n)
}

// FillReadingGaps marks earlier volumes only after an explicit user decision.
func (s *Service) FillReadingGaps(ctx context.Context, id string, number int) (Novel, error) {
	n, err := s.Get(ctx, id)
	if err != nil {
		return Novel{}, err
	}
	if err = n.validateVolumeAction(number); err != nil {
		return Novel{}, err
	}
	found := false
	for _, v := range n.Volumes {
		if v.Number == number && v.HasCompleted() {
			found = true
			break
		}
	}
	if !found {
		return Novel{}, errors.New("The selected volume is no longer completed")
	}
	previous := n.Completed
	n.fillEarlier(number)
	if n.Status == "reading" && n.NextNumber() == 0 {
		n.Completed = previous
	}
	return s.persist(ctx, n)
}
