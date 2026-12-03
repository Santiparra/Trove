# Settings and bulk metadata refresh

- **Find app controls in Settings.** Backups, provider keys, provider health, and StoryGraph import now have dedicated sections. The header indicators still show their current status and open the corresponding section directly.
- **Refresh catalog metadata in one pass.** Select Books, Light Novels, Manhwa, or any combination. Trove refreshes linked entries in the background; for Light Novels, this includes the series and its already-linked volumes. You can return to Settings to see progress and cancel pending work after the current entry finishes.
- **See what happened.** The result distinguishes updated, skipped, and failed entries, including skips caused by a provider pause. A failed refresh leaves the entry's saved metadata in place. The refresh preserves personal reading data and respects local-only mode.
- **Keep checking Manhwa releases after an individual lookup fails.** Other eligible entries can still receive chapter alerts, and opening a Light Novel now loads only that novel and its volumes.

See the [Settings walkthrough](../usage.md#settings). SQLite schema and logical backup format remain at version 11.
