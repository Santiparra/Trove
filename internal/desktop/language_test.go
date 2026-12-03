package desktop

import "testing"

func TestLanguagePersistsAndIsIsolatedByProfile(t *testing.T) {
	profile, other := t.TempDir(), t.TempDir()
	check := func(l *Language, want string) {
		t.Helper()
		if got, err := l.Current(); err != nil || got != want {
			t.Fatalf("Current() = %q, %v; want %q", got, err, want)
		}
	}
	l := NewLanguage(profile)
	check(l, "en")
	if err := l.Set("es"); err != nil {
		t.Fatal(err)
	}
	check(NewLanguage(profile), "es")
	check(NewLanguage(other), "en")
	if err := l.Set("fr"); err == nil {
		t.Fatal("accepted an unsupported language")
	}
	check(l, "es")
	if err := l.Set("en"); err != nil {
		t.Fatal(err)
	}
	check(NewLanguage(profile), "en")
}
