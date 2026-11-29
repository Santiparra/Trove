package novels

import (
	"testing"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/novelcatalog"
)

func TestAnnualReadingCountsVolumeCyclesAndDistinctStartedVolumes(t *testing.T) {
	pages, high, low := 180, 9.25, 7.0
	novels := []Novel{{ID: "novel", Title: "Example", Rating: &high, Volumes: []Volume{
		{Number: 1, Label: "1.5", Edition: books.Edition{Language: "es"}, Catalog: &novelcatalog.Publication{Pages: &pages},
			History: []books.Cycle{{Status: "read", StartedOn: "2026-01-01", FinishedOn: "2026-02-01", Rating: &high, Edition: &books.ReadingEdition{Language: "en"}}},
			Cycle:   books.Cycle{Status: "read", StartedOn: "2026-07-01", FinishedOn: "2026-07-02", Rating: &low}},
		{Number: 2, Cycle: books.Cycle{Status: "read", StartedOn: "2025-12-01", FinishedOn: "2026-02-01"}},
		{Number: 3, Cycle: books.Cycle{Status: "reading", StartedOn: "2026-02-01"}},
		{Number: 4, Cycle: books.Cycle{Status: "read", Rating: &high}},
	}}}
	years := annualReading(novels, "2026-11-29")
	if len(years) != 2 {
		t.Fatalf("unexpected years: %+v", years)
	}
	y := years[0]
	if y.Year != 2026 || y.Finished != 3 || y.Pages != 680 || y.Estimated != 2 || y.Months[1].Pages != 500 || y.Months[6].Pages != 180 {
		t.Fatalf("unexpected activity: %+v", y)
	}
	if y.StartedVolumes != 2 || y.FinishedStartedVolumes != 1 || years[1].FinishedStartedVolumes != 0 {
		t.Fatalf("unexpected completion cohorts: %+v", years)
	}
	if len(y.Highlights) != 1 || y.Highlights[0] != (VolumeHighlight{"novel", "Example", 1, "1.5", high}) || len(y.Ratings) != 2 || y.AverageRating == nil || *y.AverageRating != 8.125 {
		t.Fatalf("unexpected rating statistics: %+v", y)
	}
}
