package classification

// Selection matches any selected term within each category and requires both categories.
type Selection struct {
	Genres []string `json:"genres"`
	Tags   []string `json:"tags"`
}

func ReadingChoices[T any](items []T, selection Selection, status func(T) string, terms func(T) *Set) ([]T, Selection) {
	keys := func(names []string) map[string]bool {
		out := make(map[string]bool, len(names))
		for _, name := range names {
			out[key(name)] = true
		}
		return out
	}
	genres, tags := keys(selection.Genres), keys(selection.Tags)
	available := Selection{Genres: []string{}, Tags: []string{}}
	seenGenres, seenTags := keys(nil), keys(nil)
	match := func(terms []Term, wanted, seen map[string]bool, names *[]string) bool {
		matched := len(wanted) == 0
		for _, term := range terms {
			k := key(term.Name)
			if !seen[k] {
				seen[k] = true
				*names = append(*names, term.Name)
			}
			matched = matched || wanted[k]
		}
		return matched
	}
	result := make([]T, 0)
	for _, item := range items {
		switch status(item) {
		case "to-read", "up-next", "caught-up", "paused", "read":
		default:
			continue
		}
		set := terms(item)
		if set == nil {
			set = &Set{}
		}
		genreMatch := match(set.Genres, genres, seenGenres, &available.Genres)
		tagMatch := match(set.Tags, tags, seenTags, &available.Tags)
		if genreMatch && tagMatch {
			result = append(result, item)
		}
	}
	return result, available
}
