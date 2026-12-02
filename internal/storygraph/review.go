// Package storygraph reads exports and models a local import review.
package storygraph

import (
	"crypto/rand"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/Santiparra/Trove/internal/catalog"
)

const MaxFileBytes = 16 << 20
const MaxRows = 20000

var columns = []string{"title", "authors", "isbn/uid", "contributors", "format", "read status", "date added", "last date read", "dates read", "read count", "star rating", "review", "tags", "owned?"}

type Row struct {
	Number         int               `json:"number"`
	Fields         map[string]string `json:"fields"`
	ISBN           string            `json:"isbn,omitempty"`
	Rating         *float64          `json:"rating"`
	RatingAdjusted bool              `json:"ratingAdjusted,omitempty"`
	Destination    string            `json:"destination"`
}

type Review struct {
	ID           string `json:"id"`
	FileName     string `json:"fileName"`
	BooksPolicy  string `json:"booksPolicy"`
	NovelsPolicy string `json:"novelsPolicy"`
	Rows         []Row  `json:"rows"`
}

func ValidDestination(v string) bool {
	switch v {
	case "", "books", "light-novels", "both", "discard":
		return true
	}
	return false
}
func ValidPolicy(v string) bool {
	switch v {
	case "add", "update", "replace":
		return true
	}
	return false
}

func (r Review) Validate() error {
	if r.ID == "" || len(r.ID) > 128 || r.FileName == "" || len(r.FileName) > 1024 || !ValidPolicy(r.BooksPolicy) || !ValidPolicy(r.NovelsPolicy) || len(r.Rows) == 0 || len(r.Rows) > MaxRows {
		return errors.New("revisión de StoryGraph inválida")
	}
	last := 1
	for _, row := range r.Rows {
		if row.Number <= last || row.Fields["title"] == "" || !ValidDestination(row.Destination) || len(row.Fields) > len(columns) {
			return errors.New("fila de revisión inválida")
		}
		last = row.Number
	}
	return nil
}

func Parse(input io.Reader, filename string) (Review, error) {
	var review Review
	limited := &io.LimitedReader{R: input, N: MaxFileBytes + 1}
	reader := csv.NewReader(limited)
	reader.ReuseRecord = true
	header, err := reader.Read()
	if err != nil {
		return review, errors.New("no se pudo leer el encabezado del CSV de StoryGraph")
	}
	indexes := map[string]int{}
	for i, field := range header {
		name := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(field, "\ufeff")))
		for _, column := range columns {
			if name == column {
				if _, exists := indexes[name]; exists {
					return review, errors.New("el CSV contiene encabezados duplicados")
				}
				indexes[name] = i
				break
			}
		}
	}
	for _, name := range []string{"title", "authors", "read status"} {
		if _, ok := indexes[name]; !ok {
			return review, errors.New("el CSV debe incluir Title, Authors y Read Status de StoryGraph")
		}
	}
	review = Review{ID: rand.Text(), FileName: filename, BooksPolicy: "add", NovelsPolicy: "add", Rows: []Row{}}
	for {
		values, err := reader.Read()
		if err == io.EOF {
			break
		}
		if limited.N <= 0 {
			return Review{}, errors.New("el CSV supera los 16 MiB")
		}
		if err != nil {
			return Review{}, fmt.Errorf("CSV de StoryGraph inválido: %w", err)
		}
		line, _ := reader.FieldPos(0)
		row := Row{Number: line, Fields: map[string]string{}}
		for name, i := range indexes {
			value := strings.TrimSpace(values[i])
			if !utf8.ValidString(value) {
				return Review{}, fmt.Errorf("la fila %d no está codificada en UTF-8", line)
			}
			if value != "" {
				row.Fields[name] = value
			}
		}
		if len(row.Fields) == 0 {
			continue
		}
		if row.Fields["title"] == "" {
			return Review{}, fmt.Errorf("falta el título en la fila %d", line)
		}
		if len(review.Rows) >= MaxRows {
			return Review{}, errors.New("el CSV supera las 20.000 filas")
		}
		row.ISBN = catalog.ISBN13(row.Fields["isbn/uid"])
		row.Rating, row.RatingAdjusted = convertRating(row.Fields["star rating"])
		review.Rows = append(review.Rows, row)
	}
	if limited.N <= 0 {
		return Review{}, errors.New("el CSV supera los 16 MiB")
	}
	if len(review.Rows) == 0 {
		return Review{}, errors.New("el CSV no contiene obras para revisar")
	}
	return review, review.Validate()
}

func convertRating(raw string) (*float64, bool) {
	value, err := strconv.ParseFloat(raw, 64)
	if err != nil || !(value >= 0 && value <= 5) {
		return nil, false
	}
	score := float64(int(value*8+0.5)) / 4
	if score < 1 {
		score = 1
	}
	return &score, score != value*2
}
