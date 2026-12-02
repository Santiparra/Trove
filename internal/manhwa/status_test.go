package manhwa

import "testing"

func TestStatusTransitionUsesOnlyKnownCompletedOriginal(t *testing.T) {
	total := 108
	e := Entry{Chapter: 19, Catalog: &Snapshot{PublicationStatus: "completed", OriginalChapters: &total}}
	applyStatusTransition(&e, "to-read", "reading", "2026-12-01")
	if e.StartedOn != "2026-12-01" || e.FinishedOn != "" {
		t.Fatalf("unexpected start: %+v", e)
	}
	applyStatusTransition(&e, "reading", "read", "2026-12-02")
	if e.Chapter != 108 || e.FinishedOn != "2026-12-02" {
		t.Fatalf("unexpected completion: %+v", e)
	}
	e = Entry{Chapter: 19, PublicationStatus: "ongoing", Catalog: &Snapshot{PublicationStatus: "completed", OriginalChapters: &total}}
	applyStatusTransition(&e, "reading", "read", "2026-12-02")
	if e.Chapter != 19 || e.FinishedOn != "2026-12-02" {
		t.Fatalf("manual publication override ignored: %+v", e)
	}
}
