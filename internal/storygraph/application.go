package storygraph

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/novelcatalog"
)

type Receipt struct {
	Medium string            `json:"medium"`
	Key    string            `json:"key"`
	ID     string            `json:"id"`
	Volume int               `json:"volume,omitempty"`
	Fields map[string]string `json:"fields"`
}

func (r Receipt) Valid() bool {
	return ((r.Medium == "books" && r.Volume == 0) || (r.Medium == "light-novels" && r.Volume > 0 && r.Volume <= 10000)) && len(r.Key) == 64 && r.ID != "" && len(r.ID) <= 128 && r.Fields["title"] != "" && len(r.Fields) <= len(columns)
}

func Fold(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }

func Digest(v any) string {
	raw, err := json.Marshal(v)
	if err != nil {
		panic(err)
	} // Import plans contain only validated JSON data.
	return fmt.Sprintf("%x", sha256.Sum256(raw))
}

func (r Row) SourceKey() string {
	for _, id := range []string{r.ISBN, Fold(r.Fields["isbn/uid"])} {
		if id != "" {
			return Digest([]string{"identifier", id})
		}
	}
	return Digest([]string{"text", Fold(r.Fields["title"]), Fold(r.Fields["authors"]), Fold(r.Fields["format"])})
}

type Material struct {
	Target      string
	Book        *catalog.Snapshot
	Series      *novelcatalog.Series
	Publication *novelcatalog.Publication
	Issue       string
}

type Change struct {
	Field  string `json:"field"`
	Before string `json:"before"`
	After  string `json:"after"`
}

type RowImpact struct {
	NeedsCatalog  bool     `json:"needsCatalog,omitempty"`
	CatalogFailed bool     `json:"catalogFailed,omitempty"`
	Number        int      `json:"number"`
	Title         string   `json:"title"`
	Action        string   `json:"action"`
	Detail        string   `json:"detail,omitempty"`
	Changes       []Change `json:"changes,omitempty"`
}

type Impact struct {
	Medium         string      `json:"medium"`
	Policy         string      `json:"policy"`
	Token          string      `json:"token"`
	Allowed        bool        `json:"allowed"`
	Added          int         `json:"added"`
	Updated        int         `json:"updated"`
	Kept           int         `json:"kept"`
	Pending        int         `json:"pending"`
	Undecided      int         `json:"undecided"`
	Discarded      int         `json:"discarded"`
	Removed        int         `json:"removed"`
	RemovedVolumes int         `json:"removedVolumes"`
	ClearsLibrary  bool        `json:"clearsLibrary"`
	Rows           []RowImpact `json:"rows"`
}

type Applied struct {
	Impact     Impact `json:"impact"`
	BackupPath string `json:"backupPath,omitempty"`
}
