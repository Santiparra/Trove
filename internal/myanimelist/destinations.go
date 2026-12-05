package myanimelist

import (
	"errors"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/classification"
	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/storygraph"
)

// PlanManga and PlanNovel map one already-conciliated source row into a
// candidate and impact without writing anything. The caller owns matching,
// receipt storage and transactional application of the destination policy.
func PlanManga(row Row, policy string, current manga.Entry) (manga.Entry, storygraph.RowImpact) {
	impact := row.impact()
	if !storygraph.ValidPolicy(policy) {
		return current, pending(impact, errors.New("invalid import policy"))
	}
	if policy == "add" && current.ID != "" {
		return current, impact.RowImpact
	}
	next := current
	if policy == "replace" || current.ID == "" {
		next = manga.Entry{ID: row.localID("manga"), Title: row.Title}
	}
	next.Status = row.Status
	if row.ChaptersRead != nil {
		next.Chapter = *row.ChaptersRead
	}
	if row.VolumesRead != nil {
		next.VolumesRead = row.VolumesRead
	}
	if row.Rating != nil {
		next.Rating = row.Rating
	}
	if row.StartedOn != "" {
		next.StartedOn = row.StartedOn
	}
	if row.FinishedOn != "" {
		next.FinishedOn = row.FinishedOn
	}
	next.Notes = row.mergeNotes(next.Notes, false)
	var err error
	next.Classification, err = row.mergeTags(next.Classification)
	if err == nil {
		err = next.Validate()
	}
	if err != nil {
		return current, pending(impact, err)
	}
	impact = effect(impact, policy, current.ID, current, next)
	impact.changes(
		change("Status", current.Status, next.Status),
		change("Chapters read", strconv.Itoa(current.Chapter), strconv.Itoa(next.Chapter)),
		change("Volumes read", countText(current.VolumesRead), countText(next.VolumesRead)),
		change("Rating", ratingText(current.Rating), ratingText(next.Rating)),
		change("Start date", current.StartedOn, next.StartedOn),
		change("Finish date", current.FinishedOn, next.FinishedOn),
		change("Notes", current.Notes, next.Notes),
		change("Tags", strings.Join(current.Classification.Tags, ", "), strings.Join(next.Classification.Tags, ", ")),
	)
	return next, impact.RowImpact
}

func PlanNovel(row Row, policy string, current novels.Novel) (novels.Novel, storygraph.RowImpact) {
	impact := row.impact()
	if !storygraph.ValidPolicy(policy) {
		return current, pending(impact, errors.New("invalid import policy"))
	}
	if policy == "add" && current.ID != "" {
		return current, impact.RowImpact
	}
	next := current
	if policy == "replace" || current.ID == "" {
		next = novels.Novel{ID: row.localID("light-novels"), Title: row.Title}
	}
	next.Volumes = slices.Clone(next.Volumes)
	changesProgress := row.VolumesRead != nil && !reflect.DeepEqual(row.VolumesRead, next.Completed)
	if (next.ActiveRunID != "" || next.ActiveVolumeID != "") && (changesProgress || next.Status != row.Status) {
		return current, pending(impact, errors.New("finish the active reread before importing series progress or status"))
	}
	next.Status = row.Status
	if row.VolumesRead != nil && next.ActiveRunID == "" && next.ActiveVolumeID == "" {
		if err := markImportedVolumes(&next, *row.VolumesRead); err != nil {
			return current, pending(impact, err)
		}
	}
	if row.Rating != nil {
		next.Rating, next.RatingMode = row.Rating, "manual"
	}
	next.Notes = row.mergeNotes(next.Notes, true)
	if len(row.Tags) > 0 {
		tags, err := row.mergeTags(novelTerms(next))
		if err != nil {
			return current, pending(impact, err)
		}
		next.Classification = &tags
	}
	next.Canonicalize()
	if err := next.Validate(); err != nil {
		return current, pending(impact, err)
	}
	impact = effect(impact, policy, current.ID, current, next)
	impact.changes(
		change("Status", current.Status, next.Status),
		change("Volumes read", countText(current.Completed), countText(next.Completed)),
		change("Rating", ratingText(current.Rating), ratingText(next.Rating)),
		change("Notes", current.Notes, next.Notes),
		change("Tags", strings.Join(novelTerms(current).Tags, ", "), strings.Join(novelTerms(next).Tags, ", ")),
	)
	return next, impact.RowImpact
}

func markImportedVolumes(n *novels.Novel, count int) error {
	if count < 0 || count > novels.MaxVolumes || (n.Total != nil && count > *n.Total) {
		return errors.New("imported progress exceeds the local volume range")
	}
	indexes := make(map[int]int, len(n.Volumes))
	for i, volume := range n.Volumes {
		indexes[volume.Number] = i
	}
	for number := 1; number <= count; number++ {
		if i, ok := indexes[number]; ok {
			if !n.Volumes[i].HasCompleted() {
				n.Volumes[i].Cycle.Status = "read"
			}
			continue
		}
		// The aggregate requires internal record IDs, but the export supplies
		// no publication, edition metadata, or per-volume reading dates.
		id := storygraph.Digest([]string{"myanimelist:volume", n.ID, strconv.Itoa(number)})
		n.Volumes = append(n.Volumes, novels.Volume{ID: id, Number: number,
			Edition: books.Edition{ID: id + "-edition"}, Cycle: books.Cycle{ID: id + "-cycle", Status: "read"}})
	}
	n.Completed = &count
	return nil
}

func (r Row) localID(medium string) string {
	return storygraph.Digest([]string{r.SourceKey(), medium})
}

func (r Row) mergeNotes(notes string, series bool) string {
	key := r.SourceKey()
	notes = mergeSourceBlock(notes, key, r.Comments)
	if series {
		// Novels have no series dates outside reading journeys. Keep the dates
		// as sourced series information rather than creating a cycle.
		if r.StartedOn != "" {
			notes = mergeSourceBlock(notes, key+":start", "MAL start date: "+r.StartedOn)
		}
		if r.FinishedOn != "" {
			notes = mergeSourceBlock(notes, key+":finish", "MAL finish date: "+r.FinishedOn)
		}
	}
	return notes
}

func mergeSourceBlock(notes, key, text string) string {
	if text == "" {
		return notes
	}
	opening, closing := "["+key+"]\n", "\n[/"+key+"]"
	block := opening + strings.ReplaceAll(text, "[/", "[ /") + closing
	if start := strings.Index(notes, opening); start >= 0 {
		if end := strings.Index(notes[start+len(opening):], closing); end >= 0 {
			return notes[:start] + block + notes[start+len(opening)+end+len(closing):]
		}
	}
	if notes == "" {
		return block
	}
	return notes + "\n\n" + block
}

func (r Row) mergeTags(terms classification.Input) (classification.Input, error) {
	if len(r.Tags) == 0 {
		return terms, nil
	}
	terms.Tags = slices.Clone(terms.Tags)
	seen := map[string]bool{}
	for _, tag := range terms.Tags {
		seen[storygraph.Fold(tag)] = true
	}
	for _, tag := range r.Tags {
		if key := storygraph.Fold(tag); !seen[key] {
			terms.Tags = append(terms.Tags, tag)
			seen[key] = true
		}
	}
	return classification.Normalize(terms)
}

func novelTerms(n novels.Novel) classification.Input {
	if n.Classification != nil {
		return *n.Classification
	}
	return classification.Input{}
}

type rowEffect struct{ storygraph.RowImpact }

func (r Row) impact() rowEffect {
	return rowEffect{storygraph.RowImpact{Number: r.Number, Title: r.Title, Action: "kept"}}
}

func pending(e rowEffect, err error) storygraph.RowImpact {
	e.Action, e.Detail = "pending", err.Error()
	return e.RowImpact
}

func effect(e rowEffect, policy, id string, current, next any) rowEffect {
	if id == "" || policy == "replace" {
		e.Action = "added"
	} else if !reflect.DeepEqual(current, next) {
		e.Action = "updated"
	}
	return e
}

func (e *rowEffect) changes(changes ...storygraph.Change) {
	for _, c := range changes {
		if c.Before != c.After {
			e.Changes = append(e.Changes, c)
		}
	}
}

func change(field, before, after string) storygraph.Change {
	return storygraph.Change{Field: field, Before: before, After: after}
}

func countText(value *int) string {
	if value == nil {
		return "—"
	}
	return strconv.Itoa(*value)
}

func ratingText(value *float64) string {
	if value == nil {
		return "—"
	}
	return strconv.FormatFloat(*value, 'f', -1, 64)
}
