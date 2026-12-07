# <img src="docs/assets/trove-icon.svg" width="40" height="40" alt=""> Trove

A local multimedia library and personal activity journal for **Windows x64**. Your reading history and personal records belong to the local library; external catalogs are optional.

**Español:** [Cómo empezar y usar Trove](docs/es/guia.md).

**This release: Anime comes to Trove.** Track what you watch and bring your existing MyAnimeList Anime list into your local library. See the [release notes](docs/releases/anime-library.md).

Trove is a personal project, publicly available for anyone who finds it useful or wants to contribute. English is the default interface language; choose Español under **Settings → Language**. The choice is saved per profile.

Trove tracks **Books, Light Novels, Anime, Manga, and Manhwa** in separate libraries. See the [user guide](docs/usage.md) for tracking progress, catalog setup, imports, and local-only use.

## Download and run

Verified releases are available from [GitHub Releases](https://github.com/Santiparra/Trove/releases). See the [release history](docs/releases/README.md#release-history) for user-facing changes.

1. Download the **Windows x64** ZIP from a release.
2. Extract it into a writable folder.
3. Open `Trove.exe`.

Runtime requirement: [Microsoft WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), normally available on modern Windows. Go, Node, a SQLite server, and a Trove account are not required to run the app. The portable package is not digitally signed.

To update, close Trove and preserve the existing `data/` folder while replacing the application files with the new release. Alternatively, use a new folder and restore a backup. Each release documents its changes and relevant limitations.

Releases use `data/habitual/` next to the executable. PR artifacts use a separate test profile. Copying only the executable does not transfer a library: preserve the data or restore a backup.

## Data and recovery

Choose a backup folder under **Settings → Backups**. Trove retains two complete SQLite and JSON generations. A Drive/Dropbox client can synchronize that folder; the backup indicator confirms local files, not cloud upload.

The restore selector lists the current and previous backups with local timestamps. You can also select a backup file manually. Credentials, cached covers, and profile preferences, including local-only mode, are excluded from exports.

The documented JSON format preserves identities and relationships independently of SQLite. Restoration replaces the selected profile's library; it does not merge libraries or import another service's data. Database and backup files are not encrypted by Trove.

## Development and contributions

Install the tools listed in the [development guide](docs/development.md), then run:

```powershell
git clone https://github.com/Santiparra/Trove.git
cd Trove
go mod download
npm --prefix frontend ci
wails3 task dev
```

Work is integrated into `dev`. PRs targeting `main` run the Windows checks. Merging to `main` starts automatic publication once those checks pass.

English documentation is the day-to-day source of truth. Update the short [Spanish guide](docs/es/guia.md) when preparing a release PR, rather than duplicating every technical document. Published release notes retain their original language; new release notes are written in English.

## Documentation

| Topic | Reference |
| --- | --- |
| Usage and local storage | [User guide](docs/usage.md) |
| Getting started and everyday usage in Spanish | [Guía breve en español](docs/es/guia.md) |
| Tools and commands | [Development](docs/development.md) |
| Responsibilities and boundaries | [Architecture](docs/architecture.md) |
| Portable recovery | [Backup format](docs/backup-format.md) |
| Verifiable behavior | [Contracts and testing](docs/testing.md) |
| Publication and artifacts | [Releases](docs/releases/README.md) |
| Privacy boundaries | [Security](docs/security.md) |
| Where metadata comes from | [Catalog metadata](docs/metadata.md) |

## Acknowledgments

Thank you to the teams and communities behind [Hardcover](https://hardcover.app/), [RanobeDB](https://ranobedb.org/), [Open Library](https://openlibrary.org/), [MangaUpdates](https://www.mangaupdates.com/), [MangaDex](https://mangadex.org/), [Kitsu](https://kitsu.app/), and [Shikimori](https://shikimori.io/) for building and maintaining the catalogs Trove can draw from. If you find their work useful and can support it, visit their sites to learn how to contribute or help sustain their projects.

## License

[MIT](LICENSE).
