package myanimelist

import (
	"bytes"
	"compress/gzip"
	"os"
	"reflect"
	"strings"
	"testing"
)

const example = `<?xml version="1.0" encoding="UTF-8"?>
<myanimelist><myinfo><user_name>ignored</user_name></myinfo><manga>
<manga_mangadb_id>00123</manga_mangadb_id><manga_title><![CDATA[Synthetic & title]]></manga_title>
<manga_chapters>30</manga_chapters><manga_volumes>10</manga_volumes>
<my_status>On-Hold</my_status><my_read_chapters>0</my_read_chapters><my_read_volumes>7</my_read_volumes>
<my_score>0</my_score><my_comments>Example comment</my_comments><my_tags>One, Two</my_tags>
<my_start_date>2025-01-02</my_start_date><my_finish_date>0000-00-00</my_finish_date>
</manga></myanimelist>`

func TestParseXMLAndGzip(t *testing.T) {
	var compressed bytes.Buffer
	w := gzip.NewWriter(&compressed)
	if _, err := w.Write([]byte(example)); err != nil {
		t.Fatal(err)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	rows, err := Parse(strings.NewReader(example))
	if err != nil || len(rows) != 1 {
		t.Fatalf("parse XML: %v", err)
	}
	other, err := Parse(&compressed)
	if err != nil || !reflect.DeepEqual(rows, other) {
		t.Fatalf("gzip and plain results differ: %v", err)
	}
	r := rows[0]
	if r.SourceKey() != "myanimelist:manga:123" || r.Title != "Synthetic & title" || r.Status != "paused" ||
		r.ChaptersRead == nil || *r.ChaptersRead != 0 || r.VolumesRead == nil || *r.VolumesRead != 7 || r.Rating != nil ||
		r.StartedOn != "2025-01-02" || r.FinishedOn != "" || r.Comments != "Example comment" || !reflect.DeepEqual(r.Tags, []string{"One", "Two"}) {
		t.Fatalf("unexpected parsed row: %+v", r)
	}
}

func TestRejectInvalidExport(t *testing.T) {
	for name, input := range map[string]string{
		"anime":     "<myanimelist><anime/></myanimelist>",
		"truncated": strings.TrimSuffix(example, "</myanimelist>"),
		"duplicate": strings.Replace(example, "</manga>", "</manga><manga><manga_mangadb_id>123</manga_mangadb_id><manga_title>Duplicate</manga_title></manga>", 1),
		"negative":  strings.Replace(example, ">7</my_read_volumes>", ">-7</my_read_volumes>", 1),
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := Parse(strings.NewReader(input)); err == nil {
				t.Fatal("accepted an invalid export")
			}
		})
	}
}

func TestPrivateExportSmoke(t *testing.T) {
	path := os.Getenv("TROVE_MAL_SAMPLE")
	if path == "" {
		t.Skip("optional private export smoke test")
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal("could not open private export")
	}
	defer f.Close()
	if _, err := Parse(f); err != nil {
		t.Fatal("could not parse private export:", err)
	}
}
