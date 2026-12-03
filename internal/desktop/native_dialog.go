package desktop

type DialogLabels struct {
	StoryGraph, StoryGraphCSV, BackupFolder, RestoreBackup, Backups, SQLiteBackup, JSONBackup string
}

// NativeDialogLabels samples the profile preference once per dialog.
func NativeDialogLabels(language *Language) DialogLabels {
	current, _ := language.Current()
	if current == "es" {
		return DialogLabels{"Seleccionar exportación de StoryGraph", "CSV de StoryGraph", "Elegir carpeta raíz de respaldos de Trove", "Restaurar un respaldo de Trove", "Respaldos Trove", "Respaldo SQLite", "Respaldo JSON"}
	}
	return DialogLabels{"Select a StoryGraph export", "StoryGraph CSV", "Choose Trove's backup folder", "Restore a Trove backup", "Trove backups", "SQLite backup", "JSON backup"}
}
