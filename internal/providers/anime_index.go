package providers

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"strings"

	"github.com/Santiparra/Trove/internal/anime"
)

// LoadAnimeIndex reads an optional local Manami JSONL snapshot. These IDs are
// hints for Kitsu verification, never a substitute for a live catalog match.
func (c *AnimeCatalog) LoadAnimeIndex(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() > 64<<20 {
		return errors.New("invalid Anime index file")
	}
	malToKitsu, kitsuToMAL := map[string]string{}, map[string]string{}
	merge := func(m map[string]string, from, to string) {
		if old, ok := m[from]; ok && old != to {
			m[from] = ""
		} else if !ok {
			m[from] = to
		}
	}
	limited := &io.LimitedReader{R: f, N: 64<<20 + 1}
	s := bufio.NewScanner(limited)
	s.Buffer(make([]byte, 64<<10), 1<<20)
	for s.Scan() {
		var row struct{ Sources []string }
		if err := json.Unmarshal(s.Bytes(), &row); err != nil {
			return err
		}
		var mals, kitsus []string
		for _, source := range row.Sources {
			u, err := url.Parse(source)
			if err != nil || u.Scheme != "https" || u.User != nil {
				continue
			}
			id, ok := strings.CutPrefix(strings.TrimSuffix(u.Path, "/"), "/anime/")
			if !ok || !anime.ValidID(id) {
				continue
			}
			switch u.Hostname() {
			case "myanimelist.net", "www.myanimelist.net":
				mals = append(mals, id)
			case "kitsu.app", "kitsu.io":
				kitsus = append(kitsus, id)
			}
		}
		for _, m := range mals {
			for _, k := range kitsus {
				merge(malToKitsu, m, k)
				merge(kitsuToMAL, k, m)
			}
		}
	}
	if err := s.Err(); err != nil {
		return err
	}
	if limited.N == 0 {
		return errors.New("Anime index exceeds size limit")
	}
	for m, k := range malToKitsu {
		if kitsuToMAL[k] != m {
			malToKitsu[m] = ""
		}
	}
	c.kitsuIndex = malToKitsu
	return nil
}
