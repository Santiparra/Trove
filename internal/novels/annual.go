package novels

import (
	"sort"
	"time"

	"github.com/Santiparra/Trove/internal/books"
)

const estimatedVolumePages = 250

type VolumeHighlight struct {
	NovelID string  `json:"novelID"`
	Title   string  `json:"title"`
	Number  int     `json:"number"`
	Label   string  `json:"label"`
	Rating  float64 `json:"rating"`
}

type ReadingYear struct {
	Year                   int                    `json:"year"`
	Months                 [12]books.ReadingMonth `json:"months"`
	Finished               int                    `json:"finished"`
	Pages                  int                    `json:"pages"`
	Estimated              int                    `json:"estimated"`
	StartedVolumes         int                    `json:"startedVolumes"`
	FinishedStartedVolumes int                    `json:"finishedStartedVolumes"`
	Highlights             []VolumeHighlight      `json:"highlights"`
	Ratings                []books.RatingCount    `json:"ratings"`
	AverageRating          *float64               `json:"averageRating"`
}

func volumeReadings(v Volume, visit func(books.Cycle)) {
	for _, cycle := range v.History {
		visit(cycle)
	}
	visit(v.Cycle)
}

func annualReading(items []Novel, today string) []ReadingYear {
	type accumulator struct {
		ReadingYear
		ratings map[float64]int
	}
	years := map[int]*accumulator{}
	year := func(value int) *accumulator {
		if years[value] == nil {
			years[value] = &accumulator{ReadingYear: ReadingYear{Year: value, Highlights: []VolumeHighlight{}, Ratings: []books.RatingCount{}}, ratings: map[float64]int{}}
		}
		return years[value]
	}
	if date, err := time.Parse(time.DateOnly, today); err == nil {
		year(date.Year())
	}
	for _, n := range items {
		for _, v := range n.Volumes {
			started, best := map[int]bool{}, map[int]float64{}
			volumeReadings(v, func(c books.Cycle) {
				start, startErr := time.Parse(time.DateOnly, c.StartedOn)
				finish, finishErr := time.Parse(time.DateOnly, c.FinishedOn)
				completed := c.Status == "read" && finishErr == nil && c.FinishedOn <= today
				if startErr == nil && c.StartedOn <= today {
					started[start.Year()] = started[start.Year()] || (completed && start.Year() == finish.Year())
				}
				if !completed {
					return
				}
				y := year(finish.Year())
				m := &y.Months[finish.Month()-1]
				pages := estimatedVolumePages
				if v.Catalog != nil && v.Catalog.Pages != nil && *v.Catalog.Pages > 0 && (c.Edition == nil || *c.Edition == *v.Edition.ReadingEdition()) {
					pages = *v.Catalog.Pages
				} else {
					m.Estimated++
					y.Estimated++
				}
				m.Finished++
				y.Finished++
				m.Pages += pages
				y.Pages += pages
				if c.Rating != nil {
					y.ratings[*c.Rating]++
					if *c.Rating > best[y.Year] {
						best[y.Year] = *c.Rating
					}
				}
			})
			for value, finished := range started {
				y := year(value)
				y.StartedVolumes++
				if finished {
					y.FinishedStartedVolumes++
				}
			}
			for value, score := range best {
				y := year(value)
				y.Highlights = append(y.Highlights, VolumeHighlight{n.ID, n.Title, v.Number, n.Label(v.Number), score})
			}
		}
	}
	result := make([]ReadingYear, 0, len(years))
	for _, y := range years {
		for rating, count := range y.ratings {
			y.Ratings = append(y.Ratings, books.RatingCount{Rating: rating, Count: count})
		}
		sort.Slice(y.Ratings, func(i, j int) bool { return y.Ratings[i].Rating < y.Ratings[j].Rating })
		var sum float64
		var count int
		for _, r := range y.Ratings {
			sum += r.Rating * float64(r.Count)
			count += r.Count
		}
		if count > 0 {
			average := sum / float64(count)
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
			if a.NovelID != b.NovelID {
				return a.NovelID < b.NovelID
			}
			return a.Number < b.Number
		})
		if len(y.Highlights) > 5 {
			y.Highlights = y.Highlights[:5]
		}
		result = append(result, y.ReadingYear)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Year > result[j].Year })
	return result
}
