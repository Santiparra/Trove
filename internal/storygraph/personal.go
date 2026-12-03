package storygraph

import (
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/classification"
)

func Date(s string) string {
	if _, err := time.Parse(time.DateOnly, s); err == nil {
		return s
	}
	return ""
}

func Terms(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if v := strings.TrimSpace(part); v != "" {
			out = append(out, v)
		}
	}
	return out
}

func (r Row) Format() string {
	switch Fold(r.Fields["format"]) {
	case "paperback", "hardcover":
		return Fold(r.Fields["format"])
	case "ebook", "e-book", "digital":
		return "digital"
	case "audiobook", "audio":
		return "audio"
	case "":
		return ""
	default:
		return "other"
	}
}

func (r Row) Personal(c *books.Cycle, history *[]books.Cycle, edition *books.Edition, notes *string, tags **classification.Input) error {
	status := strings.ReplaceAll(Fold(r.Fields["read status"]), " ", "-")
	switch status {
	case "currently-reading":
		status = "reading"
	case "dnf":
		status = "did-not-finish"
	}
	if !books.ValidStatus(status) {
		status = ""
	}
	key := r.SourceKey()
	dates := []string{}
	last := Date(r.Fields["last date read"])
	for _, raw := range strings.FieldsFunc(r.Fields["dates read"], func(c rune) bool { return c == ';' || c == ',' || c == '\n' }) {
		if d := Date(strings.TrimSpace(raw)); d != "" && !slices.Contains(dates, d) {
			dates = append(dates, d)
		}
	}
	if last != "" && !slices.Contains(dates, last) {
		dates = append(dates, last)
	}
	slices.Sort(dates)
	if last == "" && len(dates) > 0 {
		last = dates[len(dates)-1]
	}
	find := func(d string) *books.Cycle {
		if c.FinishedOn == d {
			return c
		}
		for i := range *history {
			if (*history)[i].FinishedOn == d {
				return &(*history)[i]
			}
		}
		return nil
	}
	undatedRead := func(c books.Cycle) bool { return c.Status == "read" && c.FinishedOn == "" }
	if undatedRead(*c) || slices.ContainsFunc(*history, undatedRead) {
		for _, d := range dates {
			if find(d) == nil {
				return errors.New("Hay una lectura local sin fecha de finalización. Confirmá su fecha en el historial local o descartá este destino antes de aplicar.")
			}
		}
	}
	for _, d := range dates {
		if find(d) != nil {
			continue
		}
		if d == last && (status == "read" || status == "") && (c.FinishedOn == "" && (c.StartedOn == "" || c.StartedOn <= d)) {
			c.FinishedOn = d
			continue
		}
		*history = append(*history, books.Cycle{ID: Digest([]string{c.ID, d}), Status: "read", FinishedOn: d, Edition: edition.ReadingEdition()})
	}
	if status != "" {
		c.Status = status
	}
	if r.Rating != nil {
		rated := c
		if last != "" && c.Status == "read" {
			if v := find(last); v != nil {
				rated = v
			}
		}
		rated.Rating = r.Rating
		rated.RatingAutomatic = false
	}
	switch Fold(r.Fields["owned?"]) {
	case "yes", "true":
		edition.Owned = true
	case "no", "false":
		edition.Owned = false
	}
	if text := r.Fields["review"]; text != "" {
		opening, closing := "[StoryGraph · "+key[:12]+"]", "[/StoryGraph · "+key[:12]+"]"
		block := opening + "\n" + strings.ReplaceAll(text, closing, "[/StoryGraph]") + "\n" + closing
		if start := strings.Index(*notes, opening+"\n"); start >= 0 {
			if end := strings.Index((*notes)[start:], "\n"+closing); end >= 0 {
				*notes = (*notes)[:start] + block + (*notes)[start+end+1+len(closing):]
			} else {
				*notes += "\n\n" + block
			}
		} else if *notes == "" {
			*notes = block
		} else {
			*notes += "\n\n" + block
		}
	}
	if incoming := Terms(r.Fields["tags"]); len(incoming) > 0 {
		var terms classification.Input
		if *tags != nil {
			terms = **tags
		}
		terms.Tags = slices.Clone(terms.Tags)
		seen := map[string]bool{}
		for _, tag := range terms.Tags {
			seen[Fold(tag)] = true
		}
		for _, tag := range incoming {
			if !seen[Fold(tag)] {
				terms.Tags = append(terms.Tags, tag)
				seen[Fold(tag)] = true
			}
		}
		normalized, err := classification.Normalize(terms)
		if err != nil {
			return err
		}
		*tags = &normalized
	}
	return c.Validate()
}

func (r Row) ReadingWarning(known int) string {
	count, _ := strconv.Atoi(r.Fields["read count"])
	if count > known {
		return "Hay lecturas sin identificar por fecha; no se importaron ciclos adicionales."
	}
	if r.Fields["last date read"] != "" && Date(r.Fields["last date read"]) == "" {
		return "La fecha de última lectura no se pudo interpretar."
	}
	return ""
}

func PersonalChanges(old, next books.Cycle, oldOwned, nextOwned bool, oldHistory, nextHistory []books.Cycle, oldNotes, nextNotes string, oldTags, nextTags *classification.Input) []Change {
	rating := func(c books.Cycle) string {
		if c.Rating == nil {
			return "—"
		}
		return fmt.Sprintf("%g", *c.Rating)
	}
	owned := func(v bool) string {
		if v {
			return "Sí"
		}
		return "No"
	}
	changes := []Change{}
	for _, c := range []Change{
		{"Estado", old.Status, next.Status}, {"Puntaje", rating(old), rating(next)},
		{"En propiedad", owned(oldOwned), owned(nextOwned)}, {"Última lectura", old.FinishedOn, next.FinishedOn},
		{"Lecturas anteriores", strconv.Itoa(len(oldHistory)), strconv.Itoa(len(nextHistory))},
	} {
		if c.Before != c.After {
			changes = append(changes, c)
		}
	}
	oldCycles := make(map[string]books.Cycle, len(oldHistory))
	for _, c := range oldHistory {
		oldCycles[c.ID] = c
	}
	for _, c := range nextHistory {
		before, after := rating(oldCycles[c.ID]), rating(c)
		if before != after {
			label := "Puntaje de lectura anterior"
			if c.FinishedOn != "" {
				label += " (" + c.FinishedOn + ")"
			}
			changes = append(changes, Change{label, before, after})
		}
	}
	if oldNotes != nextNotes {
		changes = append(changes, Change{"Nota", "", "Se incorpora o actualiza la reseña de StoryGraph"})
	}
	if Digest(oldTags) != Digest(nextTags) {
		changes = append(changes, Change{"Etiquetas", "", "Se incorporan las etiquetas personales nuevas"})
	}
	return changes
}
