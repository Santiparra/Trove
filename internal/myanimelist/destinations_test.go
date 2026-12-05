package myanimelist

import (
	"reflect"
	"strings"
	"testing"

	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/novels"
)

func TestNovelImportUsesDestinationPolicy(t *testing.T) {
	seven, nine := 7, 9
	row := Row{MALID: "42", Title: "Synthetic novel", Status: "paused", VolumesRead: &nine}
	current, impact := PlanNovel(row, "add", novels.Novel{})
	if impact.Action != "added" || len(current.Volumes) != 9 {
		t.Fatalf("initial import failed: %+v", impact)
	}
	current.Volumes[0].Cycle.FinishedOn = "2025-01-02"
	current.Volumes[0].Notes = "local volume note"
	row.VolumesRead = &seven
	row.StartedOn = "2024-01-01"
	kept, impact := PlanNovel(row, "add", current)
	if impact.Action != "kept" || !reflect.DeepEqual(kept, current) {
		t.Fatal("add overwrote a match")
	}
	next, impact := PlanNovel(row, "update", current)
	if impact.Action != "updated" || *next.Completed != 7 || len(next.Volumes) != 9 ||
		!reflect.DeepEqual(current.Volumes, next.Volumes) || !strings.Contains(next.Notes, row.StartedOn) ||
		next.Volumes[0].Cycle.StartedOn != "" {
		t.Fatalf("update did not preserve individual volumes: %+v", impact)
	}
	again, impact := PlanNovel(row, "update", next)
	if impact.Action != "kept" || !reflect.DeepEqual(again, next) {
		t.Fatal("reimport was not idempotent")
	}
	rebuilt, impact := PlanNovel(row, "replace", current)
	if impact.Action != "added" || *rebuilt.Completed != 7 || len(rebuilt.Volumes) != 7 {
		t.Fatalf("unexpected rebuild candidate: %+v", impact)
	}
	for _, v := range rebuilt.Volumes {
		if v.Cycle.Status != "read" || v.Cycle.StartedOn != "" || v.Cycle.FinishedOn != "" || len(v.History) != 0 || v.Catalog != nil {
			t.Fatal("import fabricated a date, publication or reread")
		}
	}
}

func TestMangaImportKeepsIndependentProgressAndPersonalData(t *testing.T) {
	zero, seven := 0, 7
	row := Row{MALID: "42", Title: "Synthetic manga", Status: "reading", ChaptersRead: &zero, VolumesRead: &seven,
		Comments: "First comment", Tags: []string{"tag", "New"}}
	current := manga.Entry{ID: "local", Title: "Local title", Chapter: 12, Status: "reading", StartedOn: "2024-01-01", Notes: "Local note"}
	current.Classification.Tags = []string{"Tag"}
	next, impact := PlanManga(row, "update", current)
	if impact.Action != "updated" || next.Chapter != 0 || next.VolumesRead == nil || *next.VolumesRead != 7 || next.StartedOn != current.StartedOn ||
		next.Title != current.Title || len(next.Classification.Tags) != 2 || !strings.Contains(next.Notes, current.Notes) {
		t.Fatalf("unexpected manga update: %+v", impact)
	}
	row.Comments = "Updated comment"
	row.VolumesRead = nil
	again, impact := PlanManga(row, "update", next)
	if impact.Action != "updated" || *again.VolumesRead != 7 || strings.Contains(again.Notes, "First comment") ||
		strings.Count(again.Notes, "Updated comment") != 1 || !strings.Contains(again.Notes, current.Notes) {
		t.Fatal("reimport duplicated the note or cleared an absent preference")
	}
}
