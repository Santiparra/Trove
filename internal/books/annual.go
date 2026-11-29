package books

import (
	"sort"
	"strings"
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
	TopAuthors           []ReadingCount     `json:"topAuthors"`
	Languages            []ReadingCount     `json:"languages"`
	Ratings              []RatingCount      `json:"ratings"`
	AverageRating        *float64           `json:"averageRating"`
}

type ReadingCount struct {
	Label string `json:"label"`
	Count int    `json:"count"`
}

type RatingCount struct {
	Rating float64 `json:"rating"`
	Count  int     `json:"count"`
}

type annualBreakdown struct {
	authors, languages map[string]int
	ratings            map[float64]int
}

func rankedReadingCounts(counts map[string]int) []ReadingCount {
	result := make([]ReadingCount, 0, len(counts))
	for label, count := range counts {
		result = append(result, ReadingCount{label, count})
	}
	sort.Slice(result, func(i, j int) bool {
		if result[i].Count != result[j].Count {
			return result[i].Count > result[j].Count
		}
		return result[i].Label < result[j].Label
	})
	return result
}

func annualReading(items []Book, today string) []ReadingYear {
	years := map[int]*ReadingYear{}
	breakdowns := map[int]*annualBreakdown{}
	year := func(y int) *ReadingYear {
		if years[y] == nil {
			years[y] = &ReadingYear{Year: y, Highlights: []ReadingHighlight{}}
			breakdowns[y] = &annualBreakdown{map[string]int{}, map[string]int{}, map[float64]int{}}
		}
		return years[y]
	}
	if date, err := time.Parse(time.DateOnly, today); err == nil {
		year(date.Year())
	}
	for _, book := range items {
		started := map[int]bool{}
		best := map[int]float64{}
		finishedYears := map[int]bool{}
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
			finishedYears[y.Year] = true
			data := breakdowns[y.Year]
			language := book.Edition.Language
			if cycle.Edition != nil {
				language = cycle.Edition.Language
			}
			data.languages[strings.ToLower(strings.TrimSpace(language))]++
			if cycle.Rating != nil {
				data.ratings[*cycle.Rating]++
			}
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
		for y := range finishedYears {
			seen := map[string]bool{}
			for _, author := range book.Authors {
				author = strings.TrimSpace(author)
				if author != "" && !seen[author] {
					breakdowns[y].authors[author]++
					seen[author] = true
				}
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
		data := breakdowns[y.Year]
		y.TopAuthors = rankedReadingCounts(data.authors)
		if len(y.TopAuthors) > 5 {
			y.TopAuthors = y.TopAuthors[:5]
		}
		y.Languages = rankedReadingCounts(data.languages)
		y.Ratings = make([]RatingCount, 0, len(data.ratings))
		var sum float64
		var rated int
		for rating, count := range data.ratings {
			y.Ratings = append(y.Ratings, RatingCount{rating, count})
		}
		sort.Slice(y.Ratings, func(i, j int) bool { return y.Ratings[i].Rating < y.Ratings[j].Rating })
		for _, bucket := range y.Ratings {
			sum += bucket.Rating * float64(bucket.Count)
			rated += bucket.Count
		}
		if rated > 0 {
			average := sum / float64(rated)
			y.AverageRating = &average
		}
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
