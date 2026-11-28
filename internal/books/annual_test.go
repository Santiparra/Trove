package books

import (
	"testing"

	"github.com/Santiparra/Trove/internal/catalog"
)

func TestAnnualReadingUsesDatedCyclesAndDistinctStartedBooks(t *testing.T) {
	pages, high, low := 420, 9.25, 7.0
	items := []Book{
		{ID: "a", Title: "A", Edition: Edition{Language: "es", Catalog: &catalog.Snapshot{Edition: catalog.Edition{Pages: &pages}}},
			Cycle:   Cycle{Status: "read", StartedOn: "2026-07-01", FinishedOn: "2026-07-06", Rating: &low},
			History: []Cycle{{Status: "read", StartedOn: "2026-01-01", FinishedOn: "2026-02-02", Rating: &high, Edition: &ReadingEdition{Language: "en"}}}},
		{ID: "b", Title: "B", Cycle: Cycle{Status: "read", StartedOn: "2025-12-01", FinishedOn: "2026-02-04", Rating: &low}},
		{ID: "c", Cycle: Cycle{Status: "reading", StartedOn: "2026-02-01"}},
		{ID: "d", Cycle: Cycle{Status: "read", Rating: &high}},
		{ID: "e", Cycle: Cycle{Status: "read", StartedOn: "2026-12-01", FinishedOn: "2026-12-02", Rating: &high}},
	}
	years := annualReading(items, "2026-11-28")
	if len(years) != 2 || years[0].Year != 2026 || years[1].Year != 2025 {
		t.Fatalf("unexpected years: %+v", years)
	}
	y := years[0]
	if y.Finished != 3 || y.Pages != 1020 || y.Estimated != 2 || y.Months[1] != (ReadingMonth{Finished: 2, Pages: 600, Estimated: 2}) || y.Months[6].Pages != 420 {
		t.Fatalf("unexpected totals: %+v", y)
	}
	if y.StartedBooks != 2 || y.FinishedStartedBooks != 1 || years[1].StartedBooks != 1 || years[1].FinishedStartedBooks != 0 {
		t.Fatalf("unexpected completion cohorts: %+v", years)
	}
	if len(y.Highlights) != 2 || y.Highlights[0].BookID != "a" || y.Highlights[0].Rating != high || y.Highlights[1].BookID != "b" {
		t.Fatalf("unexpected highlights: %+v", y.Highlights)
	}
}
