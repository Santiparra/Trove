# Anime comes to Trove

- **Track your Anime library.** Record episodes watched, viewing status, ratings, dates, notes, and favorites. Filter by airing status, format, progress, rating, genres, and tags. Browse catalog profiles before adding them.
- **Bring your MyAnimeList Anime list.** Open a local `.xml` or `.xml.gz` export in **Settings → Importers → MyAnimeList · Anime**. Review the impact before applying. Trove looks for catalog matches by Anime ID in batches; entries without a verified match can still be added locally with their progress intact.
- **Choose how to handle existing entries.** Keep them, update matches, or rebuild the Anime library after confirmation and a SQLite safety copy. The default keep-and-add policy skips entries already identified by the same MyAnimeList Anime ID.
- **Use Kitsu and Shikimori for catalog metadata.** Both appear in Provider health, and Anime is available in the bulk metadata refresh. As with the other libraries, catalog access is optional.

SQLite schema 14 and backup format 15 preserve Anime entries and catalog links. Earlier supported backups remain restorable. Keep a pre-update backup if you need to return to an older version of Trove.

See the [Anime library and import guide](../usage.md#anime-library).
