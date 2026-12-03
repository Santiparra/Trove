package desktop

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

const defaultLanguage = "en"

// Language stores the UI preference alongside the active profile's settings.
type Language struct {
	mu   sync.Mutex
	path string
}

func NewLanguage(profileDir string) *Language {
	return &Language{path: filepath.Join(profileDir, "ui-language.txt")}
}

func supportedLanguage(value string) bool { return value == "en" || value == "es" }

func (l *Language) Current() (string, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	data, err := os.ReadFile(l.path)
	if errors.Is(err, os.ErrNotExist) {
		return defaultLanguage, nil
	}
	if err != nil {
		return "", err
	}
	value := strings.TrimSpace(string(data))
	if !supportedLanguage(value) {
		return defaultLanguage, nil
	}
	return value, nil
}

func (l *Language) Set(value string) error {
	if !supportedLanguage(value) {
		return errors.New("unsupported interface language")
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	file, err := os.CreateTemp(filepath.Dir(l.path), ".ui-language-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = file.WriteString(value + "\n")
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(file.Name(), l.path)
}
