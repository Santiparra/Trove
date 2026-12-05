# <img src="docs/assets/trove-icon.svg" width="40" height="40" alt=""> Trove

A local multimedia library and personal activity journal for **Windows x64**. Your reading history and personal records belong to the local library; external catalogs are optional.

**Español:** [Cómo empezar y usar Trove](docs/es/guia.md).

**This release: Light Novel tracking fixes.** Recover missing progress from recorded volumes, choose how to handle reading gaps, and return directly to the local profile when selecting a registered volume. See the [release notes](docs/releases/light-novel-tracking-fixes.md) for changes since v0.1.25.

Trove is a personal project, publicly available for anyone who finds it useful or wants to contribute. English is the default interface language; choose Español under **Settings → Language**. The choice is saved per profile.

## Available features

- **Settings:** manage backups, provider keys and health, and importers. Refresh linked Books, Light Novels, Manga, and Manhwa in the background from one screen.
- **Manga:** an independent library with chapter and optional volume tracking, sortable and filterable lists, and optional catalog metadata from MangaDex and MangaUpdates.
- **StoryGraph import:** assign rows to Books, Light Novels, or both; review catalog matches and inspect the impact before applying changes. Unresolved rows can stay in the saved review while you import the resolved ones.
- **Manhwa:** an independent library with chapter tracking, personal ratings and notes, optional MangaUpdates and MangaDex metadata, and a separate **Al día** status. The portal highlights new chapters from verified followed groups, while **¿Qué leo ahora?** helps you compare and filter your local backlog.

- **Books:** unified search across the local library and Hardcover, with Open Library providing complementary metadata for a safely identified edition.
- A shared local/catalog detail page with covers, descriptions, edition selection, and author/series navigation.
- Manual or catalog-based entry creation, linking to existing records, and saved bibliographic metadata that does not replace personal notes or reading history.
- **Light novels:** one library entry per novel, independent volumes, editable progress, and unified local/RanobeDB search. A shared detail page supports catalog linking, persistent volume galleries, publication selection, author navigation, and saved metadata. Hardcover supplements verified publications by ISBN; Open Library is not used for novels.
- Completed-volume counts are separate from printed labels such as `6.5` or parts. Quick progress controls preserve reading dates, and starting/finishing volumes remains explicit.
- **Layouts v2:** annual reading activity, completion rates, personal rating breakdowns, highlights, and all-time favorite covers for both libraries. The Books portal also shows most-read authors and reading languages.
- Book and volume reading histories, with individual rereads and multi-volume novel reread journeys that preserve earlier progress.
- Personal ratings from 1 to 10 in quarter-point steps. Novels can use a manual rating or average their rated volumes; catalog ratings are displayed separately.
- Editable genres and tags, local classification filters, sortable list columns, and cover thumbnails in both libraries. Novel profiles keep the cover, quick controls, and volume gallery outside the tabbed detail panels.
- Reading dashboards, notes, favorites, ownership, and quick status changes. Selecting a status when adding a book creates the entry directly.
- Provider health information, manual diagnostics, and automatic pauses after failures or rate limits.
- Catalog pages load progressively, with skeletons and short-lived request reuse instead of downloading every volume's details. The key panel highlights missing setup and links to Hardcover's official key page.
- A per-profile **local-only mode** that blocks catalog requests and cover downloads while retaining local records, metadata, and cached covers.
- Success notifications that float above the page without shifting its content.
- Automatic SQLite + JSON backups and **Actual / Anterior** (current/previous) restoration with timestamps, validation, and a pre-restore safety copy.
- Separate development, test, and everyday-use profiles.

Hardcover requires a catalog access key; RanobeDB and Open Library do not. Light Novels can use RanobeDB without configuring Hardcover, with reduced complementary metadata. Manual entry creation and personal library management work without a key or connection. See the [user guide](docs/usage.md).

Other media sections are under construction. StoryGraph CSV import supports Books and Light Novels. Lists, searches, series, and operations are scoped to the selected medium.

## Download and run

Verified releases are available from [GitHub Releases](https://github.com/Santiparra/Trove/releases). See the [release history](docs/releases/README.md#release-history) for user-facing changes, including the Books and Light Novels release, **v0.1.7**.

1. Download the **Windows x64** ZIP from a release.
2. Extract it into a writable folder.
3. Open `Trove.exe`.

Runtime requirement: [Microsoft WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), normally available on modern Windows. Go, Node, a SQLite server, and a Trove account are not required to run the app. The portable package is not digitally signed.

To update, close Trove and preserve the existing `data/` folder while replacing the application files with the new release. Alternatively, use a new folder and restore a backup. Each release documents its changes and relevant limitations.

Releases use `data/habitual/` next to the executable. PR artifacts use a separate test profile. Copying only the executable does not transfer a library: preserve the data or restore a backup.

## Data and recovery

Choose a backup folder from **Respaldo y restauración**. Trove retains two complete SQLite and JSON generations. A Drive/Dropbox client can synchronize that folder; the backup indicator confirms local files, not cloud upload.

The restore selector shows **Actual** and **Anterior** with local timestamps. You can also select a backup file manually. Credentials, cached covers, and profile preferences, including local-only mode, are excluded from exports.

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

Thank you to the teams and communities behind [Hardcover](https://hardcover.app/), [RanobeDB](https://ranobedb.org/), [Open Library](https://openlibrary.org/), [MangaUpdates](https://www.mangaupdates.com/), and [MangaDex](https://mangadex.org/) for building and maintaining the catalogs Trove can draw from. If you find their work useful and can support it, visit their sites to learn how to contribute or help sustain their projects.

## License

[MIT](LICENSE).
