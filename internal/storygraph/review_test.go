package storygraph

import (
	"strings"
	"testing"
)

func TestParsePreservesCSVFieldsAndRatingProvenance(t *testing.T) {
	input := "\ufeffTitle,Authors,Read Status,ISBN/UID,Star Rating,Review,Tags,Owned?,Dates Read,Moods\r\n" +
		"\"Title, volume 3\",\"Author, Other\",read,9780140328721,4.3,\"First line\r\nSecond line\",personal,No,2025/01/01,Ignored\r\n" +
		"Another,Author,to-read,001234,,,,,,\r\n"
	review, err := Parse(strings.NewReader(input), "export.csv")
	if err != nil {
		t.Fatal(err)
	}
	first, second := review.Rows[0], review.Rows[1]
	if first.Fields["title"] != "Title, volume 3" || first.Fields["review"] != "First line\nSecond line" || first.Fields["owned?"] != "No" || first.Fields["moods"] != "" || first.ISBN != "9780140328721" || first.Fields["star rating"] != "4.3" || first.Rating == nil || *first.Rating != 8.5 || !first.RatingAdjusted {
		t.Fatalf("unexpected first row: %+v", first)
	}
	if second.Number != 4 || second.ISBN != "" || second.Fields["isbn/uid"] != "001234" || second.Rating != nil || second.Destination != "" {
		t.Fatalf("unexpected second row: %+v", second)
	}
}

func TestParseRejectsMalformedExport(t *testing.T) {
	for _, input := range []string{"Title,Author\nExample,Someone", "Title,Authors,Read Status\nExample,Someone", "Title,Authors,Read Status\n,Someone,read"} {
		if _, err := Parse(strings.NewReader(input), "export.csv"); err == nil {
			t.Fatalf("accepted malformed export: %q", input)
		}
	}
}
