package desktop

import "testing"

func TestNativeDialogsFollowProfileLanguage(t *testing.T) {
	language := NewLanguage(t.TempDir())
	if got := NativeDialogLabels(language); got.StoryGraphCSV != "StoryGraph CSV" || got.RestoreBackup != "Restore a Trove backup" {
		t.Fatalf("expected English dialog labels without a saved choice: %+v", got)
	}
	if err := language.Set("es"); err != nil {
		t.Fatal(err)
	}
	if got := NativeDialogLabels(language); got.StoryGraphCSV != "CSV de StoryGraph" || got.RestoreBackup != "Restaurar un respaldo de Trove" {
		t.Fatalf("expected Spanish labels on the next dialog: %+v", got)
	}
}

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
