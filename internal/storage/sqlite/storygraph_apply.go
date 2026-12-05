package sqlite

import (
	"context"
	"crypto/rand"
	"errors"
	"path/filepath"
	"strconv"
	"time"

	"github.com/Santiparra/Trove/internal/books"
	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/storygraph"
)

type importPlan struct {
	impact   storygraph.Impact
	books    map[string]books.Book
	novels   map[string]novels.Novel
	receipts map[string]storygraph.Receipt
}

// StoryGraphApplication computes the exact write set again when a token is supplied.
func (s *Store) StoryGraphApplication(ctx context.Context, id, medium, token string, materials map[int]storygraph.Material) (storygraph.Applied, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	plan, err := planStoryGraph(ctx, s.db, id, medium, materials)
	if err != nil {
		return storygraph.Applied{}, err
	}
	out := storygraph.Applied{Impact: plan.impact}
	if token == "" {
		return out, nil
	}
	if !plan.impact.Allowed || plan.impact.Token != token {
		return out, errors.New("el impacto cambió o ya no se puede aplicar; revisalo de nuevo")
	}
	replace := plan.impact.Policy == "replace"
	if replace {
		generation := rand.Text()
		out.BackupPath = filepath.Join(filepath.Dir(s.path), "before-storygraph-"+generation+".sqlite")
		if err = nativeCopy(ctx, s.db, out.BackupPath, generation, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
			return out, err
		}
		if _, err = s.ReadNative(ctx, out.BackupPath); err != nil {
			return out, err
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	plan, err = planStoryGraph(ctx, tx, id, medium, materials)
	if err != nil {
		return out, err
	}
	if plan.impact.Token != token {
		return out, errors.New("la biblioteca cambió; volvé a revisar el impacto")
	}
	if replace {
		query := "DELETE FROM novels"
		if medium == books.MediumBooks {
			for _, stmt := range []string{
				"DELETE FROM reading_cycles WHERE edition_id IN (SELECT e.id FROM editions e JOIN books b ON b.id=e.book_id WHERE b.medium='books')",
				"DELETE FROM editions WHERE book_id IN (SELECT id FROM books WHERE medium='books')",
			} {
				if _, err = tx.ExecContext(ctx, stmt); err != nil {
					return out, err
				}
			}
			query = "DELETE FROM books WHERE medium='books'"
		}
		if _, err = tx.ExecContext(ctx, query); err != nil {
			return out, err
		}
		if medium == books.MediumBooks {
			if _, err = tx.ExecContext(ctx, "DELETE FROM series WHERE medium='books' AND NOT EXISTS (SELECT 1 FROM books WHERE series_id=series.id)"); err != nil {
				return out, err
			}
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM storygraph_receipts WHERE medium=?", medium); err != nil {
			return out, err
		}
		if medium == "light-novels" {
			if _, err = tx.ExecContext(ctx, "DELETE FROM myanimelist_receipts WHERE medium=?", medium); err != nil {
				return out, err
			}
		}
	}
	for _, item := range plan.books {
		if _, err = writeBook(ctx, tx, item); err != nil {
			return out, err
		}
	}
	for _, item := range plan.novels {
		if err = writeNovel(ctx, tx, item); err != nil {
			return out, err
		}
	}
	for _, receipt := range plan.receipts {
		if err = writeStoryGraphReceipt(ctx, tx, receipt); err != nil {
			return out, err
		}
	}
	review, err := readStoryGraph(ctx, tx)
	if err != nil {
		return out, err
	}
	if review == nil || review.ID != id {
		return out, errors.New("la revisión cambió")
	}
	review.Applied = true
	if err = writeStoryGraph(ctx, tx, review); err != nil {
		return out, err
	}
	if err = tx.Commit(); err != nil {
		return out, err
	}
	s.changed()
	return out, nil
}

func importBooks(ctx context.Context, db storyGraphReader) (map[string]books.Book, error) {
	out := map[string]books.Book{}
	rows, err := db.QueryContext(ctx, selectBooks+" WHERE b.medium='books'")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		b, e := scanBook(rows)
		if e != nil {
			return nil, e
		}
		out[b.ID] = b
	}
	return out, rows.Err()
}

type importIndex map[string]string

func (idx importIndex) put(key, id string) {
	if key == "" {
		return
	}
	if old, ok := idx[key]; !ok {
		idx[key] = id
	} else if old != id {
		idx[key] = "!"
	}
}

func planStoryGraph(ctx context.Context, db storyGraphReader, id, medium string, materials map[int]storygraph.Material) (importPlan, error) {
	p := importPlan{books: map[string]books.Book{}, novels: map[string]novels.Novel{}, receipts: map[string]storygraph.Receipt{}}
	r, err := readStoryGraph(ctx, db)
	if err != nil {
		return p, err
	}
	if r == nil || r.ID != id || !books.ValidMedium(medium) {
		return p, errors.New("la revisión o el destino cambió")
	}
	i := storygraph.Impact{Medium: medium, Policy: r.BooksPolicy, Rows: []storygraph.RowImpact{}}
	oldBooks, oldNovels := map[string]books.Book{}, map[string]novels.Novel{}
	editions, series, isbns := importIndex{}, importIndex{}, importIndex{}
	if medium == books.MediumBooks {
		oldBooks, err = importBooks(ctx, db)
		if err != nil {
			return p, err
		}
		for _, b := range oldBooks {
			isbns.put(catalog.ISBN13(b.Edition.Identifier), b.ID)
			isbns.put(catalog.PreferredISBN(b.Edition.Identifiers), b.ID)
			if b.Edition.Catalog != nil {
				editions.put(b.Edition.Catalog.Edition.ID, b.ID)
			}
		}
	} else {
		i.Policy = r.NovelsPolicy
		items, e := readNovels(ctx, db)
		if e != nil {
			return p, e
		}
		for _, n := range items {
			oldNovels[n.ID] = n
			if n.Catalog != nil {
				series.put(n.Catalog.ID, n.ID)
			}
		}
	}
	previous, err := readStoryGraphReceipts(ctx, db, medium)
	if err != nil {
		return p, err
	}
	byKey := map[string]storygraph.Receipt{}
	for _, receipt := range previous {
		byKey[receipt.Key] = receipt
	}
	replace := i.Policy == "replace"
	undecided, selected := 0, 0
	type fingerprint struct {
		Row    storygraph.RowImpact
		Match  storygraph.Match
		Fields map[string]string
		Before string
	}
	var stamp []fingerprint
	used := map[string]string{}
	for _, row := range r.Rows {
		if row.Destination == "" {
			undecided++
		}
		if !row.Includes(medium) {
			continue
		}
		selected++
		m := row.Matches[medium]
		material := materials[row.Number]
		if material.Target != storygraph.Digest(m.Target) {
			material = storygraph.Material{}
		}
		effect := storygraph.RowImpact{Number: row.Number, Title: row.Fields["title"]}
		before := ""
		key := row.SourceKey()
		receipt := storygraph.Receipt{Medium: medium, Key: key, Fields: row.Fields}
		switch {
		case m.State == "discarded":
			effect.Action = "discarded"
		case m.State != "ready" || m.Target == nil:
			effect.Action, effect.Detail = "pending", m.Detail
		case p.receipts[key].ID != "":
			if storygraph.Digest(p.receipts[key].Fields) == storygraph.Digest(row.Fields) && used[key] == storygraph.Digest(m.Target) {
				effect.Action = "kept"
			} else {
				effect.Action, effect.Detail = "pending", "Hay otra fila con la misma identidad y datos o destinatario distintos; descartá la duplicada o corregí el CSV."
			}
		default:
			if medium == books.MediumBooks {
				target := m.Target
				bookID := byKey[key].ID
				if oldBooks[bookID].ID == "" && p.books[bookID].ID == "" {
					bookID = ""
				}
				if target.Kind == "local" {
					bookID = target.ID
				} else if target.Kind == "hardcover" {
					// An explicit catalog selection takes precedence over provenance.
					bookID = editions[target.ID]
					if bookID == "" && isbns[row.ISBN] == "!" {
						effect.Action, effect.Detail = "pending", "Hay varias fichas locales con ese ISBN. Elegí el destino local para evitar duplicados."
						break
					}
					if bookID == "" && isbns[row.ISBN] != "" && isbns[row.ISBN] != "!" {
						candidate := isbns[row.ISBN]
						b, ok := p.books[candidate]
						if !ok {
							b = oldBooks[candidate]
						}
						if b.Edition.Catalog == nil {
							effect.Action, effect.Detail = "pending", "Ya hay un libro local sin vínculo con ese ISBN. Elegí la ficha local o vinculala al catálogo antes de aplicar."
							break
						}
					}
				} else if bookID == "" {
					bookID = isbns[row.ISBN]
				}
				if bookID == "!" || (target.Kind == "local" && oldBooks[bookID].ID == "") {
					effect.Action, effect.Detail = "pending", "El libro local ya no existe o hay más de un destino posible; revisá el vínculo."
					break
				}
				if bookID == "" {
					bookID = storygraph.Digest([]string{"storygraph", medium, key})
					if target.Kind == "hardcover" {
						bookID = storygraph.Digest([]string{"storygraph", medium, target.Kind, target.ID})
					}
				}
				b, fromPlan := p.books[bookID]
				if !fromPlan {
					b = oldBooks[bookID]
				}
				if b.ID != "" && !fromPlan {
					b.History, err = readHistory(ctx, db, b.Edition.ID)
					if err != nil {
						return p, err
					}
					if len(b.History) == 0 {
						b.History = nil
					}
				}
				old := b
				before = storygraph.Digest(old)
				b, effect = importBookRow(row, *target, material, bookID, b, replace && !fromPlan, i.Policy, effect)
				if effect.Action == "pending" {
					break
				}
				receipt.ID = b.ID
				if replace || effect.Action != "kept" {
					p.books[b.ID] = b
					isbns.put(row.ISBN, b.ID)
					if b.Edition.Catalog != nil {
						editions.put(b.Edition.Catalog.Edition.ID, b.ID)
					}
				}
			} else {
				target := m.Target
				novelID := byKey[key].ID
				if oldNovels[novelID].ID == "" && p.novels[novelID].ID == "" {
					novelID = ""
				}
				if target.Kind == "local" || target.Kind == "local-novel" {
					novelID = target.ID
				} else if target.Kind == "ranobedb" {
					novelID = series[target.ID]
				}
				if novelID == "!" || ((target.Kind == "local" || target.Kind == "local-novel") && oldNovels[novelID].ID == "") {
					effect.Action, effect.Detail = "pending", "La novela local cambió o hay más de un destino posible; revisá el vínculo."
					break
				}
				if novelID == "" {
					identity := target.ID
					if identity == "" {
						identity = storygraph.Fold(target.Title)
					}
					novelID = storygraph.Digest([]string{"storygraph", medium, target.Kind, identity})
				}
				n, fromPlan := p.novels[novelID]
				if !fromPlan {
					n = oldNovels[novelID]
				}
				before = storygraph.Digest(n)
				n, effect = importNovelRow(row, *target, material, novelID, n, oldNovels[novelID], replace, fromPlan, i.Policy, effect)
				if effect.Action == "pending" {
					break
				}
				receipt.ID, receipt.Volume = n.ID, target.Volume
				if replace || effect.Action != "kept" {
					p.novels[n.ID] = n
					if n.Catalog != nil {
						series.put(n.Catalog.ID, n.ID)
					}
				}
			}
			if receipt.ID != "" {
				p.receipts[key] = receipt
				used[key] = storygraph.Digest(m.Target)
			}
		}
		switch effect.Action {
		case "added":
			i.Added++
		case "updated":
			i.Updated++
		case "kept":
			i.Kept++
		case "discarded":
			i.Discarded++
		case "pending":
			i.Pending++
		}
		i.Rows = append(i.Rows, effect)
		stamp = append(stamp, fingerprint{effect, m, row.Fields, before})
	}
	for id, n := range p.novels {
		n.UpdateImportedProgress(oldNovels[id])
		p.novels[id] = n
	}
	var removal any
	if replace {
		i.Undecided = undecided
		removal = []any{oldBooks, oldNovels}
		for key := range oldBooks {
			if _, ok := p.books[key]; !ok {
				i.Removed++
			}
		}
		for key, n := range oldNovels {
			next, ok := p.novels[key]
			if !ok {
				i.Removed++
			}
			for _, v := range n.Volumes {
				if _, found := importVolume(next, v.Number); !found {
					i.RemovedVolumes++
				}
			}
		}
		i.ClearsLibrary = len(p.books)+len(p.novels) == 0
		i.Allowed = selected > 0 && i.Pending == 0 && undecided == 0
	} else {
		i.Allowed = i.Added+i.Updated > 0 || hasNewReceipts(p.receipts, byKey)
	}
	i.Token = storygraph.Digest([]any{id, i, stamp, p.books, p.novels, p.receipts, removal})
	p.impact = i
	return p, nil
}

func hasNewReceipts(next, old map[string]storygraph.Receipt) bool {
	for k, v := range next {
		if storygraph.Digest(v) != storygraph.Digest(old[k]) {
			return true
		}
	}
	return false
}

func importVolume(n novels.Novel, number int) (novels.Volume, bool) {
	for _, v := range n.Volumes {
		if v.Number == number {
			return v, true
		}
	}
	return novels.Volume{}, false
}

func importID(id, part string) string { return storygraph.Digest([]string{id, part}) }

func importBookRow(row storygraph.Row, t storygraph.Target, material storygraph.Material, id string, b books.Book, replace bool, policy string, effect storygraph.RowImpact) (books.Book, storygraph.RowImpact) {
	old := b
	if b.ID != "" && policy == "add" {
		effect.Action = "kept"
		return b, effect
	}
	if b.ID == "" {
		b = books.Book{ID: id, Medium: books.MediumBooks, Title: row.Fields["title"], Authors: storygraph.Terms(row.Fields["authors"]), AddedOn: storygraph.Date(row.Fields["date added"]), Edition: books.Edition{ID: importID(id, "edition"), Format: row.Format(), Identifier: row.ISBN, Identifiers: catalog.NormalizeIdentifier(row.ISBN, "manual")}, Cycle: books.Cycle{ID: importID(id, "reading"), Status: "to-read"}}
		if t.Kind == "hardcover" {
			if material.Book == nil {
				return old, needCatalog(effect, material)
			}
			s := material.Book
			b.Title, b.Authors = s.Edition.Title, s.Work.Authors
			b.Edition.Catalog, b.Edition.Language, b.Edition.Format = s, s.Edition.Language, s.Edition.Format
			b.Edition.Identifiers = s.Identifiers
			b.Edition.Identifier = catalog.PreferredISBN(b.Edition.Identifiers)
			if len(s.Work.Series) == 1 {
				v := s.Work.Series[0]
				b.Series = &books.Series{Medium: b.Medium, Name: v.Name, Position: v.Position}
			}
		}
	} else if replace {
		b.Cycle = books.Cycle{ID: importID(id, "reading"), Status: "to-read"}
		b.History, b.Notes, b.Classification, b.Favorite, b.Edition.Owned = nil, "", nil, false, false
		b.AddedOn = storygraph.Date(row.Fields["date added"])
	}
	if b.Authors == nil {
		b.Authors = []string{}
	}
	b.History = append([]books.Cycle(nil), b.History...)
	if err := row.Personal(&b.Cycle, &b.History, &b.Edition, &b.Notes, &b.Classification); err != nil {
		effect.Action, effect.Detail = "pending", err.Error()
		return old, effect
	}
	effect.Action = importAction(old.ID, old, b)
	effect.Changes = storygraph.PersonalChanges(old.Cycle, b.Cycle, old.Edition.Owned, b.Edition.Owned, old.History, b.History, old.Notes, b.Notes, old.Classification, b.Classification)
	effect.Detail = row.ReadingWarning(readCount(b.Cycle, b.History))
	return b, effect
}

func importNovelRow(row storygraph.Row, t storygraph.Target, material storygraph.Material, id string, n, original novels.Novel, replace, fromPlan bool, policy string, effect storygraph.RowImpact) (novels.Novel, storygraph.RowImpact) {
	old := n
	if t.Volume < 1 {
		effect.Action, effect.Detail = "pending", "Falta el número de volumen."
		return old, effect
	}
	v, exists := importVolume(n, t.Volume)
	if t.Kind == "ranobedb" && v.Catalog != nil &&
		((t.BookID != "" && v.Catalog.BookID != t.BookID) || (t.ReleaseID != "" && v.Catalog.ReleaseID != t.ReleaseID)) {
		effect.Action, effect.Detail = "pending", "La publicación elegida difiere de la vinculada al volumen local. Elegí ese volumen local o corregí su vínculo antes de aplicar."
		return old, effect
	}
	if exists && policy == "add" {
		effect.Action = "kept"
		return n, effect
	}
	prior := v
	if replace && !fromPlan {
		if n.ID != "" {
			n = novels.Novel{ID: id, Title: n.Title, Authors: n.Authors, Catalog: n.Catalog, Status: "to-read", AddedOn: storygraph.Date(row.Fields["date added"]), Volumes: []novels.Volume{}}
		}
	} else if replace && !exists {
		v, exists = importVolume(original, t.Volume)
		prior = v
	}
	if n.ID == "" {
		n = novels.Novel{ID: id, Title: t.Title, Authors: storygraph.Terms(row.Fields["authors"]), Status: "to-read", AddedOn: storygraph.Date(row.Fields["date added"]), Volumes: []novels.Volume{}}
	}
	if !exists {
		vid := importID(id, strconv.Itoa(t.Volume))
		v = novels.Volume{ID: vid, Number: t.Volume, Title: row.Fields["title"], Edition: books.Edition{ID: importID(vid, "edition"), Format: row.Format(), Identifier: row.ISBN, Identifiers: catalog.NormalizeIdentifier(row.ISBN, "manual")}, Cycle: books.Cycle{ID: importID(vid, "reading"), Status: "to-read"}}
	} else if replace {
		if _, already := importVolume(n, t.Volume); !fromPlan || !already {
			v.Cycle = books.Cycle{ID: importID(v.ID, "reading"), Status: "to-read"}
			v.History, v.Notes, v.Classification, v.Favorite, v.Edition.Owned = nil, "", nil, false, false
		}
	}
	if t.Kind == "ranobedb" && v.Catalog == nil {
		if material.Series == nil || material.Publication == nil {
			return old, needCatalog(effect, material)
		}
		pub, ser := material.Publication, material.Series
		if n.Catalog == nil {
			n.Catalog = ser
			if old.ID == "" {
				n.Title = ser.Title
				n.Authors = []string{}
				for _, a := range ser.Authors {
					n.Authors = append(n.Authors, a.Name)
				}
			}
		}
		v.Catalog = pub
		if !exists {
			v.Edition.Language, v.Edition.Format = pub.Language, pub.Format
			if pub.ISBN != "" {
				v.Edition.Identifier = pub.ISBN
				v.Edition.Identifiers = catalog.NormalizeIdentifier(pub.ISBN, "ranobedb")
			}
		}
	}
	v.History = append([]books.Cycle(nil), v.History...)
	if err := row.Personal(&v.Cycle, &v.History, &v.Edition, &v.Notes, &v.Classification); err != nil {
		effect.Action, effect.Detail = "pending", err.Error()
		return old, effect
	}
	n.Volumes = append([]novels.Volume{}, n.Volumes...)
	found := false
	for i := range n.Volumes {
		if n.Volumes[i].Number == t.Volume {
			n.Volumes[i] = v
			found = true
			break
		}
	}
	if !found {
		n.Volumes = append(n.Volumes, v)
	}
	n.Canonicalize()
	if err := n.Validate(); err != nil {
		effect.Action, effect.Detail = "pending", err.Error()
		return old, effect
	}
	effect.Action = importAction(prior.ID, prior, v)
	effect.Changes = storygraph.PersonalChanges(prior.Cycle, v.Cycle, prior.Edition.Owned, v.Edition.Owned, prior.History, v.History, prior.Notes, v.Notes, prior.Classification, v.Classification)
	effect.Detail = row.ReadingWarning(readCount(v.Cycle, v.History))
	return n, effect
}

func readCount(c books.Cycle, h []books.Cycle) int {
	n := 0
	if c.Status == "read" {
		n++
	}
	for _, v := range h {
		if v.Status == "read" {
			n++
		}
	}
	return n
}

func importAction(id string, old, next any) string {
	if id == "" {
		return "added"
	}
	if storygraph.Digest(old) == storygraph.Digest(next) {
		return "kept"
	}
	return "updated"
}

func needCatalog(effect storygraph.RowImpact, material storygraph.Material) storygraph.RowImpact {
	effect.Action, effect.Detail = "pending", material.Issue
	effect.CatalogFailed = material.Issue != ""
	if effect.Detail == "" {
		effect.Detail = "Falta cargar la edición o publicación de catálogo."
		effect.NeedsCatalog = true
	}
	return effect
}
