package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"

	"github.com/Santiparra/Trove/internal/backup"
	"github.com/Santiparra/Trove/internal/books"
	_ "github.com/Santiparra/Trove/internal/branding"
	"github.com/Santiparra/Trove/internal/catalog"
	"github.com/Santiparra/Trove/internal/config"
	"github.com/Santiparra/Trove/internal/credentials"
	"github.com/Santiparra/Trove/internal/desktop"
	"github.com/Santiparra/Trove/internal/manga"
	"github.com/Santiparra/Trove/internal/manhwa"
	"github.com/Santiparra/Trove/internal/novelcatalog"
	"github.com/Santiparra/Trove/internal/novels"
	"github.com/Santiparra/Trove/internal/providers"
	"github.com/Santiparra/Trove/internal/storage/sqlite"
	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

// Overridden by the test build, without assigning a public application version.
var defaultProfile = "development"
var buildID = "development"
var version = "development"
var revision = "unknown"

func main() {
	profile := flag.String("profile", defaultProfile, "development, test o habitual")
	root := flag.String("data-dir", "", "raíz de datos; se añade siempre el nombre de perfil")
	showVersion := flag.Bool("version", false, "mostrar identidad de la compilación sin abrir la biblioteca")
	flag.Parse()
	if *showVersion {
		fmt.Printf("Trove %s; revision=%s; profile=%s; platform=%s/%s; build=%s\n", version, revision, *profile, runtime.GOOS, runtime.GOARCH, buildID)
		return
	}
	cwd, err := os.Getwd()
	if err != nil {
		log.Fatal(err)
	}
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	cfg, err := config.Resolve(*profile, *root, cwd, exe)
	if err != nil {
		log.Fatal(err)
	}
	store, err := sqlite.Open(filepath.Join(cfg.DataDir, "trove.sqlite"))
	if err != nil {
		log.Fatal(err)
	}
	defer store.Close()
	backups := backup.New(store, cfg.DataDir, cfg.Profile)
	defer backups.Close()
	store.SetOnChange(backups.MarkDirty)
	library := desktop.NewLibrary(books.NewService(store), cfg.Profile, cfg.DataDir, buildID, desktop.BuildInfo{Version: version, Revision: revision})
	vault := credentials.New(cfg.DataDir)
	hardcover, openlibrary := providers.NewHardcover(vault.Get), providers.NewOpenLibrary()
	ranobe := providers.NewRanobeDB()
	network, err := providers.NewNetworkPolicy(cfg.DataDir)
	if err != nil {
		log.Fatal(err)
	}
	health := providers.NewHealth(hardcover, openlibrary, network, ranobe)
	mangaUpdates := providers.NewMangaUpdates(network)
	mangaDex := providers.NewMangaDex(network)
	health.IncludeMangaDex(mangaDex)
	health.IncludeMangaUpdates(mangaUpdates)
	defer health.Close()
	bookCatalog := catalog.New(hardcover, openlibrary)
	novelCatalog := novelcatalog.New(ranobe, hardcover)
	novelService := novels.NewService(store)
	catalogService := desktop.NewCatalog(bookCatalog, vault, providers.NewCovers(filepath.Join(cfg.DataDir, "catalog-covers"), network), library, health)
	novelDesktop := desktop.NewNovels(novelService, library, novelCatalog, network)
	manhwaDesktop := desktop.NewManhwa(manhwa.NewService(store), library, providers.NewManhwaCascade(mangaUpdates, mangaDex), network)
	mangaCatalog := providers.NewMangaCatalog(mangaDex, mangaUpdates)
	mangaDesktop := desktop.NewMangaWithCatalog(manga.NewService(store), library, mangaCatalog, network)
	metadataRefresh := desktop.NewMetadataRefresh(library, catalogService, novelDesktop, manhwaDesktop, network, mangaDesktop)
	defer desktop.StopMetadataRefresh(metadataRefresh)
	app := application.New(application.Options{
		Name: "Trove", Description: "Biblioteca personal multimedia local",
		Windows:  application.WindowsOptions{WebviewUserDataPath: filepath.Join(cfg.DataDir, "webview")},
		Services: []application.Service{application.NewService(library), application.NewService(catalogService), application.NewService(novelDesktop), application.NewService(metadataRefresh)},
		Assets:   application.AssetOptions{Handler: application.AssetFileServerFS(assets)},
	})
	app.RegisterService(application.NewService(manhwaDesktop))
	app.RegisterService(application.NewService(mangaDesktop))
	language := desktop.NewLanguage(cfg.DataDir)
	app.RegisterService(application.NewService(language))
	story := desktop.NewStoryGraph(store, library, func() (string, error) {
		labels := desktop.NativeDialogLabels(language)
		return app.Dialog.OpenFile().SetTitle(labels.StoryGraph).CanChooseFiles(true).CanChooseDirectories(false).AddFilter(labels.StoryGraphCSV, "*.csv").PromptForSingleSelection()
	})
	workerContext, stopWorker := context.WithCancel(context.Background())
	workerDone := desktop.StartStoryGraphWorker(workerContext, story, bookCatalog, novelCatalog, novelService, network)
	defer func() { stopWorker(); <-workerDone }()
	app.RegisterService(application.NewService(story))
	mal := desktop.NewMyAnimeList(store, library, func() (string, error) {
		return app.Dialog.OpenFile().SetTitle("MyAnimeList").CanChooseFiles(true).CanChooseDirectories(false).AddFilter("MyAnimeList XML", "*.xml;*.xml.gz").PromptForSingleSelection()
	}, mangaCatalog, novelCatalog, network)
	malDone := desktop.StartMyAnimeListWorker(workerContext, mal)
	defer func() { stopWorker(); <-malDone }()
	app.RegisterService(application.NewService(mal))
	animeCatalog := providers.NewAnimeCatalog(network)
	health.IncludeAnime(animeCatalog)
	health.Check()
	if err := animeCatalog.LoadAnimeIndex(filepath.Join(cfg.DataDir, "anime-index.jsonl")); err != nil && !os.IsNotExist(err) {
		log.Print("Anime index unavailable; using live catalog mappings")
	}
	animeDesktop := desktop.NewAnime(store, library, animeCatalog, func() (string, error) {
		return app.Dialog.OpenFile().SetTitle("MyAnimeList · Anime").CanChooseFiles(true).CanChooseDirectories(false).AddFilter("MyAnimeList XML", "*.xml;*.xml.gz").PromptForSingleSelection()
	})
	desktop.IncludeAnimeMetadata(metadataRefresh, animeDesktop)
	app.RegisterService(application.NewService(animeDesktop))
	app.RegisterService(application.NewService(desktop.NewBackups(backups, library,
		func() (string, error) {
			return app.Dialog.OpenFile().SetTitle(desktop.NativeDialogLabels(language).BackupFolder).CanChooseDirectories(true).CanChooseFiles(false).CanCreateDirectories(true).PromptForSingleSelection()
		},
		func() (string, error) {
			labels := desktop.NativeDialogLabels(language)
			dialog := app.Dialog.OpenFile().SetTitle(labels.RestoreBackup).CanChooseFiles(true).CanChooseDirectories(false).AddFilter(labels.Backups, "*.sqlite;*.json").AddFilter(labels.SQLiteBackup, "*.sqlite").AddFilter(labels.JSONBackup, "*.json")
			state := backups.State()
			if state.Folder != "" {
				dir := state.Folder
				if state.GenerationFolder != "" {
					dir = state.GenerationFolder
				}
				dialog.SetDirectory(dir)
			}
			return dialog.PromptForSingleSelection()
		},
	)))
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title: "Trove · " + cfg.Profile, Width: 1250, Height: 860, MinWidth: 960, MinHeight: 650,
		BackgroundColour: application.NewRGB(19, 23, 29), URL: "/",
	})
	if err = app.Run(); err != nil {
		log.Print(err)
	}
}
