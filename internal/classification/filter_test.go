package classification

import (
	"reflect"
	"testing"
)

func TestReadingChoicesCombinesCategoriesAndIncludesRead(t *testing.T) {
	type entry struct{ id, status, genre, tag string }
	library := []entry{{"a", "to-read", "Fantasía", "Cozy"}, {"b", "up-next", "Romance", "Cozy"}, {"c", "paused", "Romance", "Cozy"}, {"d", "read", "Fantasía", "Cozy"}, {"e", "reading", "Fantasía", "Cozy"}, {"f", "did-not-finish", "Romance", "Cozy"}, {"g", "read", "Romance", "Otro"}, {"h", "read", "Historia", "Cozy"}}
	got, available := ReadingChoices(library, Selection{Genres: []string{" fantasía ", "ROMANCE"}, Tags: []string{"Cozy"}}, func(e entry) string { return e.status }, func(e entry) *Set {
		return Effective(&Input{Genres: []string{e.genre}, Tags: []string{e.tag}}, nil)
	})
	if !reflect.DeepEqual(got, library[:4]) {
		t.Fatalf("unexpected matches: %v", got)
	}
	if !reflect.DeepEqual(available.Genres, []string{"Fantasía", "Romance", "Historia"}) || !reflect.DeepEqual(available.Tags, []string{"Cozy", "Otro"}) {
		t.Fatalf("unexpected facet options: %+v", available)
	}
}
