# Import your MyAnimeList reading list

- **Bring your Manga and Light Novels into Trove.** Open a MyAnimeList reading-list export (`.xml` or `.xml.gz`) under **Settings → Importers**. Assign each row to Manga, Light Novels, both, or skip it. This importer does not accept Anime exports.
- **Review matches without starting over.** Trove checks prior imports and searches the relevant catalogs. For Light Novels, it compares translated, original, and romanized titles and checks the MyAnimeList ID when RanobeDB provides one. You can inspect uncertain matches, pause and resume the queue, or apply resolved rows while leaving the rest pending.
- **Review changes before applying.** Choose a policy for each destination. Rebuilding creates a SQLite safety copy first. StoryGraph and MyAnimeList keep separate drafts in the same Importers section, and Trove asks you to review the impact again if changes to the library invalidate it.

SQLite schema 13 and backup format 14 preserve MyAnimeList drafts and reimport records. Existing supported backups remain restorable. If you need to return to an older Trove release, use a backup made before updating.

See the [MyAnimeList import guide](../usage.md#myanimelist-import).
