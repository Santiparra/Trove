# Usage and local data

Trove defaults to English and also supports Spanish. Set your preference under **Settings → Language**. For a shorter introduction in Spanish, see [Cómo empezar y usar Trove](es/guia.md).

## Books and Light Novels libraries

Books opens a dashboard with reading states, current reads, recently finished entries with known dates, and a visual distribution. Light Novels opens a compact dashboard with library/status access, current reads, up to five up-next covers, and the latest five volume completions with known dates. Its state distribution is integrated into the library card; full lists are separate and **All** includes every state. Both sections keep their records and operations independent.

Light Novels displays one entry per novel, with its volumes inside the detail page. Its title and authors belong to the novel; individual volume titles are optional. Switching sections does not reclassify or change existing records. The following catalog and popover-search instructions apply to Books; see [novel-level tracking](#novel-level-tracking) for Light Novels.

- Search first shows local matches by title, author, series, or identifier. In Books, it adds Hardcover candidates in the same popover when a key is configured, without blocking local matches. Enter or **View all results** opens the full list.
- Selecting a reading state opens its entries. The buttons above the list change the filter.
- The series appears above the title. Local series keep their entries ordered by position, with unnumbered entries last; in Books, they also show catalog candidates searched by series name. A catalog series opens the shared search by name.
- Clicking an author on a local or remote detail page opens the shared search for their books. Remote results require a configured key; local matches remain available without one.
- The detail page allows saving notes and changing favorites, ownership, and status without opening the full editor.
- Only the title is required when creating a book. ISBN, authors, and dates can be added later.
- Light Novels uses **Add novel**, with unified local/catalog search, publication selection, and volume editing available from its detail page.
- Deletion requires confirmation and removes the entry's associated data, not other entries in its series.

## Settings

Open **Settings** at the bottom of the sidebar to manage **Backups**, **Keys**, **Provider health**, and **Importers**. The backup, key, and provider indicators in the header take you directly to their respective sections.

In **Settings → Metadata**, choose **Books**, **Light Novels**, **Anime**, **Manga**, **Manhwa**, or any combination, then select **Refresh all**. Trove refreshes linked entries in the background, including each linked Light Novel series and its already-linked volumes. You can leave the screen and return to see progress and results. **Cancel pending items** lets the current entry finish before stopping. Failed refreshes leave saved metadata in place; provider pauses can skip entries, and local-only mode prevents starting a batch.

## Optional Books catalog

1. Configure a Hardcover catalog key in **Settings → Keys** or open the section from the header indicator. Saving it does not query or synchronize your personal provider library.
   The link to get a Hardcover key opens the official key page in your browser. The indicator is yellow when setup is missing and neutral while its state is unknown. A saved key is not a guarantee that access has been validated.
2. Use the main search by title, author, series, or ISBN. Selecting a result opens the shared detail page with cover, information, and management actions. Opening a work prefers a linked local edition; otherwise, the most informative edition among the provider's returned results is selected. A specific ISBN respects that edition.
3. Use the edition picker within the detail page to view up to 20 editions and search for another by ISBN. Searching and reviewing do not create library entries.
4. **Add · To read** adds an entry with one click. Choosing a different status in its dropdown creates it immediately; existing entries also change state when selected. A single bibliographic series is preselected and can be removed; multiple associations require a choice. Adding an already-read book does not invent reading dates.
5. An already-linked edition opens its local record and management actions instead of offering creation. ISBN matches or another edition of the same work require review before linking. Different editions are not merged automatically.

The detail page uses three columns for cover, information, and management when space allows, preserving the image's proportions. Long descriptions expand with **Read more**. Identifiers and sources are in a collapsible section at the bottom.

Popover search waits for a 140 ms pause before searching locally, then another 350 ms after local results arrive before querying Hardcover. Continued typing cancels pending timers; stale responses do not replace the current query. Typing alone does not cancel requests already sent over the network.

From a detail page, you can link or change an edition, refresh metadata, and unlink it. These actions preserve personal data; a failed refresh keeps the previous snapshot. Saved descriptions and metadata can be read offline. Downloaded covers are reused locally, while unavailable ones display a placeholder. Open Library only supplements missing fields for the selected edition using a safe ISBN match.

Manual entry creation remains available without a key or connection. Keys and cached image bytes are not exported: restoring elsewhere may require configuring the key and downloading covers again.

## Optional Light Novels catalog

Light Novels uses **RanobeDB** for novel identity, ordered main volumes, and publications. **Hardcover** only supplements a selected publication through a verified ISBN, language, and format. Open Library is not consulted for novels. RanobeDB does not require a key; Hardcover uses the same profile key as Books.

1. Type a normal title, author name, or ISBN into **Search novels**. Local results appear first, then RanobeDB candidates in the same popover. You do not need to add `(Light Novel)`. **View all results** opens the combined list; remote pages are navigable there.
2. Selecting a result opens the shared enriched profile directly. An already-linked novel opens locally without offering another creation. A different publication or a manual ISBN match is reviewed before linking, rather than silently replacing or merging records.
3. **Choose volume or publication** shows main-volume reading order and publication cards with language, format, date, and ISBN. Original titles and ordering are preserved, including parts. The local consecutive number describes reading order, not an inferred printed volume number.
4. Initial preference is English/print. If it cannot be verified, the page retains book-level metadata without assuming another edition. Select a publication explicitly to change the novel's language/format preference. Compilations, partial releases, hidden records, and mismatched relationships are not accepted as a single-volume publication.
5. Add with **Add · To read**, or choose another state to create immediately. Set the completed count if known; leave it empty if unknown. Catalog counts never set your total or imply that untranslated or newly added publications were read.
6. For an existing manual entry, use **Link catalog**. Its personal title, authors, progress, notes, favorites, ownership, and reading dates are preserved. A safe publication ISBN can coexist with a non-ISBN personal identifier; a conflicting personal ISBN requires review.

Authors open local/remote results using RanobeDB staff identity when available. The volume gallery remains visible on local and catalog profiles, including future/unregistered volumes. Small covers show state dots and highlight the next pending entry. Browsing a future publication does not create a local volume or change progress; linking is explicit. Use the volume editor to change personal fields. After finishing a volume, the next confirmed main-volume snapshot is fetched in the background without starting it or changing progress. Missing catalog information leaves manual management available.

The novel profile separates quick tracking, novel actions, and volume actions. **Identifiers and sources**, above the volume gallery, contains catalog refresh/unlink controls and per-field provenance. Descriptions expose **Read more** only when the rendered text overflows. Web source addresses are clickable and have a copy action, without rendering arbitrary external HTML.

Opening a remote novel first loads its series/header, then the selected volume/publication with skeletons. One series request supplies all main-volume references; details are requested only for selected volumes. RanobeDB calls are paced at 1.1 seconds. Validated book details are reused in memory for two minutes, with at most 32 cache keys and shared concurrent lookups; visited publication previews are reused within the profile for two minutes. Explicit refresh bypasses the book-detail cache. Covers load lazily where appropriate and still use the per-profile disk cache.

The catalog refresh action, inside **Identifiers and sources**, refreshes the selected volume and series mapping. Failed requests preserve cached snapshots. A changed order/identity or changed ISBN is rejected for review instead of reassigning local history. **Unlink catalog** removes references/snapshots while retaining personal data and edition identifiers.

A missing preferred publication means that no matching language/format could be verified, not necessarily that an ISBN is absent. A selected publication without a safe ISBN remains usable through RanobeDB; only Hardcover supplementation is skipped.

Disambiguation checks RanobeDB series → main book → single complete release, then Hardcover ISBN/language/format and structured book category. Explicit manga annotations and incompatible categories are rejected. Community genre tags such as "Manga" or "Comics" are not authoritative: a real light novel may have them. Hardcover is never searched by approximate title to fill novel metadata.

## StoryGraph import

1. Export your library as a CSV from StoryGraph. In Trove, open **Settings → Importers** and choose **Open CSV** in the StoryGraph section.
2. Assign destinations individually, to checked rows across pages, or to all filtered rows. Choose a policy for each library: keep and add, keep and update matches, or rebuild.
3. In **Matching**, select **Find matches**. Trove checks local ISBNs first, then uses available catalog matches. The queue survives a restart and can be paused. Use the status counters to filter the list, inspect a candidate before confirming the link, or add unresolved entries without catalog links in a batch. Light Novel entries need a series name and volume number when creating a manual destination.
4. In **Apply import**, review the impact before confirming. Keep policies allow partial application. Rebuilding requires resolving or discarding every selected row for that destination and creates a SQLite safety copy first.
5. Use **Cancel import** to discard the draft, or **Finish review** after applying changes. Closing a review does not undo changes already written to the library.

For updates, empty CSV values keep existing data. StoryGraph reviews are kept in a labeled note block, personal tags are merged, and an explicit ownership value can change the local flag. Trove imports identifiable reading dates without turning a read count into extra cycles. If a date could refer to a local reading without a completion date, the destination stays pending until you clarify the local history or discard it. A volume marked as read does not complete its novel. Reimporting the same entries uses their saved identity when applicable; a newly confirmed catalog target takes precedence.

## MyAnimeList import

1. Export your reading list from MyAnimeList. In **Settings → Importers → MyAnimeList · Manga and Light Novels**, choose **Open XML export** and select the `.xml` or `.xml.gz` file. No account connection is required. For Anime exports, use the [separate Anime importer](#myanimelist-anime-import).
2. Assign each row to **Manga**, **Light Novels**, **Both**, or **Skip**. The export does not identify the correct Trove destination. Assign rows individually, in a selection, or in a filtered batch. Choose a policy per destination: keep and add, keep and update matches, or rebuild.
3. Under **Matching**, select **Find matches**. The queue checks prior imports and searches the local library and relevant catalogs. Review uncertain candidates, search manually, or add an entry without a catalog link. You can pause the queue, resume it after restarting, or retry unresolved matches.
4. Under **Apply import**, review the impact for each destination. Keep policies can apply resolved rows while leaving others pending. Rebuilding requires resolving or discarding all pending rows for the destination and creates a SQLite safety copy. If another import changes the library and invalidates the plan, review the updated impact before applying.

Manga imports chapters and volumes read as separate counters. Light Novels use the volume count to mark the first recorded positions as read without inventing dates or editions. **Up to date** and **Up next** are manual statuses. MyAnimeList and StoryGraph keep separate drafts and reimport records.

## Anime library

Open **Anime** to browse your library or search Kitsu and Shikimori. Open a catalog result to inspect its profile before adding it. **Tracking** keeps your viewing status, episodes watched, and personal rating separate from airing status and community ratings. Use **Notes** for personal notes and **Filters** for genres, tags, and other list criteria.

### MyAnimeList Anime import

1. In **Settings → Importers → MyAnimeList · Anime**, choose **Open Anime XML export** and select your `.xml` or `.xml.gz` Anime list. You do not need to connect a MyAnimeList account.
2. Review the rows and choose **Keep and add**, **Keep and update matches**, or **Rebuild Anime library**. The default keeps existing records with the same MyAnimeList Anime ID. Rebuilding replaces the Anime library after confirmation and creates a SQLite safety copy first.
3. Use **Find matches by ID** to preview links. When online, **Apply import** also looks up unresolved entries in batches before writing. You can discard an entry or choose to keep it without a link. Unmatched entries can be added locally without losing their progress, ratings, or known dates. **Cancel import** closes the review without applying it.

Both providers appear in **Settings → Provider health**. Select **Anime** under **Settings → Metadata** to refresh saved catalog data or try linking previously imported entries by their MyAnimeList ID. In local-only mode, importing still works without remote matching.

## Manga library

Open **Manga** to browse by reading status, sort or filter the list, or search both your local library and the catalog. Trove searches MangaDex first and uses MangaUpdates when needed. Review a catalog profile before adding it or linking it to an existing entry. Refresh a link from its profile or select **Manga** in **Settings → Metadata**.

In **Tracking**, record the last whole chapter read and, optionally, volumes read. The counters are independent and save when you leave their fields. A blank volume count means unrecorded; `0` means no volumes read. Personal ratings, notes, and progress remain separate from catalog metadata.

## Manhwa library

- Add a work manually or open a MangaUpdates or MangaDex result and confirm that you want to add or link it. **Summary**, **Notes**, and the source tabs separate personal information from optional catalog details.
- Edit the last chapter you read directly; it saves when you leave the field. The `−1` and `+1` controls adjust it by one. Reading status and publication status are independent. Marking a work as **Completed** sets progress to the original chapter count only when publication is complete and the count is known.
- In **Tracking**, record where you read, set your translation language and source, and optionally select a verified English-language group. Opening Manhwa checks eligible **Caught up** entries that have not been checked successfully in the past six hours, unless local-only mode is active. A `!` marks a newer recorded chapter from the followed group; reaching it clears the alert. Trove does not change progress or reading status on its own.
- **What should I read next?** lists local **To read** works. Sort by column or combine genre, tag, publication status, original length, and ownership filters. Translation progress is shown separately from the original chapter count. The portal shows reading shelves, chapter alerts, and favorite covers.

## Provider health

### Local-only mode

In **Providers**, **Local-only mode** disables remote catalog requests, health checks, and cover downloads. Go enforces the policy, cancels in-flight requests, and saves the preference per profile so it is respected on restart. It neither removes keys nor treats the intentional block as a provider outage.

The library, saved snapshots, cached covers, and personal management remain available. Undownloaded covers display a placeholder; remote metadata refresh and edition search are disabled. Re-enabling the network allows requests again, subject to the circuit-breaker rules.

To test restoration offline, enable the mode, restore the selected generation, and browse local detail pages. Network settings are excluded from backups and remain unchanged by restoration.

### Indicator and diagnostics

The **Providers** indicator, beside keys and backups, shows the last known state of each supported catalog API. Open it for availability, last request duration/time, and temporary pauses. Missing or rejected credentials are distinguished from service failures. It does not check cover hosts or guarantee that every provider operation works.

- Startup runs a brief background check per API with an 8-second budget, without blocking the library. Hardcover is skipped without a key. Normal requests update the same state.
- **Check now** repeats diagnostics at most once every 15 seconds and respects each provider's pause. There is no periodic remote polling. While the window is visible, the indicator refreshes local state every 3 seconds.
- Three consecutive observed failures pause new requests for one minute. Afterwards, one recovery request is admitted: success reopens access; failure starts another pause. Queued requests also respect the circuit.
- HTTP 429 pauses immediately, for at least one minute and respecting `Retry-After` up to 24 hours. Hardcover access rejection blocks further requests until the key is saved again or replaced. Removing it shows that access is not configured.
- A missing record (404) does not mark a provider as down. Local cancellations do not count as failures. Measured duration excludes locally imposed pacing waits.

Diagnostics do not change the library or its snapshots. Health state is temporary and excluded from exports. An Open Library problem does not promote it to primary or prevent using saved data.

## Reading states and dates

### History, ratings, and filters

- Open the reading history to add or correct a past reading. The reread action creates a new cycle while keeping earlier dates and scores. In a novel, use the series reading history for a multi-volume reread or the volume reading history to reread one volume.
- Set a personal score on the 1–10 scale in quarter-point steps. A novel can be unrated, rated manually, or set to **Auto** to average its rated volumes. Provider scores are displayed separately.
- Use **+** in the classification section to add or remove genres and tags. Select a work or novel term, or use **Filter** next to list search, to browse local matches. Terms in the same category match with OR; genres and tags combine with AND. Classification filters include **To read**, **Up next**, **Paused**, and **Read**, plus **Up to date** for Light Novels. They leave out **Reading** and **Did not finish**. A volume's terms do not classify the whole novel.
- Select a column heading to change the sort order. Returning from a profile retains the current search, filters, and sort order.

### Annual portals

Select a year for monthly activity, completions, pages, and personal rating statistics. Pages are counted in the month a reading was finished; missing page counts are estimated at 300 per book or 250 per light novel volume. Completed rereads count toward activity; readings without a known finish date are not assigned to a month. The completion rate compares books or volumes started and finished in the same year. Favorite covers are independent of the year selector.

The available states are **To read**, **Up next**, **Reading**, **Read**, **Paused**, and **Did not finish**. Up next is assigned manually.

Entering Reading records a start date if missing. Entering Read from another state records completion only when a start exists and completion is missing. Pausing and resuming preserve existing dates. Marking an older book as read without a start does not create an artificial completion date.

Dates are editable. Completion cannot precede the start, but both may be the same day. Explicitly setting or clearing a date takes precedence over automatic behavior for that edit. Restoration does not apply live reading-date rules.

Recently finished entries need a completion date for chronological ordering. Entries without one remain in the Read list.

## Novel-level tracking

Use **Up to date** to mark a series for which you have read all currently published volumes. This is a manual series status; selecting it does not complete volumes or set a series total. The portal and library lists default to **Reading → Up to date → Up next → Read → Paused → Did not finish → To read**.

Use **Add novel** to create the main entry. **Edit novel and progress** edits its title, authors, state, total, completed count, notes, favorite flag, and added date. The library displays one card per novel with progress and its current/next volume; volumes are not separate library cards.

If a StoryGraph import left the completed count unknown, Trove can recover it from consecutive volumes already marked as read, without changing the series total or status. Review any remaining gaps from the novel's tracking panel.

When starting or finishing an advanced volume, choose whether to mark missing earlier volumes as read, keep the gap, or cancel. Marking earlier volumes as read does not add dates. If you keep the gap, the selected reading is saved separately and the consecutive count stops at the gap. From a catalog profile, selecting an already registered volume in the gallery returns to its local tracking controls.

- Progress counts completed publications, including decimal-labeled volumes. After finishing volumes 1–6 and 6.5, the count is **7/?**, and the next printed label can be **7**. Stable IDs and local reading order are separate from printed labels and parts. With a catalog, the reading-position shortcut selects a book identity rather than subtracting one from its printed label. Manual entries can supply a visible label separately from their integer reading position; ordinary unlabelled entries retain the simple numeric shortcut.
- Totals may be unknown. Clearing the completed count also allows **?/?** when the quantity is unknown. A novel can be marked **Read** with unknown quantity or a known count and unknown total (**n/?**), without inventing volumes or dates.
- A known historical count creates the corresponding completed volume records without fabricated titles or dates. Existing edition/cycle IDs, notes, ownership, favorites, and known dates are preserved. Reducing progress changes completion states but retains registered volume data and dates.
- **Start volume** starts the pending volume, changes the novel to **Reading**, and fills its missing start date. **Volume finished** finishes the active/pending volume and leaves the novel in **Up next**. It only fills completion when a start date exists and completion is missing; it does not start the next volume.
- At a known final volume, the action explicitly reads **Finish last volume and mark as read**. It reaches N/N without creating N+1. Manual N/N progress also offers an action to mark the novel as read. Completion is a personal reading state, not a claim that publication has ended.
- Marking a novel read with a known total completes its volume records to N/N while preserving existing dates and leaving unknown historical dates empty. Unknown quantity does not generate a fictional set of volumes. Starting a specific volume requires a known completed count and a pending number.

Registering a volume adds volume data at an integer reading position; existing records open through their covers. Saving a volume preserves identity and reading cycle. Its title is optional, and the volume label can describe a decimal or part independently of that position. Language, format, identifier, ownership, favorite, synopsis, notes, and reading dates are independent. Existing positions cannot be reassigned through this editor. Positions and counts are whole numbers, bounded at 10,000; a known total must be positive and cannot exclude registered volumes.

The arrows beside completed progress make historical corrections without applying live start/completion dates. Reaching a known N/N offers a custom confirmation to mark the novel read. Reducing a read novel below its known total returns it to **Up next**, preserving existing volume data and dates. Unknown quantities remain explicit rather than being incremented from a guessed baseline. Reading positions/counts are whole numbers; visible labels may be decimals or include parts.

Novel notes and volume notes are separate. Unsaved novel notes remain while starting or finishing a volume. Leaving an edited form requires the usual discard confirmation. Deleting a novel requires confirmation and removes its volumes, without affecting Books.

This development change does **not** convert or delete records from the previous standalone-volume model. Those records remain in stored data and backups but are not presented as grouped novels. Create new novel entries for the new model. Books is unchanged.

## Profiles

| Profile | Default location |
| --- | --- |
| `habitual` | `data/habitual/` next to the release executable |
| `test` | `data/test/` next to the test executable |
| `development` | `.local/development/` under the execution directory |

The header indicator shows profile, path, version, and revision. Build identity can also be queried without opening data:

```powershell
.\Trove.exe --version
```

An alternate root always receives a profile subdirectory:

```powershell
.\Trove.exe --profile test --data-dir "C:\TroveTests"
```

This example uses `C:\TroveTests\test\`. Do not share an active directory between instances during restoration.

## Operation notifications

Success messages float above the page without shifting its content. They close after 5 seconds, pause while focused or hovered, and can be dismissed manually. Errors remain in the context of the operation.

## Automatic backups

1. Open **Settings → Backups**.
2. Choose a folder separate from active data. Trove adds `regular`, `test`, or `development` and uses dated folders for new backup generations. Existing `habitual` backups remain available for recovery.
3. An initial backup is created. Later changes are grouped for two seconds and backed up automatically.

Two complete generations are retained, each containing `trove.sqlite`, `trove.json`, and `complete.json`. Unchanged content does not create a duplicate generation. Normal shutdown waits for accepted writes and completes pending backups. Forced termination may leave changes only in the active database; content is checked again on startup.

Output failures preserve local changes and the last valid copy. Errors are reported and retried. **Backup up to date** confirms local files, not an external synchronization client's state. Backups exclude cover bytes, caches, logs, credentials, and configuration paths.

## Restoration

1. Open **Settings → Backups**. The selector lists complete valid generations from the configured folder in newest-first order, with local dates and times.
2. Choose a generation and click **Review selected backup**. Preparation revalidates that exact generation. If it changed or is unavailable, the app reports the issue instead of selecting another automatically.
3. Review date, contents, and destination profile, approve the confirmation, and click **Restore and replace library**. **Change selection** discards preparation without replacing data.

You can also use **Select a backup to restore** to choose a Trove-generated SQLite or JSON file through the native dialog. Either valid representation works independently of the other file and manifest when selected manually. This is not an import from an external service.

Preparation is validated before replacement and expires after ten minutes. A `before-restore-*.sqlite` safety copy is kept in the profile. If replacement fails, reopening the previous library is attempted. Backup output configuration remains tied to the destination profile.

If a damaged database prevents startup, open a new data root and restore there without changing the original:

```powershell
.\Trove.exe --profile test --data-dir "C:\TroveRecovery"
```

Supported formats, limits, and relationships are documented in the [backup format](backup-format.md).

The current SQLite schema is version 14 and the logical backup format is version 15. Backups preserve reading history, novel reread journeys, Anime viewing progress and catalog links, Manga and Manhwa progress and manually attached covers, ratings, personal classification, catalog snapshots, and saved StoryGraph and MyAnimeList reading-list reviews and reimport records. Existing standalone-volume records are not converted. Restoration replaces the entire profile library; requests started against the previous library cannot write over the recovered snapshot.
