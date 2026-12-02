# Catalog metadata

Trove keeps personal reading records locally. Optional catalogs add bibliographic context to a work, series, volume, or publication without replacing personal notes, ratings, reading cycles, or ownership.

| Library | Primary source | Supplement |
| --- | --- | --- |
| Books | [Hardcover](https://hardcover.app/) supplies work and edition records, covers, descriptions, aggregate work ratings, and genre or tag information when available. | [Open Library](https://openlibrary.org/) fills supported gaps for a safely matched ISBN. It is not automatically promoted to the primary catalog. |
| Light Novels | [RanobeDB](https://ranobedb.org/) supplies series, main volumes, publication choices, and available ratings and classification. Series tags are not inherited by individual volumes. | Hardcover can fill publication gaps when the ISBN, language, and format match. Open Library is not used for novels. |
| Manhwa | [MangaUpdates](https://www.mangaupdates.com/) supplies series metadata, community ratings, publisher and group records, and chapter releases. | [MangaDex](https://mangadex.org/) backs up searches when MangaUpdates is slow, unavailable, or returns no matches. It fills missing metadata on MangaUpdates entries only after a verified cross-reference. |

## Matching and refreshing

Select the correct edition or publication when adding or linking an entry. Trove keeps the provider identifiers and the saved metadata snapshot so the selection can be revisited. For novels, the primary catalog's series, main-volume, and complete-publication relationships help distinguish the intended novel from manga, partial releases, and compilations. A publication without an ISBN can still supply RanobeDB metadata; it cannot be supplemented by ISBN.

**Refrescar metadata** requests updated data for the linked entry. Personal classification is kept separately: you can add terms, hide individual provider terms across refreshes, and restore hidden terms. Unlinking removes the saved catalog metadata while keeping personal records.

## Ratings and reading statistics

MangaUpdates ratings are shown out of ten. Its vote breakdown is fetched on demand. For Manhwa, the original publication count, the manually recorded translation count, and a chapter reported for the followed group are separate values. MangaDex availability is queried by language for a linked work; it does not trigger MangaUpdates group alerts or establish the original chapter total.

Provider aggregates remain separate from personal ratings. Hardcover's work score is stored on its original five-point scale and displayed out of ten; RanobeDB scores are already out of ten. Trove retains the source, scope, original scale, retrieval date, and vote count when supplied. Missing scores are not zero, and scores from different services are not averaged together.

Annual statistics use dated local reading cycles. Available page counts come from the relevant edition or publication; when no usable count is available, Trove estimates 300 pages per book or 250 per light novel volume. Estimates are identified in the portal.

## Offline use and recovery

Linked snapshots remain readable offline and are included in library backups. Downloaded cover files are cached locally and are not included in backups; manually attached Manhwa covers are part of the library and are backed up. [Local-only mode](usage.md#local-only-mode) blocks catalog requests and cover downloads while retaining local records, snapshots, and already cached covers. See [Security](security.md) for provider access and credential handling.
