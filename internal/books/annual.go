package books

import (
	"sort"
	"time"
)

const estimatedBookPages = 300

type ReadingMonth struct {
	Finished  int `json:"finished"`
	Pages     int `json:"pages"`
	Estimated int `json:"estimated"`
}

type ReadingHighlight struct {
	BookID string  `json:"bookId"`
	Title  string  `json:"title"`
	Rating float64 `json:"rating"`
}

type ReadingYear struct {
	Year                 int                `json:"year"`
	Months               [12]ReadingMonth   `json:"months"`
	Finished             int                `json:"finished"`
	Pages                int                `json:"pages"`
	Estimated            int                `json:"estimated"`
	StartedBooks         int                `json:"startedBooks"`
	FinishedStartedBooks int                `json:"finishedStartedBooks"`
	Highlights           []ReadingHighlight `json:"highlights"`
}

func annualReading(items []Book, today string) []ReadingYear {
	years := map[int]*ReadingYear{}
	year := func(y int) *ReadingYear {
		if years[y] == nil {
			years[y] = &ReadingYear{Year: y, Highlights: []ReadingHighlight{}}
		}
		return years[y]
	}
	if date, err := time.Parse(time.DateOnly, today); err == nil {
		year(date.Year())
	}
	for _, book := range items {
		started := map[int]bool{}
		best := map[int]float64{}
		for _, cycle := range append(append([]Cycle{}, book.History...), book.Cycle) {
			start, startErr := time.Parse(time.DateOnly, cycle.StartedOn)
			finish, finishErr := time.Parse(time.DateOnly, cycle.FinishedOn)
			completed := cycle.Status == "read" && finishErr == nil && cycle.FinishedOn <= today
			if startErr == nil && cycle.StartedOn <= today {
				started[start.Year()] = started[start.Year()] || (completed && finish.Year() == start.Year())
			}
			if !completed {
				continue
			}
			y := year(finish.Year())
			m := &y.Months[finish.Month()-1]
			pages, estimated := readingPages(book.Edition, cycle)
			m.Finished++
			m.Pages += pages
			y.Finished++
			y.Pages += pages
			if estimated {
				m.Estimated++
				y.Estimated++
			}
			if cycle.Rating != nil && *cycle.Rating > best[y.Year] {
				best[y.Year] = *cycle.Rating
			}
		}
		for y, completed := range started {
			stats := year(y)
			stats.StartedBooks++
			if completed {
				stats.FinishedStartedBooks++
			}
		}
		for y, rating := range best {
			stats := year(y)
			stats.Highlights = append(stats.Highlights, ReadingHighlight{book.ID, book.Title, rating})
		}
	}
	result := make([]ReadingYear, 0, len(years))
	for _, y := range years {
		sort.Slice(y.Highlights, func(i, j int) bool {
			a, b := y.Highlights[i], y.Highlights[j]
			if a.Rating != b.Rating {
				return a.Rating > b.Rating
			}
			if a.Title != b.Title {
				return a.Title < b.Title
			}
			return a.BookID < b.BookID
		})
		if len(y.Highlights) > 5 {
			y.Highlights = y.Highlights[:5]
		}
		result = append(result, *y)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Year > result[j].Year })
	return result
}

func readingPages(edition Edition, cycle Cycle) (int, bool) {
	snapshot := edition.Catalog
	if snapshot == nil || snapshot.Edition.Pages == nil || *snapshot.Edition.Pages <= 0 {
		return estimatedBookPages, true
	}
	if recorded := cycle.Edition; recorded != nil && *recorded != *edition.ReadingEdition() {
		return estimatedBookPages, true
	}
	return *snapshot.Edition.Pages, false
}

func readingOrderDate(book Book) string {
	if book.Cycle.StartedOn != "" {
		return book.Cycle.StartedOn
	}
	return book.AddedOn
}
